// IP, MAC, email and URL checks, following PHP's filter_var() and the regexes Laravel uses

/** PHP's FILTER_VALIDATE_IP with FILTER_FLAG_IPV4: four decimal octets, no leading zeros */
export function isIPv4(value: unknown): boolean {
  if (typeof value !== 'string') return false

  const octets = value.split('.')

  return octets.length === 4 && octets.every((octet) => /^(0|[1-9]\d{0,2})$/.test(octet) && Number(octet) <= 255)
}

/** PHP's FILTER_VALIDATE_IP with FILTER_FLAG_IPV6, including `::` and embedded IPv4 */
export function isIPv6(value: unknown): boolean {
  if (typeof value !== 'string' || value === '' || /[^0-9a-fA-F:.]/.test(value)) return false

  let address = value
  const groups = 8

  if (address.includes('.')) {
    const index = address.lastIndexOf(':')

    if (index === -1 || !isIPv4(address.slice(index + 1))) return false

    // The IPv4 part takes the place of the last two hextets
    address = `${address.slice(0, index + 1)}0:0`
  }

  const halves = address.split('::')

  if (halves.length > 2) return false

  const parse = (part: string): string[] | null => {
    if (part === '') return []

    const hextets = part.split(':')

    return hextets.every((hextet) => /^[0-9a-fA-F]{1,4}$/.test(hextet)) ? hextets : null
  }

  if (halves.length === 1) {
    const hextets = parse(address)

    return hextets !== null && hextets.length === groups
  }

  const head = parse(halves[0] as string)
  const tail = parse(halves[1] as string)

  return head !== null && tail !== null && head.length + tail.length < groups
}

/** PHP's FILTER_VALIDATE_MAC: `01-23-45-67-89-ab`, `01:23:45:67:89:ab` or `0123.4567.89ab` */
export function isMacAddress(value: unknown): boolean {
  if (typeof value !== 'string') return false

  return (
    /^[0-9a-f]{2}([-:])[0-9a-f]{2}(\1[0-9a-f]{2}){4}$/i.test(value) ||
    /^[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}$/i.test(value)
  )
}

const ATOM = String.raw`[^\s@"(),:;<>\[\]\\.]+`
const LOCAL = String.raw`(?:${ATOM}(?:\.${ATOM})*|"(?:[^"\\\r\n]|\\.)*")`
const LABEL = String.raw`[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?`
const RFC_EMAIL = new RegExp(String.raw`^${LOCAL}@(?:${LABEL}(?:\.${LABEL})*|\[[^\]\s]+\])$`, 'u')
const ASCII_ATOM = String.raw`[A-Za-z0-9!#$%&'*+/=?^_\x60{|}~-]+`
const FILTER_LOCAL = String.raw`(?:${ASCII_ATOM}(?:\.${ASCII_ATOM})*|"(?:[^"\\\r\n]|\\.)*")`
const FILTER_LABEL = String.raw`[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?`
const FILTER_EMAIL = new RegExp(String.raw`^${FILTER_LOCAL}@(?:${FILTER_LABEL}(?:\.${FILTER_LABEL})+|\[[^\]\s]+\])$`)
const UNICODE_ATOM = String.raw`(?:[A-Za-z0-9!#$%&'*+/=?^_\x60{|}~-]|[^\x00-\x7F\s@])+`
const FILTER_UNICODE_EMAIL = new RegExp(
  String.raw`^${UNICODE_ATOM}(?:\.${UNICODE_ATOM})*@(?:${FILTER_LABEL}(?:\.${FILTER_LABEL})+|\[[^\]\s]+\])$`,
  'u',
)

function validDomainLiteral(domain: string): boolean {
  if (!domain.startsWith('[')) return true

  const literal = domain.slice(1, -1)

  return isIPv4(literal) || (/^IPv6:/i.test(literal) && isIPv6(literal.slice(5)))
}

/**
 * Laravel's `email` rule. Supported validations: `rfc` (default), `strict`, `filter` and
 * `filter_unicode`. `dns` and `spoof` need a server and are ignored.
 */
export function isEmail(value: unknown, validations: string[] = []): boolean {
  if (typeof value !== 'string' || value.length > 320) return false

  const modes = validations.length ? validations.map((mode) => mode.toLowerCase()) : ['rfc']
  const domain = value.slice(value.lastIndexOf('@') + 1)
  const local = value.slice(0, value.lastIndexOf('@'))

  return modes.every((mode) => {
    switch (mode) {
      case 'filter':
        return FILTER_EMAIL.test(value) && local.length <= 64 && validDomainLiteral(domain)
      case 'filter_unicode':
        return FILTER_UNICODE_EMAIL.test(value) && validDomainLiteral(domain)
      case 'strict':
        return RFC_EMAIL.test(value) && local.length <= 64 && domain.includes('.') && validDomainLiteral(domain)
      case 'rfc':
        return RFC_EMAIL.test(value) && validDomainLiteral(domain)
      default:
        return true
    }
  })
}

const URL_PATTERN = new RegExp(
  String.raw`^([a-z][a-z0-9+.-]*)://` +
    String.raw`(?:(?:[_.\p{L}\p{N}-]|%[0-9A-Fa-f]{2})+(?::(?:[_.\p{L}\p{N}-]|%[0-9A-Fa-f]{2})*)?@)?` +
    String.raw`(` +
    String.raw`[\p{L}\p{N}\p{S}_.-]+(?:\.?(?:[\p{L}\p{N}]|xn--[\p{L}\p{N}-]+)+\.?)` +
    String.raw`|\[[0-9a-fA-F:.]+\]` +
    String.raw`)` +
    String.raw`(?::[0-9]+)?` +
    String.raw`(?:/(?:[\p{L}\p{N}\-._~!$&'()*+,;=:@]|%[0-9A-Fa-f]{2})*)*` +
    String.raw`(?:\?(?:[\p{L}\p{N}\-._~!$&'\[\]()*+,;=:@/?]|%[0-9A-Fa-f]{2})*)?` +
    String.raw`(?:#(?:[\p{L}\p{N}\-._~!$&'()*+,;=:@/?]|%[0-9A-Fa-f]{2})*)?$`,
  'iu',
)

/** Laravel's `url` rule (Symfony's UrlValidator); `localhost` and IPv6 hosts are valid */
export function isUrl(value: unknown, protocols: string[] = []): boolean {
  if (typeof value !== 'string') return false

  const match = URL_PATTERN.exec(value)

  if (!match) return false

  const host = match[2] as string

  if (host.startsWith('[') && !isIPv6(host.slice(1, -1))) return false

  return protocols.length === 0 || protocols.some((protocol) => protocol.toLowerCase() === (match[1] as string).toLowerCase())
}
