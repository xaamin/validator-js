import type { Validation } from './Validation'

/** The data being validated: any object, usually a form or a decoded JSON body */
export type ValidationData = Record<string, unknown>

/** A line, or a line per type for the size rules (`min.string`, `max.array`, ...) */
export type ValidationLine = string | { [type: string]: string }

/** The lines of a locale, in the same shape as Laravel's `lang/{locale}/validation.php` */
export interface ValidationLines {
  [rule: string]: ValidationLine | Record<string, unknown> | undefined
  custom?: Record<string, Record<string, ValidationLine>>
  attributes?: Record<string, string>
  values?: Record<string, Record<string, string>>
}

/** Inline messages: `{ required: '...', 'email.required': '...', 'items.*.name.required': '...' }` */
export type CustomMessages = Record<string, ValidationLine>

/** Display names: `{ email: 'email address', 'items.*.name': 'item name' }` */
export type CustomAttributes = Record<string, string>

/** Display names for values: `{ type: { cc: 'credit card' } }` */
export type CustomValues = Record<string, Record<string, string>>

/**
 * Anything that translates the `validation.*` keys. It returns the key itself when the line does
 * not exist, like Laravel's translator. A `lang.js-next` Translator fits this interface.
 */
export interface Translator {
  get(key: string, replace?: Record<string, unknown>, locale?: string): unknown
  getLocale?(): string
  setLocale?(locale: string): unknown
}

/** Records a failure from a rule object or closure; the message may be a translation key */
export type FailCallback = (message?: string, replace?: Record<string, unknown>) => void

/** Laravel's invokable rule: call `fail()` to reject the value. May be async. */
export interface ValidationRule {
  validate(attribute: string, value: unknown, fail: FailCallback, validator: Validation): void | Promise<void>
  /** Run even when the value is missing or empty (like `required`) */
  implicit?: boolean
}

/** Laravel's older rule contract: `passes()` and `message()`. May be async. */
export interface PassesRule {
  passes(attribute: string, value: unknown, validator: Validation): boolean | Promise<boolean>
  message(): string | string[]
  implicit?: boolean
}

/** A rule object that wants every value being validated (Laravel's `DataAwareRule`) */
export interface DataAwareRule {
  setData(data: ValidationData): unknown
}

/** A rule object that wants the validator instance (Laravel's `ValidatorAwareRule`) */
export interface ValidatorAwareRule {
  setValidator(validator: Validation): unknown
}

/** A closure rule: `(attribute, value, fail) => { if (bad) fail('The :attribute is invalid.') }` */
export type ClosureRule = (
  attribute: string,
  value: unknown,
  fail: FailCallback,
  validator: Validation,
) => void | Promise<void>

/** The callback of `Validator.extend()`: return whether the value passes. May be async. */
export type Extension = (
  attribute: string,
  value: unknown,
  parameters: string[],
  validator: Validation,
) => boolean | Promise<boolean>

/** The callback of `Validator.replacer()`: return the message with your placeholders replaced */
export type Replacer = (
  message: string,
  attribute: string,
  rule: string,
  parameters: string[],
  validator: Validation,
) => string

/** Formats an attribute without a display name: `first_name` → `first name` by default */
export type AttributeFormatter = (attribute: string) => string

type RuleWithoutParameters =
  | 'accepted'
  | 'active_url'
  | 'alpha'
  | 'alpha_dash'
  | 'alpha_num'
  | 'array'
  | 'ascii'
  | 'bail'
  | 'base64'
  | 'boolean'
  | 'confirmed'
  | 'date'
  | 'declined'
  | 'distinct'
  | 'email'
  | 'exclude'
  | 'file'
  | 'filled'
  | 'hex_color'
  | 'image'
  | 'integer'
  | 'ip'
  | 'ipv4'
  | 'ipv6'
  | 'json'
  | 'list'
  | 'lowercase'
  | 'mac_address'
  | 'missing'
  | 'nullable'
  | 'numeric'
  | 'present'
  | 'prohibited'
  | 'required'
  | 'sometimes'
  | 'string'
  | 'timezone'
  | 'ulid'
  | 'uppercase'
  | 'url'
  | 'uuid'

type RuleWithParameters =
  | 'accepted_if'
  | 'after'
  | 'after_or_equal'
  | 'alpha'
  | 'alpha_dash'
  | 'alpha_num'
  | 'array'
  | 'before'
  | 'before_or_equal'
  | 'between'
  | 'boolean'
  | 'confirmed'
  | 'contains'
  | 'date_equals'
  | 'date_format'
  | 'decimal'
  | 'declined_if'
  | 'different'
  | 'digits'
  | 'digits_between'
  | 'distinct'
  | 'doesnt_contain'
  | 'doesnt_end_with'
  | 'doesnt_start_with'
  | 'email'
  | 'ends_with'
  | 'exclude_if'
  | 'exclude_unless'
  | 'exclude_with'
  | 'exclude_without'
  | 'extensions'
  | 'gt'
  | 'gte'
  | 'image'
  | 'in'
  | 'in_array'
  | 'in_array_keys'
  | 'integer'
  | 'lt'
  | 'lte'
  | 'max'
  | 'max_digits'
  | 'mimes'
  | 'mimetypes'
  | 'min'
  | 'min_digits'
  | 'missing_if'
  | 'missing_unless'
  | 'missing_with'
  | 'missing_with_all'
  | 'multiple_of'
  | 'not_in'
  | 'not_regex'
  | 'numeric'
  | 'present_if'
  | 'present_unless'
  | 'present_with'
  | 'present_with_all'
  | 'prohibited_if'
  | 'prohibited_if_accepted'
  | 'prohibited_if_declined'
  | 'prohibited_unless'
  | 'prohibits'
  | 'regex'
  | 'required_array_keys'
  | 'required_if'
  | 'required_if_accepted'
  | 'required_if_declined'
  | 'required_unless'
  | 'required_with'
  | 'required_with_all'
  | 'required_without'
  | 'required_without_all'
  | 'same'
  | 'size'
  | 'starts_with'
  | 'timezone'
  | 'url'
  | 'uuid'

/** A rule string with autocompletion for the built-in rules (`'required'`, `'max:255'`, ...) */
export type RuleString = RuleWithoutParameters | `${RuleWithParameters}:${string}` | (string & {})

/** An object that renders to a rule string, like `Rule.in([...])` */
export interface StringableRule {
  toString(): string
}

/** A rule given as `[name, ...parameters]`: `['max', 255]`, `['in', 'a', 'b,c']` */
export type RuleTuple = readonly [string, ...unknown[]]

/** Object form kept from validatorjs: `{ in: ['a', 'b'] }`, `{ regex: /^\d+$/ }`, `{ min: 3 }` */
export type RuleObjectMap = { [rule: string]: unknown }

export type RuleItem =
  | RuleString
  | ValidationRule
  | PassesRule
  | ClosureRule
  | StringableRule
  | RuleTuple
  | RuleObjectMap

/** The rules of one attribute: `'required|email'` or `['required', 'email', Rule.in([...])]` */
export type AttributeRules = RuleString | ValidationRule | PassesRule | ClosureRule | StringableRule | RuleItem[]

/** All the rules. Nested objects are flattened: `{ user: { name: 'required' } }` is `user.name`. */
export interface RulesDefinition {
  [attribute: string]: AttributeRules | RulesDefinition
}

export interface FactoryOptions {
  /** Default locale. Default: `'en'` */
  locale?: string
  /** Locale used for lines missing in the current one. Default: `'en'` */
  fallbackLocale?: string
  /** Extra lines per locale, e.g. `{ es: esLines }` */
  messages?: Record<string, ValidationLines>
  /** Use your own translator (for example a lang.js-next Translator) */
  translator?: Translator
}
