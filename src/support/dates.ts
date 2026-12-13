// Date parsing for the date rules. PHP's strtotime() accepts a lot; this covers the formats people
// send from forms and APIs, checks that the day exists (no 2019-02-29), and parses PHP formats.

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

interface DateParts {
  year: number
  month: number
  day: number
  hour?: number
  minute?: number
  second?: number
  ms?: number
  meridiem?: string
  /** Minutes east of UTC; local time when undefined */
  offset?: number
  weekday?: number
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function monthIndex(name: string): number {
  const lower = name.toLowerCase().replace(/\.$/, '')

  return MONTHS.findIndex((month) => month === lower || (lower.length >= 3 && month.startsWith(lower)))
}

function dayIndex(name: string): number {
  const lower = name.toLowerCase()

  return DAYS.findIndex((day) => day === lower || (lower.length === 3 && day.startsWith(lower)))
}

function parseOffset(value: string | undefined): number | undefined {
  if (value === undefined || value === '') return undefined

  const upper = value.toUpperCase()

  if (upper === 'Z' || upper === 'UTC' || upper === 'GMT') return 0

  const match = /^([+-])(\d{2}):?(\d{2})$/.exec(value) as RegExpExecArray
  const minutes = Number(match[2]) * 60 + Number(match[3])

  return match[1] === '-' ? -minutes : minutes
}

/** Builds a timestamp from parts, or null when a part is out of range */
function build(parts: DateParts): number | null {
  const { year, month, day, meridiem } = parts
  let hour = parts.hour ?? 0
  const minute = parts.minute ?? 0
  const second = parts.second ?? 0
  const ms = parts.ms ?? 0

  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null

  if (meridiem) {
    if (hour < 1 || hour > 12) return null

    hour = (hour % 12) + (meridiem.toLowerCase() === 'pm' ? 12 : 0)
  }

  if (hour > 23 || minute > 59 || second > 59) return null

  let timestamp: number

  if (parts.offset === undefined) {
    const date = new Date(year, month - 1, day, hour, minute, second, ms)

    date.setFullYear(year)
    timestamp = date.getTime()
  } else {
    const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second, ms))

    date.setUTCFullYear(year)
    timestamp = date.getTime() - parts.offset * 60_000
  }

  if (parts.weekday !== undefined && new Date(Date.UTC(year, month - 1, day)).getUTCDay() !== parts.weekday) {
    return null
  }

  return timestamp
}

const TIME = String.raw`(?:(?:T|\s+|\s*,\s*)(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?\s*([ap]\.?m\.?)?)?`
const ZONE = String.raw`\s*(Z|UTC|GMT|[+-]\d{2}:?\d{2})?`
const MONTH = String.raw`(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?`
const WEEKDAY = String.raw`(?:(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+)?`

const ABSOLUTE: Array<[RegExp, (match: string[]) => DateParts]> = [
  // 2024-01-15, 2024/01/15, 2024-01-15T10:30:00.000Z, 2024-01-15 10:30 pm
  [
    new RegExp(`^(\\d{4})([-/])(\\d{1,2})\\2(\\d{1,2})${TIME}${ZONE}$`, 'i'),
    (m) => ({ year: +m[1]!, month: +m[3]!, day: +m[4]!, ...time(m, 5) }),
  ],
  // 01/15/2024 (American m/d/Y)
  [
    new RegExp(`^(\\d{1,2})/(\\d{1,2})/(\\d{4})${TIME}${ZONE}$`, 'i'),
    (m) => ({ year: +m[3]!, month: +m[1]!, day: +m[2]!, ...time(m, 4) }),
  ],
  // 15-01-2024 and 15.01.2024 (European d-m-Y)
  [
    new RegExp(`^(\\d{1,2})([-.])(\\d{1,2})\\2(\\d{4})${TIME}${ZONE}$`, 'i'),
    (m) => ({ year: +m[4]!, month: +m[3]!, day: +m[1]!, ...time(m, 5) }),
  ],
  // Monday, 15 January 2024 / 15-Jan-2024 / 15th Jan 2024
  [
    new RegExp(`^${WEEKDAY}(\\d{1,2})(?:st|nd|rd|th)?[\\s-]+${MONTH},?[\\s-]+(\\d{4})${TIME}${ZONE}$`, 'i'),
    (m) => ({ year: +m[4]!, month: monthIndex(m[3]!) + 1, day: +m[2]!, ...weekday(m[1]), ...time(m, 5) }),
  ],
  // Monday, January 15, 2024 / Jan 15th 2024
  [
    new RegExp(`^${WEEKDAY}${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})${TIME}${ZONE}$`, 'i'),
    (m) => ({ year: +m[4]!, month: monthIndex(m[2]!) + 1, day: +m[3]!, ...weekday(m[1]), ...time(m, 5) }),
  ],
]

function weekday(name: string | undefined): Partial<DateParts> {
  return name ? { weekday: dayIndex(name) } : {}
}

function time(match: string[], start: number): Partial<DateParts> {
  const [hour, minute, second, fraction, meridiem, zone] = match.slice(start)

  return {
    hour: hour === undefined ? undefined : Number(hour),
    minute: minute === undefined ? undefined : Number(minute),
    second: second === undefined ? undefined : Number(second),
    ms: fraction === undefined ? undefined : Number(fraction.slice(0, 3).padEnd(3, '0')),
    meridiem: meridiem?.replace(/\./g, ''),
    offset: parseOffset(zone),
  }
}

/**
 * Parses an absolute date, like the `date` rule: Date objects and date strings whose day exists.
 * Returns the timestamp in milliseconds or null.
 */
export function parseDate(value: unknown): number | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.getTime()
  }

  if (typeof value !== 'string') return null

  const input = value.trim()

  for (const [pattern, toParts] of ABSOLUTE) {
    const match = pattern.exec(input)

    if (match) return build(toParts(match))
  }

  return null
}

const UNITS: Record<string, number> = {
  sec: 1_000,
  second: 1_000,
  min: 60_000,
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
  week: 604_800_000,
  fortnight: 1_209_600_000,
}

function startOfDay(timestamp: number): Date {
  const date = new Date(timestamp)

  date.setHours(0, 0, 0, 0)

  return date
}

/**
 * Parses a date like Carbon::parse(): absolute dates, plus `now`, `today`, `tomorrow`,
 * `yesterday`, `midnight` and offsets such as `+1 day`, `-2 weeks`, `3 months ago`, `next year`.
 */
export function parseDateTime(value: unknown, now: number = Date.now()): number | null {
  const absolute = parseDate(value)

  if (absolute !== null || typeof value !== 'string') return absolute

  const input = value.trim().toLowerCase()
  const base = /^(now|today|midnight|tomorrow|yesterday)\b\s*/.exec(input)
  let date = new Date(now)

  if (base) {
    if (base[1] !== 'now') date = startOfDay(now)
    if (base[1] === 'tomorrow') date.setDate(date.getDate() + 1)
    if (base[1] === 'yesterday') date.setDate(date.getDate() - 1)
  }

  const rest = input.slice(base ? base[0].length : 0)

  if (!base && rest === '') return null

  const term = /^(?:([+-]?\d+)|(next|last))\s*(second|sec|minute|min|hour|day|week|fortnight|month|year)s?(\s+ago)?\s*/
  let remaining = rest

  while (remaining !== '') {
    const match = term.exec(remaining)

    if (!match) return null

    let amount = match[2] ? (match[2] === 'next' ? 1 : -1) : Number(match[1])

    if (match[4]) amount = -amount

    const unit = match[3] as string

    if (unit === 'month') date.setMonth(date.getMonth() + amount)
    else if (unit === 'year') date.setFullYear(date.getFullYear() + amount)
    else date = new Date(date.getTime() + amount * (UNITS[unit] as number))

    remaining = remaining.slice(match[0].length)
  }

  return date.getTime()
}

type FormatToken = { pattern: string; apply: (parts: FormatParts, value: string) => void }

interface FormatParts extends DateParts {
  unix?: number
  ordinal?: string
}

const NAMED_TIMEZONE = String.raw`[A-Za-z_]+(?:/[A-Za-z0-9_+-]+)*`

const FORMAT_TOKENS: Record<string, FormatToken> = {
  d: { pattern: '(0[1-9]|[12]\\d|3[01])', apply: (p, v) => (p.day = +v) },
  j: { pattern: '([1-9]|[12]\\d|3[01])', apply: (p, v) => (p.day = +v) },
  D: { pattern: '(Mon|Tue|Wed|Thu|Fri|Sat|Sun)', apply: (p, v) => (p.weekday = dayIndex(v)) },
  l: {
    pattern: '(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)',
    apply: (p, v) => (p.weekday = dayIndex(v)),
  },
  N: { pattern: '([1-7])', apply: (p, v) => (p.weekday = +v % 7) },
  w: { pattern: '([0-6])', apply: (p, v) => (p.weekday = +v) },
  S: { pattern: '(st|nd|rd|th)', apply: (p, v) => (p.ordinal = v) },
  m: { pattern: '(0[1-9]|1[0-2])', apply: (p, v) => (p.month = +v) },
  n: { pattern: '([1-9]|1[0-2])', apply: (p, v) => (p.month = +v) },
  M: { pattern: '(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)', apply: (p, v) => (p.month = monthIndex(v) + 1) },
  F: {
    pattern: '(January|February|March|April|May|June|July|August|September|October|November|December)',
    apply: (p, v) => (p.month = monthIndex(v) + 1),
  },
  Y: { pattern: '(\\d{4})', apply: (p, v) => (p.year = +v) },
  y: { pattern: '(\\d{2})', apply: (p, v) => (p.year = +v + (+v < 70 ? 2000 : 1900)) },
  a: { pattern: '(am|pm)', apply: (p, v) => (p.meridiem = v) },
  A: { pattern: '(AM|PM)', apply: (p, v) => (p.meridiem = v) },
  g: { pattern: '([1-9]|1[0-2])', apply: (p, v) => (p.hour = +v) },
  h: { pattern: '(0[1-9]|1[0-2])', apply: (p, v) => (p.hour = +v) },
  G: { pattern: '(\\d|1\\d|2[0-3])', apply: (p, v) => (p.hour = +v) },
  H: { pattern: '([01]\\d|2[0-3])', apply: (p, v) => (p.hour = +v) },
  i: { pattern: '([0-5]\\d)', apply: (p, v) => (p.minute = +v) },
  s: { pattern: '([0-5]\\d)', apply: (p, v) => (p.second = +v) },
  v: { pattern: '(\\d{3})', apply: (p, v) => (p.ms = +v) },
  u: { pattern: '(\\d{6})', apply: (p, v) => (p.ms = Math.floor(+v / 1000)) },
  U: { pattern: '(-?\\d+)', apply: (p, v) => (p.unix = +v) },
  e: { pattern: `(UTC|Z|[+-]\\d{2}:\\d{2}|${NAMED_TIMEZONE})`, apply: (p, v) => applyZone(p, v) },
  T: { pattern: '([A-Z]{1,5}|[+-]\\d{2}:\\d{2})', apply: (p, v) => applyZone(p, v) },
  P: { pattern: '([+-](?:[01]\\d|2[0-3]):[0-5]\\d)', apply: (p, v) => (p.offset = parseOffset(v)) },
  p: { pattern: '(Z|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)', apply: (p, v) => (p.offset = parseOffset(v)) },
  O: { pattern: '([+-](?:[01]\\d|2[0-3])[0-5]\\d)', apply: (p, v) => (p.offset = parseOffset(v)) },
}

function applyZone(parts: FormatParts, value: string): void {
  if (/^(Z|UTC|GMT|[+-]\d{2}:\d{2})$/i.test(value)) parts.offset = parseOffset(value)
}

const formatCache = new Map<string, { regex: RegExp; tokens: FormatToken[] }>()

function compileFormat(format: string): { regex: RegExp; tokens: FormatToken[] } {
  const cached = formatCache.get(format)

  if (cached) return cached

  let source = ''
  const tokens: FormatToken[] = []

  for (let index = 0; index < format.length; index++) {
    const char = format[index] as string

    if (char === '\\') {
      index++
      source += escapeChar(format[index] ?? '')
    } else if (char === '!' || char === '|') {
      continue
    } else if (FORMAT_TOKENS[char]) {
      source += (FORMAT_TOKENS[char] as FormatToken).pattern
      tokens.push(FORMAT_TOKENS[char] as FormatToken)
    } else {
      source += escapeChar(char)
    }
  }

  const compiled = { regex: new RegExp(`^${source}$`), tokens }

  formatCache.set(format, compiled)

  return compiled
}

function escapeChar(char: string): string {
  return char.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
}

function ordinal(day: number): string {
  if (day % 100 >= 11 && day % 100 <= 13) return 'th'

  return ['th', 'st', 'nd', 'rd'][day % 10] ?? 'th'
}

/**
 * Parses a value with a PHP date format (`Y-m-d H:i:s`), like `DateTime::createFromFormat('!' .
 * $format)` followed by Laravel's round-trip check. Returns the timestamp or null.
 */
export function parseWithFormat(format: string, value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null

  const { regex, tokens } = compileFormat(format)
  const match = regex.exec(String(value))

  if (!match) return null

  const parts: FormatParts = { year: 1970, month: 1, day: 1 }

  tokens.forEach((token, index) => token.apply(parts, match[index + 1] as string))

  if (parts.unix !== undefined) return parts.unix * 1000

  if (parts.ordinal !== undefined && parts.ordinal !== ordinal(parts.day)) return null

  return build(parts)
}
