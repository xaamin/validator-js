// The built-in rules. Each one follows the matching `validateXxx()` method of Laravel's
// ValidatesAttributes trait; the comments only point out where JavaScript needs a decision.
import { dataGet, dataHas, dot, isCollection, isPlainObject, keysOf, valuesOf } from './support/data'
import { parseDate, parseDateTime, parseWithFormat } from './support/dates'
import { fileExtension, guessExtensions, isFile } from './support/files'
import { isEmail, isIPv4, isIPv6, isMacAddress, isUrl } from './support/network'
import { isNumeric, looseEquals, phpTrim, phpType, strIs, toNumber, toStr } from './support/php'
import type { Validation } from './Validation'

export interface RuleContext {
  attribute: string
  value: unknown
  parameters: string[]
  validator: Validation
  /** The rule name, for error messages */
  rule: string
  /** A RegExp given directly to `regex` / `not_regex` */
  regex?: RegExp
}

export type BuiltinRule = (context: RuleContext) => boolean

export const IMPLICIT_RULES = [
  'accepted',
  'accepted_if',
  'declined',
  'declined_if',
  'filled',
  'missing',
  'missing_if',
  'missing_unless',
  'missing_with',
  'missing_with_all',
  'present',
  'present_if',
  'present_unless',
  'present_with',
  'present_with_all',
  'required',
  'required_if',
  'required_if_accepted',
  'required_if_declined',
  'required_unless',
  'required_with',
  'required_with_all',
  'required_without',
  'required_without_all',
]

/** Rules whose parameters name other fields: `*` in them takes the indexes of the attribute */
export const DEPENDENT_RULES = [
  'after',
  'after_or_equal',
  'before',
  'before_or_equal',
  'confirmed',
  'date_equals',
  'different',
  'exclude_if',
  'exclude_unless',
  'exclude_with',
  'exclude_without',
  'gt',
  'gte',
  'lt',
  'lte',
  'accepted_if',
  'declined_if',
  'required_if',
  'required_if_accepted',
  'required_if_declined',
  'required_unless',
  'required_with',
  'required_with_all',
  'required_without',
  'required_without_all',
  'present_if',
  'present_unless',
  'present_with',
  'present_with_all',
  'prohibited',
  'prohibited_if',
  'prohibited_if_accepted',
  'prohibited_if_declined',
  'prohibited_unless',
  'prohibits',
  'missing_if',
  'missing_unless',
  'missing_with',
  'missing_with_all',
  'same',
]

export const SIZE_RULES = ['size', 'between', 'min', 'max', 'gt', 'lt', 'gte', 'lte']

export const NUMERIC_RULES = ['numeric', 'integer', 'decimal']

export const EXCLUDE_RULES = ['exclude', 'exclude_if', 'exclude_unless', 'exclude_with', 'exclude_without']

export const FILE_RULES = ['between', 'dimensions', 'extensions', 'file', 'image', 'max', 'mimes', 'mimetypes', 'min', 'size']

const ACCEPTABLE = ['yes', 'on', '1', 1, true, 'true']
const DECLINABLE = ['no', 'off', '0', 0, false, 'false']

export function requireParameterCount(count: number, parameters: string[], rule: string): void {
  if (parameters.length < count) {
    throw new Error(`Validation rule ${rule} requires at least ${count} parameters.`)
  }
}

/** Laravel's validateRequired(): not null, not a blank string, not an empty array or object */
export function isFilled(value: unknown): boolean {
  if (value === null || value === undefined) return false
  if (typeof value === 'string') return phpTrim(value) !== ''
  if (Array.isArray(value)) return value.length > 0
  if (isPlainObject(value)) return Object.keys(value).length > 0

  return true
}

/** PHP's in_array() as used by the dependent rules: strict for booleans and null */
function inDependentValues(other: unknown, values: unknown[]): boolean {
  if (typeof other === 'boolean' || other === null || other === undefined) {
    return values.some((value) => value === (other ?? null))
  }

  return values.some((value) => looseEquals(other, value))
}

function dependentMatches({ parameters, validator, rule }: RuleContext): boolean {
  requireParameterCount(2, parameters, rule)

  const [values, other] = validator.parseDependentRuleParameters(parameters)

  return inDependentValues(other, values)
}

function present({ attribute, validator }: RuleContext): boolean {
  return dataHas(validator.getData(), attribute)
}

function hasAny(data: unknown, keys: string[]): boolean {
  return keys.some((key) => dataHas(data, key))
}

function hasAll(data: unknown, keys: string[]): boolean {
  return keys.every((key) => dataHas(data, key))
}

function filledField(validator: Validation, key: string): boolean {
  return isFilled(dataGet(validator.getData(), key))
}

function accepted(value: unknown): boolean {
  return isFilled(value) && ACCEPTABLE.includes(value as never)
}

function declined(value: unknown): boolean {
  return isFilled(value) && DECLINABLE.includes(value as never)
}

function stringOrNumeric(value: unknown): value is string | number {
  return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
}

function onlyDigits(value: unknown): boolean {
  return stringOrNumeric(value) && /^[0-9]*$/.test(String(value))
}

function size(context: RuleContext, value: unknown = context.value): number {
  return context.validator.getSize(context.attribute, value)
}

/** gt, gte, lt and lte compare with another field or a number */
function compareSize(context: RuleContext, compare: (a: number, b: number) => boolean): boolean {
  const { parameters, validator, attribute, value, rule } = context

  requireParameterCount(1, parameters, rule)

  const parameter = parameters[0] as string
  const comparedTo = dataGet(validator.getData(), parameter)

  // Laravel treats the attribute as numeric for these rules when its value is numeric
  if ((comparedTo === null || comparedTo === undefined) && isNumeric(value) && isNumeric(parameter)) {
    return compare(toNumber(value), toNumber(parameter))
  }

  if (isNumeric(parameter)) return false

  if (isNumeric(value) && isNumeric(comparedTo)) {
    return compare(toNumber(value), toNumber(comparedTo))
  }

  if (phpType(value) !== phpType(comparedTo)) return false

  return compare(validator.getSize(attribute, value), validator.getSize(attribute, comparedTo))
}

function compareDates(context: RuleContext, compare: (a: number, b: number) => boolean): boolean {
  const { parameters, validator, attribute, value, rule } = context

  requireParameterCount(1, parameters, rule)

  if (typeof value !== 'string' && !isNumeric(value) && !(value instanceof Date)) return false

  const parameter = parameters[0] as string
  const format = validator.getDateFormat(attribute)

  if (format) {
    const first = parseWithFormat(format, value) ?? parseDateTime(value)
    let second = parseWithFormat(format, parameter) ?? parseDateTime(parameter)

    if (second === null) {
      const other = dataGet(validator.getData(), parameter)

      if (other === null || other === undefined) return true

      second = parseWithFormat(format, other) ?? parseDateTime(other)
    }

    return first !== null && second !== null && compare(first, second)
  }

  const date = parseDateTime(parameter) ?? parseDateTime(dataGet(validator.getData(), parameter))
  const current = parseDateTime(value)

  return current !== null && date !== null && compare(current, date)
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime()
  if (!isCollection(a) || !isCollection(b) || Array.isArray(a) !== Array.isArray(b)) return false

  const keys = keysOf(a)

  return (
    keys.length === keysOf(b).length &&
    keys.every((key) => deepEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]))
  )
}

function containsScalar(list: unknown[], value: unknown): boolean {
  return list.some((item) => !isCollection(item) && looseEquals(item, value))
}

const regexCache = new Map<string, RegExp>()

/** Converts a PHP (PCRE) pattern with delimiters, `/^\d+$/i`, to a RegExp */
export function toRegExp(pattern: string): RegExp {
  const cached = regexCache.get(pattern)

  if (cached) return cached

  const delimiter = pattern[0] as string
  const closing = ({ '(': ')', '{': '}', '[': ']', '<': '>' } as Record<string, string>)[delimiter] ?? delimiter
  const end = pattern.lastIndexOf(closing)

  if (pattern.length < 2 || /[a-zA-Z0-9\\\s]/.test(delimiter) || end <= 0) {
    throw new Error(`Invalid regular expression pattern: ${pattern}`)
  }

  let source = pattern.slice(1, end)
  const modifiers = pattern.slice(end + 1)
  let flags = ''

  for (const modifier of modifiers) {
    if ('imsu'.includes(modifier) && !flags.includes(modifier)) flags += modifier
    else if (modifier !== 'D') throw new Error(`Unsupported regular expression modifier "${modifier}" in ${pattern}`)
  }

  // PCRE syntax that JavaScript writes differently
  source = source
    .replace(/(^|[^\\])\\A/g, '$1^')
    .replace(/(^|[^\\])\\[zZ]/g, '$1$')
    .replace(/\(\?P</g, '(?<')
    .replace(/\\h/g, '[ \\t]')
    // PCRE allows `\pL`; JavaScript needs `\p{L}`
    .replace(/\\([pP])([A-Za-z])(?![{A-Za-z])/g, '\\$1{$2}')

  if (/\\[pP]/.test(source) && !flags.includes('u')) flags += 'u'

  const regex = new RegExp(source, flags)

  regexCache.set(pattern, regex)

  return regex
}

function matchesRegex({ value, parameters, regex, rule }: RuleContext): boolean {
  if (!stringOrNumeric(value)) return false

  if (!regex) requireParameterCount(1, parameters, rule)

  return (regex ?? toRegExp(parameters[0] as string)).test(String(value))
}

let timezones: Set<string> | undefined

function timezoneList(): Set<string> {
  if (!timezones) {
    timezones = new Set([...Intl.supportedValuesOf('timeZone'), 'UTC'])
  }

  return timezones
}

function isTimezone(value: string, group: string): boolean {
  if (group.toLowerCase() === 'all_with_bc') {
    try {
      new Intl.DateTimeFormat('en', { timeZone: value })

      return true
    } catch {
      return false
    }
  }

  const known = timezoneList().has(value)

  if (['all', 'per_country'].includes(group.toLowerCase())) return known

  return known && (value === group.toUpperCase() || value.toLowerCase().startsWith(`${group.toLowerCase()}/`))
}

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i

/** Exact decimal remainder, so `0.3` is a multiple of `0.1` */
function isMultipleOf(value: string, divisor: string): boolean {
  const toBig = (input: string, scale: number): bigint => {
    const [whole, fraction = ''] = input.replace(/^\+/, '').split('.')
    const negative = whole?.startsWith('-') ? -1n : 1n

    return negative * BigInt(`${whole?.replace('-', '') || '0'}${fraction.padEnd(scale, '0')}`)
  }
  const normalize = (input: string): string => {
    const number = Number(input)

    return /e/i.test(input) ? number.toFixed(20).replace(/\.?0+$/, '') : input.trim()
  }
  const a = normalize(value)
  const b = normalize(divisor)
  const scale = Math.max(a.split('.')[1]?.length ?? 0, b.split('.')[1]?.length ?? 0)
  const numerator = toBig(a, scale)
  const denominator = toBig(b, scale)

  if (numerator === 0n && denominator === 0n) return false
  if (numerator === 0n) return true
  if (denominator === 0n) return false

  return numerator % denominator === 0n
}

export const rules: Record<string, BuiltinRule> = {
  // Presence ----------------------------------------------------------------------------------
  required: ({ value }) => isFilled(value),

  filled: (context) => !present(context) || isFilled(context.value),

  present,

  present_if: (context) => !dependentMatches(context) || present(context),

  present_unless: (context) => dependentMatches(context) || present(context),

  present_with: (context) => !hasAny(context.validator.getData(), context.parameters) || present(context),

  present_with_all: (context) => !hasAll(context.validator.getData(), context.parameters) || present(context),

  missing: (context) => !present(context),

  missing_if: (context) => !dependentMatches(context) || !present(context),

  missing_unless: (context) => dependentMatches(context) || !present(context),

  missing_with: (context) => !hasAny(context.validator.getData(), context.parameters) || !present(context),

  missing_with_all: (context) => !hasAll(context.validator.getData(), context.parameters) || !present(context),

  required_if: (context) => {
    requireParameterCount(2, context.parameters, context.rule)

    // The other field must be present for the condition to apply
    if (!dataHas(context.validator.getData(), context.parameters[0] as string)) return true

    return !dependentMatches(context) || isFilled(context.value)
  },

  required_unless: (context) => dependentMatches(context) || isFilled(context.value),

  required_if_accepted: ({ parameters, validator, value, rule }) => {
    requireParameterCount(1, parameters, rule)

    return !accepted(dataGet(validator.getData(), parameters[0] as string)) || isFilled(value)
  },

  required_if_declined: ({ parameters, validator, value, rule }) => {
    requireParameterCount(1, parameters, rule)

    return !declined(dataGet(validator.getData(), parameters[0] as string)) || isFilled(value)
  },

  required_with: ({ parameters, validator, value }) =>
    !parameters.some((key) => filledField(validator, key)) || isFilled(value),

  required_with_all: ({ parameters, validator, value }) =>
    !parameters.every((key) => filledField(validator, key)) || isFilled(value),

  required_without: ({ parameters, validator, value }) =>
    parameters.every((key) => filledField(validator, key)) || isFilled(value),

  required_without_all: ({ parameters, validator, value }) =>
    parameters.some((key) => filledField(validator, key)) || isFilled(value),

  required_array_keys: ({ value, parameters }) =>
    isCollection(value) && parameters.every((key) => Object.prototype.hasOwnProperty.call(value, key)),

  prohibited: ({ value }) => !isFilled(value),

  prohibited_if: (context) => !dependentMatches(context) || !isFilled(context.value),

  prohibited_unless: (context) => dependentMatches(context) || !isFilled(context.value),

  prohibited_if_accepted: ({ parameters, validator, value, rule }) => {
    requireParameterCount(1, parameters, rule)

    return !accepted(dataGet(validator.getData(), parameters[0] as string)) || !isFilled(value)
  },

  prohibited_if_declined: ({ parameters, validator, value, rule }) => {
    requireParameterCount(1, parameters, rule)

    return !declined(dataGet(validator.getData(), parameters[0] as string)) || !isFilled(value)
  },

  prohibits: ({ value, parameters, validator }) =>
    !isFilled(value) || !parameters.some((key) => filledField(validator, key)),

  accepted: ({ value }) => accepted(value),

  accepted_if: (context) => !dependentMatches(context) || accepted(context.value),

  declined: ({ value }) => declined(value),

  declined_if: (context) => !dependentMatches(context) || declined(context.value),

  // Exclusion: returning false removes the attribute from the validated data -------------------
  exclude: () => false,

  exclude_if: (context) => !dependentMatches(context),

  exclude_unless: (context) => dependentMatches(context),

  exclude_with: ({ parameters, validator, rule }) => {
    requireParameterCount(1, parameters, rule)

    return !dataHas(validator.getData(), parameters[0] as string)
  },

  exclude_without: ({ parameters, validator, rule }) => {
    requireParameterCount(1, parameters, rule)

    return dataHas(validator.getData(), parameters[0] as string)
  },

  // Markers -------------------------------------------------------------------------------------
  bail: () => true,

  nullable: () => true,

  sometimes: () => true,

  // Types ---------------------------------------------------------------------------------------
  string: ({ value }) => typeof value === 'string',

  numeric: ({ value, parameters }) =>
    parameters.includes('strict') ? typeof value === 'number' && Number.isFinite(value) : isNumeric(value),

  integer: ({ value, parameters }) => {
    if (typeof value === 'number') return Number.isInteger(value)
    if (parameters.includes('strict') || typeof value !== 'string') return false

    const trimmed = value.trim()

    // PHP's FILTER_VALIDATE_INT: no leading zeros, and it must fit in a 64-bit integer
    return /^[+-]?(0|[1-9]\d*)$/.test(trimmed) && BigInt(trimmed) <= 9223372036854775807n && BigInt(trimmed) >= -9223372036854775808n
  },

  boolean: ({ value, parameters }) =>
    parameters.includes('strict')
      ? typeof value === 'boolean'
      : [true, false, 0, 1, '0', '1'].includes(value as never),

  // Plain objects are arrays too, like PHP's associative arrays
  array: ({ value, parameters }) => {
    if (!isCollection(value)) return false
    if (parameters.length === 0) return true

    return keysOf(value).every((key) => parameters.includes(key))
  },

  list: ({ value }) => Array.isArray(value),

  json: ({ value }) => {
    if (typeof value !== 'string') return false

    try {
      JSON.parse(value)

      return true
    } catch {
      return false
    }
  },

  decimal: ({ value, parameters, rule }) => {
    requireParameterCount(1, parameters, rule)

    if (!isNumeric(value)) return false

    const match = /^[+-]?\d*\.?(\d*)$/.exec(String(value).trim())

    if (!match) return false

    const decimals = (match[1] as string).length

    if (parameters[1] === undefined) return decimals === Number(parameters[0])

    return decimals >= Number(parameters[0]) && decimals <= Number(parameters[1])
  },

  // Sizes ---------------------------------------------------------------------------------------
  size: (context) => {
    requireParameterCount(1, context.parameters, context.rule)

    return size(context) === toNumber(context.parameters[0])
  },

  between: (context) => {
    requireParameterCount(2, context.parameters, context.rule)

    const current = size(context)

    return current >= toNumber(context.parameters[0]) && current <= toNumber(context.parameters[1])
  },

  min: (context) => {
    requireParameterCount(1, context.parameters, context.rule)

    return size(context) >= toNumber(context.parameters[0])
  },

  max: (context) => {
    requireParameterCount(1, context.parameters, context.rule)

    return size(context) <= toNumber(context.parameters[0])
  },

  gt: (context) => compareSize(context, (a, b) => a > b),

  gte: (context) => compareSize(context, (a, b) => a >= b),

  lt: (context) => compareSize(context, (a, b) => a < b),

  lte: (context) => compareSize(context, (a, b) => a <= b),

  digits: ({ value, parameters, rule }) => {
    requireParameterCount(1, parameters, rule)

    return onlyDigits(value) && String(value).length === Number(parameters[0])
  },

  digits_between: ({ value, parameters, rule }) => {
    requireParameterCount(2, parameters, rule)

    const length = String(value).length

    return onlyDigits(value) && length >= Number(parameters[0]) && length <= Number(parameters[1])
  },

  min_digits: ({ value, parameters, rule }) => {
    requireParameterCount(1, parameters, rule)

    return onlyDigits(value) && String(value).length >= Number(parameters[0])
  },

  max_digits: ({ value, parameters, rule }) => {
    requireParameterCount(1, parameters, rule)

    return onlyDigits(value) && String(value).length <= Number(parameters[0])
  },

  multiple_of: ({ value, parameters, rule }) => {
    requireParameterCount(1, parameters, rule)

    if (!isNumeric(value) || !isNumeric(parameters[0])) return false

    return isMultipleOf(String(value), parameters[0] as string)
  },

  // Strings -------------------------------------------------------------------------------------
  alpha: ({ value, parameters }) =>
    typeof value === 'string' && (parameters[0] === 'ascii' ? /^[a-zA-Z]+$/ : /^[\p{L}\p{M}]+$/u).test(value),

  alpha_dash: ({ value, parameters }) =>
    stringOrNumeric(value) &&
    (parameters[0] === 'ascii' ? /^[a-zA-Z0-9_-]+$/ : /^[\p{L}\p{M}\p{N}_-]+$/u).test(String(value)),

  alpha_num: ({ value, parameters }) =>
    stringOrNumeric(value) &&
    (parameters[0] === 'ascii' ? /^[a-zA-Z0-9]+$/ : /^[\p{L}\p{M}\p{N}]+$/u).test(String(value)),

  // eslint-disable-next-line no-control-regex
  ascii: ({ value }) => stringOrNumeric(value) && /^[\x00-\x7F]*$/.test(String(value)),

  lowercase: ({ value }) => stringOrNumeric(value) && String(value).toLowerCase() === String(value),

  uppercase: ({ value }) => stringOrNumeric(value) && String(value).toUpperCase() === String(value),

  starts_with: ({ value, parameters }) =>
    stringOrNumeric(value) && parameters.some((needle) => needle !== '' && String(value).startsWith(needle)),

  ends_with: ({ value, parameters }) =>
    stringOrNumeric(value) && parameters.some((needle) => needle !== '' && String(value).endsWith(needle)),

  doesnt_start_with: ({ value, parameters }) =>
    !(stringOrNumeric(value) && parameters.some((needle) => needle !== '' && String(value).startsWith(needle))),

  doesnt_end_with: ({ value, parameters }) =>
    !(stringOrNumeric(value) && parameters.some((needle) => needle !== '' && String(value).endsWith(needle))),

  regex: (context) => matchesRegex(context),

  not_regex: (context) => stringOrNumeric(context.value) && !matchesRegex(context),

  email: ({ value, parameters }) => isEmail(value, parameters),

  url: ({ value, parameters }) => isUrl(value, parameters),

  uuid: ({ value, parameters }) => {
    if (typeof value !== 'string' || !UUID.test(value)) return false

    const version = parameters[0]

    if (version === undefined) return true
    if (version.toLowerCase() === 'max') return value.toLowerCase() === 'ffffffff-ffff-ffff-ffff-ffffffffffff'
    if (version === '0' || version.toLowerCase() === 'nil') return value === '00000000-0000-0000-0000-000000000000'

    return value[14]?.toLowerCase() === Number(version).toString(16)
  },

  ulid: ({ value }) => typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/i.test(value),

  ip: ({ value }) => isIPv4(value) || isIPv6(value),

  ipv4: ({ value }) => isIPv4(value),

  ipv6: ({ value }) => isIPv6(value),

  mac_address: ({ value }) => isMacAddress(value),

  hex_color: ({ value }) =>
    typeof value === 'string' && /^#(?:(?:[0-9a-f]{3}){1,2}|(?:[0-9a-f]{4}){1,2})$/i.test(value),

  base64: ({ value }) =>
    typeof value === 'string' && /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value),

  timezone: ({ value, parameters }) => typeof value === 'string' && isTimezone(value, parameters[0] ?? 'all'),

  // Comparisons ---------------------------------------------------------------------------------
  same: ({ value, parameters, validator, rule }) => {
    requireParameterCount(1, parameters, rule)

    return deepEqual(value, dataGet(validator.getData(), parameters[0] as string) ?? null)
  },

  different: ({ value, parameters, validator, rule }) => {
    requireParameterCount(1, parameters, rule)

    return parameters.every(
      (key) => !dataHas(validator.getData(), key) || !deepEqual(value, dataGet(validator.getData(), key)),
    )
  },

  confirmed: ({ value, parameters, validator, attribute }) =>
    deepEqual(value, dataGet(validator.getData(), parameters[0] ?? `${attribute}_confirmation`) ?? null),

  in: ({ value, parameters, validator, attribute }) => {
    if (isCollection(value) && validator.hasRule(attribute, ['array'])) {
      return valuesOf(value).every((item) => !isCollection(item) && parameters.includes(toStr(item)))
    }

    return !isCollection(value) && parameters.includes(toStr(value))
  },

  not_in: ({ value, parameters, validator, attribute }) => {
    if (isCollection(value) && validator.hasRule(attribute, ['array'])) {
      return valuesOf(value).every((item) => !isCollection(item) && !parameters.includes(toStr(item)))
    }

    return !isCollection(value) && !parameters.includes(toStr(value))
  },

  in_array: ({ value, parameters, validator, rule }) => {
    requireParameterCount(1, parameters, rule)

    const pattern = parameters[0] as string
    const others = Object.entries(dot(validator.getData()))
      .filter(([key]) => strIs(pattern, key))
      .map(([, other]) => other)

    return containsScalar(others, value)
  },

  in_array_keys: ({ value, parameters, rule }) => {
    requireParameterCount(1, parameters, rule)

    return isCollection(value) && parameters.some((key) => Object.prototype.hasOwnProperty.call(value, key))
  },

  distinct: ({ value, parameters, validator, attribute }) => {
    const others = validator.getDistinctValues(attribute)

    if (parameters.includes('ignore_case')) {
      return !others.some((other) => toStr(other).toLowerCase() === toStr(value).toLowerCase())
    }

    if (parameters.includes('strict')) return !others.some((other) => deepEqual(other, value))

    return !others.some((other) => (isCollection(other) ? deepEqual(other, value) : looseEquals(other, value)))
  },

  contains: ({ value, parameters }) =>
    isCollection(value) && parameters.every((parameter) => containsScalar(valuesOf(value), parameter)),

  doesnt_contain: ({ value, parameters }) =>
    isCollection(value) && !parameters.some((parameter) => containsScalar(valuesOf(value), parameter)),

  // Dates ---------------------------------------------------------------------------------------
  date: ({ value }) => parseDate(value) !== null,

  date_format: ({ value, parameters, rule }) => {
    requireParameterCount(1, parameters, rule)

    return stringOrNumeric(value) && parameters.some((format) => parseWithFormat(format, value) !== null)
  },

  date_equals: (context) => compareDates(context, (a, b) => a === b),

  after: (context) => compareDates(context, (a, b) => a > b),

  after_or_equal: (context) => compareDates(context, (a, b) => a >= b),

  before: (context) => compareDates(context, (a, b) => a < b),

  before_or_equal: (context) => compareDates(context, (a, b) => a <= b),

  // Files (Blob and File objects) ---------------------------------------------------------------
  file: ({ value }) => isFile(value),

  image: ({ value, parameters }) => {
    if (!isFile(value)) return false

    const allowed = ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp']

    if (parameters.includes('allow_svg')) allowed.push('svg')

    return guessExtensions(value).some((extension) => allowed.includes(extension))
  },

  mimes: ({ value, parameters }) => {
    if (!isFile(value)) return false

    const allowed = parameters.map((parameter) => parameter.toLowerCase())

    if (allowed.includes('jpg') || allowed.includes('jpeg')) allowed.push('jpg', 'jpeg')

    return guessExtensions(value).some((extension) => allowed.includes(extension))
  },

  mimetypes: ({ value, parameters }) => {
    if (!isFile(value)) return false

    const type = value.type.toLowerCase()

    return parameters.includes(type) || parameters.includes(`${type.split('/')[0]}/*`)
  },

  extensions: ({ value, parameters }) =>
    isFile(value) && parameters.map((parameter) => parameter.toLowerCase()).includes(fileExtension(value)),
}
