// Small ports of the PHP and Laravel helpers the validator relies on

const PHP_WHITESPACE = ' \t\n\r\0\x0B'
const NUMERIC_WHITESPACE = ' \t\n\r\x0B\f'

/** PHP's `trim()`: only ASCII whitespace and NUL */
export function phpTrim(value: string): string {
  let start = 0
  let end = value.length

  while (start < end && PHP_WHITESPACE.includes(value[start] as string)) start++
  while (end > start && PHP_WHITESPACE.includes(value[end - 1] as string)) end--

  return value.slice(start, end)
}

/** PHP 8's `is_numeric()`: finite numbers and numeric strings (surrounding whitespace allowed) */
export function isNumeric(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value)
  if (typeof value === 'bigint') return true
  if (typeof value !== 'string') return false

  let start = 0
  let end = value.length

  while (start < end && NUMERIC_WHITESPACE.includes(value[start] as string)) start++
  while (end > start && NUMERIC_WHITESPACE.includes(value[end - 1] as string)) end--

  return /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(value.slice(start, end))
}

/** Converts a value to a number when `isNumeric()` */
export function toNumber(value: unknown): number {
  return typeof value === 'string' ? Number(value.trim()) : Number(value)
}

/** Converts a scalar to the string PHP would compare it as */
export function toStr(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) return value.toISOString()

  return String(value)
}

/** PHP's `mb_strlen()`: counts code points, not UTF-16 units */
export function mbLength(value: string): number {
  return Array.from(value).length
}

/** PHP's `str_getcsv()` for one line: `a,"b,c",d` → `['a', 'b,c', 'd']` */
export function strGetCsv(input: string): string[] {
  const result: string[] = []
  let current = ''
  let quoted = false
  let wasQuoted = false

  for (let index = 0; index < input.length; index++) {
    const char = input[index] as string

    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        current += '"'
        index++
      } else if (char === '"') {
        quoted = false
      } else {
        current += char
      }
    } else if (char === '"' && current.trim() === '') {
      quoted = true
      wasQuoted = true
      current = ''
    } else if (char === ',') {
      result.push(current)
      current = ''
      wasQuoted = false
    } else if (!(wasQuoted && /\s/.test(char))) {
      current += char
    }
  }

  result.push(current)

  return result
}

/** Laravel's `Str::snake()`: `requiredIf` → `required_if`, `RequiredIf` → `required_if` */
export function snake(value: string): string {
  if (!/[A-Z]/.test(value)) return value

  return value
    .replace(/\s+/g, '')
    .replace(/([a-z\d])([A-Z])/g, '$1_$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1_$2')
    .toLowerCase()
}

export function ucfirst(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
}

/** Laravel's `Str::is()`: matches a pattern where `*` is any text */
export function strIs(pattern: string, value: string): boolean {
  if (pattern === value) return true

  return new RegExp(`^${pattern.split('*').map(escapeRegExp).join('.*')}$`, 's').test(value)
}

/** The PHP type of a value, used by rules that compare two values of the same type */
export function phpType(value: unknown): string {
  if (value === null || value === undefined) return 'null'
  if (Array.isArray(value)) return 'array'

  return typeof value
}

/** PHP's cast to boolean: `'0'`, `''`, `0` and empty arrays are false */
export function phpBool(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0

  return !(value === false || value === 0 || value === '' || value === '0' || value === null || value === undefined)
}

/** PHP's loose comparison between two scalars, enough for `in_array()` lookups */
export function looseEquals(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a === null || a === undefined || b === null || b === undefined) return false
  if (typeof a === 'boolean' || typeof b === 'boolean') return phpBool(a) === phpBool(b)
  if (typeof a === 'object' || typeof b === 'object') return false
  if (isNumeric(a) && isNumeric(b)) return toNumber(a) === toNumber(b)

  return String(a) === String(b)
}
