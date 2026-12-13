import type { Validation } from './Validation'
import type { AttributeRules, FailCallback, StringableRule, ValidationData, ValidationRule } from './types'

type Condition = boolean | (() => boolean)

function evaluate(condition: Condition): boolean {
  return typeof condition === 'function' ? condition() : condition
}

/** Quotes values like Laravel, so values with commas survive: `in:"a,b","c"` */
function formatValues(values: readonly unknown[]): string {
  return values.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(',')
}

function formatDate(date: Date | string): string {
  return date instanceof Date ? date.toISOString() : date
}

/** Base for the rules that render to a rule string */
export abstract class RuleString implements StringableRule {
  abstract toString(): string
}

export class In extends RuleString {
  constructor(protected values: readonly unknown[]) {
    super()
  }

  toString(): string {
    return `in:${formatValues(this.values)}`
  }
}

export class NotIn extends In {
  toString(): string {
    return `not_in:${formatValues(this.values)}`
  }
}

/** A rule that applies only when its condition is true */
export class ConditionalRule extends RuleString {
  constructor(
    protected rule: string,
    protected condition: Condition,
  ) {
    super()
  }

  toString(): string {
    return evaluate(this.condition) ? this.rule : ''
  }
}

/** `Rule.when()`: rules that depend on the data */
export class ConditionalRules {
  constructor(
    protected condition: boolean | ((data: ValidationData) => boolean),
    protected rules: AttributeRules,
    protected defaultRules: AttributeRules = [],
  ) {}

  passes(data: ValidationData): boolean {
    return typeof this.condition === 'function' ? this.condition(data) : this.condition
  }

  resolve(data: ValidationData): AttributeRules {
    return this.passes(data) ? this.rules : this.defaultRules
  }
}

/** `Rule.forEach()`: rules built for every item of a wildcard attribute */
export class NestedRules {
  constructor(protected callback: (value: unknown, attribute: string, data: ValidationData) => AttributeRules) {}

  compile(value: unknown, attribute: string, data: ValidationData): AttributeRules {
    return this.callback(value, attribute, data)
  }
}

type EnumLike = Record<string, string | number> | readonly (string | number)[]

/** `Rule.enum()`: the value must be one of the values of a TypeScript enum, object or list */
export class Enum implements ValidationRule {
  readonly ruleName = 'enum'

  protected allowed: Array<string | number>

  protected onlyValues: Array<string | number> | null = null

  protected exceptValues: Array<string | number> = []

  constructor(type: EnumLike) {
    if (Array.isArray(type)) {
      this.allowed = [...type]
    } else {
      const object = type as Record<string, string | number>

      // Numeric TypeScript enums also map values back to names; skip those reverse entries
      this.allowed = Object.keys(object)
        .filter((key) => typeof object[object[key] as string] !== 'number')
        .map((key) => object[key] as string | number)
    }
  }

  only(values: Array<string | number> | string | number): this {
    this.onlyValues = Array.isArray(values) ? values : [values]

    return this
  }

  except(values: Array<string | number> | string | number): this {
    this.exceptValues = Array.isArray(values) ? values : [values]

    return this
  }

  validate(_attribute: string, value: unknown, fail: FailCallback): void {
    const passes = this.allowed.some(
      (allowed) =>
        (allowed === value || (typeof allowed === 'number' && typeof value === 'string' && String(allowed) === value)) &&
        (this.onlyValues === null || this.onlyValues.includes(allowed)) &&
        !this.exceptValues.includes(allowed),
    )

    if (!passes) fail('validation.enum')
  }
}

/** `Rule.anyOf()`: passes when the value passes any of the rule sets */
export class AnyOf implements ValidationRule {
  readonly ruleName = 'any_of'

  constructor(protected ruleSets: AttributeRules[]) {}

  validate(attribute: string, _value: unknown, fail: FailCallback, validator: Validation): void | Promise<void> {
    const results = this.ruleSets.map((rules) => validator.passesWith({ [attribute]: rules }))

    if (results.some((result) => result instanceof Promise)) {
      return Promise.all(results).then((all) => {
        if (!all.includes(true)) fail('validation.any_of')
      })
    }

    if (!results.includes(true)) fail('validation.any_of')
  }
}

/** Fluent rules joined with `|` */
abstract class FluentRule extends RuleString {
  protected constraints: string[]

  constructor(base: string) {
    super()
    this.constraints = [base]
  }

  /** Adds any rule string */
  rule(rule: string): this {
    this.constraints.push(rule)

    return this
  }

  toString(): string {
    return this.constraints.join('|')
  }
}

/** `Rule.date()`: `Rule.date().format('Y-m-d').afterToday()` */
export class DateRule extends FluentRule {
  constructor() {
    super('date')
  }

  format(format: string): this {
    this.constraints[0] = `date_format:${format}`

    return this
  }

  beforeToday(): this {
    return this.before('today')
  }

  afterToday(): this {
    return this.after('today')
  }

  todayOrBefore(): this {
    return this.beforeOrEqual('today')
  }

  todayOrAfter(): this {
    return this.afterOrEqual('today')
  }

  before(date: Date | string): this {
    return this.rule(`before:${formatDate(date)}`)
  }

  after(date: Date | string): this {
    return this.rule(`after:${formatDate(date)}`)
  }

  beforeOrEqual(date: Date | string): this {
    return this.rule(`before_or_equal:${formatDate(date)}`)
  }

  afterOrEqual(date: Date | string): this {
    return this.rule(`after_or_equal:${formatDate(date)}`)
  }

  between(from: Date | string, to: Date | string): this {
    return this.after(from).before(to)
  }

  betweenOrEqual(from: Date | string, to: Date | string): this {
    return this.afterOrEqual(from).beforeOrEqual(to)
  }
}

/** `Rule.numeric()`: `Rule.numeric().integer().min(1).max(10)` */
export class NumericRule extends FluentRule {
  constructor() {
    super('numeric')
  }

  integer(): this {
    return this.rule('integer')
  }

  decimal(min: number, max?: number): this {
    return this.rule(max === undefined ? `decimal:${min}` : `decimal:${min},${max}`)
  }

  min(value: number): this {
    return this.rule(`min:${value}`)
  }

  max(value: number): this {
    return this.rule(`max:${value}`)
  }

  between(min: number, max: number): this {
    return this.rule(`between:${min},${max}`)
  }

  gt(field: string | number): this {
    return this.rule(`gt:${field}`)
  }

  gte(field: string | number): this {
    return this.rule(`gte:${field}`)
  }

  lt(field: string | number): this {
    return this.rule(`lt:${field}`)
  }

  lte(field: string | number): this {
    return this.rule(`lte:${field}`)
  }

  multipleOf(value: number): this {
    return this.rule(`multiple_of:${value}`)
  }

  digits(length: number): this {
    return this.rule(`digits:${length}`)
  }

  digitsBetween(min: number, max: number): this {
    return this.rule(`digits_between:${min},${max}`)
  }

  minDigits(length: number): this {
    return this.rule(`min_digits:${length}`)
  }

  maxDigits(length: number): this {
    return this.rule(`max_digits:${length}`)
  }
}

/** `Rule.email()`: `Rule.email().strict()` */
export class EmailRule extends RuleString {
  protected validations = new Set<string>()

  rfcCompliant(strict = false): this {
    this.validations.add(strict ? 'strict' : 'rfc')

    return this
  }

  strict(): this {
    return this.rfcCompliant(true)
  }

  /** PHP's `filter_var()` validation; `allowUnicode` uses `filter_unicode` */
  withNativeValidation(allowUnicode = false): this {
    this.validations.add(allowUnicode ? 'filter_unicode' : 'filter')

    return this
  }

  toString(): string {
    return this.validations.size ? `email:${[...this.validations].join(',')}` : 'email'
  }
}

/** Builders for rules that are easier to write as objects, like Laravel's `Rule` class */
export const Rule = {
  in(values: readonly unknown[] | unknown, ...more: unknown[]): In {
    return new In(Array.isArray(values) ? values : [values, ...more])
  },

  notIn(values: readonly unknown[] | unknown, ...more: unknown[]): NotIn {
    return new NotIn(Array.isArray(values) ? values : [values, ...more])
  },

  requiredIf(condition: Condition): ConditionalRule {
    return new ConditionalRule('required', condition)
  },

  excludeIf(condition: Condition): ConditionalRule {
    return new ConditionalRule('exclude', condition)
  },

  prohibitedIf(condition: Condition): ConditionalRule {
    return new ConditionalRule('prohibited', condition)
  },

  when(
    condition: boolean | ((data: ValidationData) => boolean),
    rules: AttributeRules,
    defaultRules: AttributeRules = [],
  ): ConditionalRules {
    return new ConditionalRules(condition, rules, defaultRules)
  },

  unless(
    condition: boolean | ((data: ValidationData) => boolean),
    rules: AttributeRules,
    defaultRules: AttributeRules = [],
  ): ConditionalRules {
    return new ConditionalRules(
      typeof condition === 'function' ? (data) => !condition(data) : !condition,
      rules,
      defaultRules,
    )
  },

  forEach(callback: (value: unknown, attribute: string, data: ValidationData) => AttributeRules): NestedRules {
    return new NestedRules(callback)
  },

  enum(type: EnumLike): Enum {
    return new Enum(type)
  },

  anyOf(ruleSets: AttributeRules[]): AnyOf {
    return new AnyOf(ruleSets)
  },

  array(keys: readonly string[] = []): string {
    return keys.length ? `array:${keys.join(',')}` : 'array'
  },

  contains(values: readonly unknown[] | unknown, ...more: unknown[]): string {
    return `contains:${formatValues(Array.isArray(values) ? values : [values, ...more])}`
  },

  doesntContain(values: readonly unknown[] | unknown, ...more: unknown[]): string {
    return `doesnt_contain:${formatValues(Array.isArray(values) ? values : [values, ...more])}`
  },

  date(): DateRule {
    return new DateRule()
  },

  numeric(): NumericRule {
    return new NumericRule()
  },

  email(): EmailRule {
    return new EmailRule()
  },
}
