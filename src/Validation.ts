import type { Factory } from './Factory'
import { MessageBag } from './MessageBag'
import { type ParsedRule, type RuleObject, RuleParser, normalizeRuleName } from './RuleParser'
import { replacers } from './replacers'
import { EXCLUDE_RULES, IMPLICIT_RULES, NUMERIC_RULES, SIZE_RULES, rules as builtinRules } from './rules'
import { dataGet, dataHas, dataSet, dot, isCollection, isPlainObject } from './support/data'
import { isFile } from './support/files'
import { escapeRegExp, isNumeric, phpTrim, mbLength, snake, strIs, toNumber, toStr, ucfirst } from './support/php'
import type {
  AttributeFormatter,
  AttributeRules,
  CustomAttributes,
  CustomMessages,
  CustomValues,
  DataAwareRule,
  FailCallback,
  PassesRule,
  RulesDefinition,
  ValidationData,
  ValidationLine,
  ValidationRule,
  ValidatorAwareRule,
} from './types'
import { ValidatedInput } from './ValidatedInput'
import { ValidationException } from './ValidationException'

type AfterCallback = (validator: Validation) => unknown
type SometimesCallback = (input: ValidationData, item: unknown) => boolean

/** A step of the validation that may need to wait for an async rule */
type Run<T> = Generator<unknown, T, unknown>

const ORDINALS = ['', 'second-', 'third-', 'fourth-', 'fifth-', 'sixth-', 'seventh-', 'eighth-', 'ninth-', 'tenth-']

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return typeof (value as PromiseLike<unknown> | null)?.then === 'function'
}

/** What `passes()`, `fails()` and `validate()` return: a promise in async validations */
export type ValidationResult<Async extends boolean, T> = Async extends true ? Promise<T> : T

const ASYNC_RULE =
  'An async rule was found in a sync validation. Create it with Validator.async(data, rules) instead.'

const PENDING =
  'The async validation has not finished: await passes(), fails() or validate() before reading the results.'

/** Runs a validation step without waiting; throws when a rule is async */
function runSync<T>(run: Run<T>): T {
  let step = run.next()

  while (!step.done) {
    if (isThenable(step.value)) {
      // Nobody will wait for it; keep a later rejection from being reported as unhandled
      Promise.resolve(step.value).catch(() => undefined)

      throw new Error(ASYNC_RULE)
    }

    step = run.next(step.value)
  }

  return step.value
}

/** Runs a validation step, waiting for the promises it meets */
async function runAsync<T>(run: Run<T>): Promise<T> {
  let step = run.next()

  while (!step.done) {
    step = run.next(isThenable(step.value) ? await step.value : step.value)
  }

  return step.value
}

/**
 * One validation of some data against some rules, like Laravel's `Illuminate\Validation\Validator`.
 * Create it with `Validator.make(data, rules, messages, attributes)`.
 */
export class Validation<TData extends ValidationData = ValidationData, Async extends boolean = boolean> {
  protected data: TData

  /** Everything that added rules, replayed when the data changes */
  protected ruleSources: Array<() => void> = []

  protected rules: Record<string, ParsedRule[]> = {}

  protected implicitAttributes: Record<string, string[]> = {}

  protected customMessages: CustomMessages

  protected customAttributes: CustomAttributes

  protected customValues: CustomValues = {}

  protected bag: MessageBag | null = null

  protected failedRules: Record<string, Record<string, string[]>> = {}

  protected excludeAttributes: string[] = []

  protected afterCallbacks: AfterCallback[] = []

  protected stopOnFirst = false

  protected locale: string | undefined

  protected attributeFormatter: AttributeFormatter | null = null

  /** True while the rules of an async validation run; the results are not ready yet */
  protected running = false

  constructor(
    protected readonly factory: Factory,
    data: TData,
    rules: RulesDefinition,
    messages: CustomMessages = {},
    attributes: CustomAttributes = {},
    protected readonly async: Async = false as Async,
  ) {
    this.data = (data ?? {}) as TData
    this.customMessages = { ...messages }
    this.customAttributes = { ...attributes }
    this.setRules(rules)
  }

  // Running -------------------------------------------------------------------------------------

  /**
   * Validates the data. Sync validations return a boolean and throw when they meet an async rule;
   * async ones (`Validator.async()`) return a promise and validate attributes concurrently.
   */
  passes(): ValidationResult<Async, boolean> {
    if (!this.async) return runSync(this.run()) as ValidationResult<Async, boolean>

    this.running = true

    return runAsync(this.run()).finally(() => {
      this.running = false
    }) as ValidationResult<Async, boolean>
  }

  fails(): ValidationResult<Async, boolean> {
    return this.then(this.passes(), (passed) => !passed)
  }

  /** Returns the validated data or throws a `ValidationException` */
  validate(): ValidationResult<Async, Partial<TData>> {
    return this.then(this.passes(), (passed) => {
      if (!passed) throw new ValidationException(this)

      return this.validated()
    })
  }

  /** Whether `passes()` returns a promise */
  isAsync(): Async {
    return this.async
  }

  protected then<T, R>(value: ValidationResult<Async, T>, callback: (value: T) => R): ValidationResult<Async, R> {
    return (this.async ? (value as Promise<T>).then(callback) : callback(value as T)) as ValidationResult<Async, R>
  }

  /** Runs the steps of attributes: in order when sync, concurrently when async */
  protected step(run: Run<void>): void | Promise<void> {
    return this.async ? runAsync(run) : runSync(run)
  }

  protected *run(): Run<boolean> {
    this.bag = new MessageBag()
    this.failedRules = {}
    this.excludeAttributes = []

    const running: Array<Promise<void>> = []

    for (const [attribute, rules] of Object.entries(this.rules)) {
      if (this.shouldBeExcluded(attribute)) continue

      if (this.stopOnFirst) {
        // Stopping at the first failure needs the previous attributes finished
        if (running.length) yield Promise.all(running.splice(0))
        if (this.bag.isNotEmpty()) break
      }

      const result = this.step(this.validateAttributeRules(attribute, rules))

      if (result instanceof Promise) running.push(result)
    }

    if (running.length) {
      yield Promise.all(running)
      this.sortMessages()
    }

    // After callbacks read and add errors
    this.running = false

    for (const callback of this.afterCallbacks) {
      yield callback(this)
    }

    return this.bag.isEmpty()
  }

  /** The rules of one attribute run in order: `bail` and implicit rules may stop the rest */
  protected *validateAttributeRules(attribute: string, rules: ParsedRule[]): Run<void> {
    for (const rule of rules) {
      yield* this.validateAttribute(attribute, rule)

      if (this.shouldBeExcluded(attribute) || this.shouldStopValidating(attribute)) break
    }
  }

  /** Async attributes finish in any order; keep the messages in the order of the rules */
  protected sortMessages(): void {
    const messages = (this.bag as MessageBag).messages()
    const keys = [...new Set([...Object.keys(this.rules), ...Object.keys(messages)])]

    this.bag = new MessageBag(Object.fromEntries(keys.filter((key) => key in messages).map((key) => [key, messages[key] as string[]])))
  }

  /** Runs other rules over the same data: used by `Rule.anyOf()` */
  passesWith(rules: RulesDefinition): boolean | Promise<boolean> {
    return this.subValidation(rules).passes()
  }

  /** A validation of the same data with other rules, in the same mode (sync or async) */
  subValidation(rules: RulesDefinition): Validation<TData, boolean> {
    const args = [this.data, rules, this.customMessages, this.customAttributes] as const
    const validation = this.async ? this.factory.async(...args) : this.factory.make(...args)

    return validation.setLocale(this.getLocale())
  }

  protected *validateAttribute(attribute: string, rule: ParsedRule): Run<void> {
    const value = this.getValue(attribute)

    if (!this.isValidatable(rule, attribute, value)) return

    if (rule.object) {
      yield* this.validateUsingCustomRule(attribute, value, rule.object, rule.name)

      return
    }

    const passed = yield this.callRule(rule, attribute, value)

    if (!passed) this.addFailure(attribute, rule.name, rule.parameters)
  }

  protected callRule(rule: ParsedRule, attribute: string, value: unknown): unknown {
    const extension = this.factory.getExtension(rule.name)

    if (extension) return extension(attribute, value, rule.parameters, this)

    const builtin = builtinRules[rule.name]

    if (!builtin) throw new Error(`Validation rule "${rule.name}" does not exist.`)

    return builtin({ attribute, value, parameters: rule.parameters, validator: this, rule: rule.name, regex: rule.regex })
  }

  protected *validateUsingCustomRule(attribute: string, value: unknown, rule: RuleObject, name: string): Run<void> {
    const aware = rule as Partial<DataAwareRule & ValidatorAwareRule>

    if (typeof aware.setData === 'function') aware.setData(this.data)
    if (typeof aware.setValidator === 'function') aware.setValidator(this)

    const failures: Array<[string | undefined, Record<string, unknown> | undefined]> = []

    if (typeof (rule as ValidationRule).validate === 'function') {
      const fail: FailCallback = (message, replace) => {
        failures.push([message, replace])
      }

      yield (rule as ValidationRule).validate(attribute, value, fail, this)
    } else {
      const passed = yield (rule as PassesRule).passes(attribute, value, this)

      if (!passed) {
        const messages = (rule as PassesRule).message()

        for (const message of Array.isArray(messages) ? messages : [messages]) failures.push([message, undefined])
      }
    }

    if (failures.length === 0) return

    this.recordFailedRule(attribute, name, [])

    const inline = this.getInlineMessage(attribute, name)

    for (const [message, replace] of failures) {
      const text = inline ?? this.translateIfKey(message ?? this.getMessage(attribute, name))

      this.currentBag().add(attribute, this.makeReplacements(text, attribute, name, [], replace))
    }
  }

  protected translateIfKey(message: string): string {
    const line = this.translate(message)

    return typeof line === 'string' ? line : message
  }

  /** Adds an error for a rule, like Laravel's `addFailure()`; exclude rules exclude instead */
  addFailure(attribute: string, rule: string, parameters: string[] = []): void {
    const name = normalizeRuleName(rule)

    if (EXCLUDE_RULES.includes(name)) {
      this.excludeAttributes.push(attribute)

      return
    }

    this.currentBag().add(
      attribute,
      this.makeReplacements(this.getMessage(attribute, name), attribute, name, parameters),
    )
    this.recordFailedRule(attribute, name, parameters)
  }

  protected recordFailedRule(attribute: string, rule: string, parameters: string[]): void {
    const studly = rule.replace(/(^|_)([a-z0-9])/g, (_, __, char: string) => char.toUpperCase())

    this.failedRules[attribute] = { ...(this.failedRules[attribute] ?? {}), [studly]: parameters }
  }

  // When rules apply --------------------------------------------------------------------------

  protected isValidatable(rule: ParsedRule, attribute: string, value: unknown): boolean {
    if (EXCLUDE_RULES.includes(rule.name)) return true

    return (
      this.presentOrRuleIsImplicit(rule, attribute, value) &&
      this.passesOptionalCheck(attribute) &&
      this.isNotNullIfMarkedAsNullable(rule, attribute, value)
    )
  }

  protected presentOrRuleIsImplicit(rule: ParsedRule, attribute: string, value: unknown): boolean {
    if (typeof value === 'string' && phpTrim(value) === '') return this.isImplicit(rule)

    return dataHas(this.data, attribute) || this.isImplicit(rule)
  }

  protected passesOptionalCheck(attribute: string): boolean {
    return !this.hasRule(attribute, ['sometimes']) || dataHas(this.data, attribute)
  }

  protected isNotNullIfMarkedAsNullable(rule: ParsedRule, attribute: string, value: unknown): boolean {
    return this.isImplicit(rule) || !this.hasRule(attribute, ['nullable']) || value !== null
  }

  isImplicit(rule: ParsedRule): boolean {
    if (rule.object) return rule.object.implicit === true

    return IMPLICIT_RULES.includes(rule.name) || this.factory.isImplicitExtension(rule.name)
  }

  protected shouldStopValidating(attribute: string): boolean {
    if (this.hasRule(attribute, ['bail'])) return this.currentBag().has(attribute)

    const failed = Object.keys(this.failedRules[attribute] ?? {}).map(normalizeRuleName)

    return failed.some((rule) => IMPLICIT_RULES.includes(rule) || this.factory.isImplicitExtension(rule))
  }

  protected shouldBeExcluded(attribute: string): boolean {
    return this.excludeAttributes.some(
      (excluded) => attribute === excluded || attribute.startsWith(`${excluded}.`),
    )
  }

  // Data and rules ------------------------------------------------------------------------------

  getData(): TData {
    return this.data
  }

  setData(data: TData): this {
    this.data = data
    this.rules = {}
    this.implicitAttributes = {}

    for (const apply of this.ruleSources) apply()

    return this
  }

  getValue(attribute: string): unknown {
    return dataGet(this.data, attribute)
  }

  /** The parsed rules per attribute, with wildcards expanded */
  getRules(): Record<string, ParsedRule[]> {
    return this.rules
  }

  setRules(rules: RulesDefinition): this {
    this.ruleSources = []
    this.rules = {}
    this.implicitAttributes = {}

    return this.addRules(rules)
  }

  protected parser(): RuleParser {
    return new RuleParser(this.data, (rule) => this.factory.isDependentExtension(rule))
  }

  /** Adds rules to the current ones */
  addRules(rules: RulesDefinition): this {
    return this.addRuleSource(() => this.mergeRules(rules))
  }

  protected addRuleSource(apply: () => void): this {
    this.ruleSources.push(apply)
    apply()

    return this
  }

  protected mergeRules(rules: RulesDefinition): void {
    const exploded = this.parser().explode(rules)

    for (const [attribute, parsed] of Object.entries(exploded.rules)) {
      this.rules[attribute] = [...(this.rules[attribute] ?? []), ...parsed]
    }

    for (const [attribute, list] of Object.entries(exploded.implicitAttributes)) {
      this.implicitAttributes[attribute] = [...new Set([...(this.implicitAttributes[attribute] ?? []), ...list])]
    }
  }

  /** Adds rules when the callback returns true: `sometimes('reason', 'required', (input) => ...)` */
  sometimes(attribute: string | string[], rules: AttributeRules, callback: SometimesCallback): this {
    return this.addRuleSource(() => this.mergeSometimes(attribute, rules, callback))
  }

  protected mergeSometimes(attribute: string | string[], rules: AttributeRules, callback: SometimesCallback): void {
    for (const key of Array.isArray(attribute) ? attribute : [attribute]) {
      const exploded = this.parser().explode({ [key]: rules })

      for (const [attributeKey, parsed] of Object.entries(exploded.rules)) {
        const item = key.includes('*') ? dataGet(this.data, attributeKey.split('.').slice(0, -1).join('.')) : this.data

        if (callback(this.data, item ?? {})) {
          this.rules[attributeKey] = [...(this.rules[attributeKey] ?? []), ...parsed]

          for (const [pattern, list] of Object.entries(exploded.implicitAttributes)) {
            this.implicitAttributes[pattern] = [...new Set([...(this.implicitAttributes[pattern] ?? []), ...list])]
          }
        }
      }
    }
  }

  /** Whether an attribute has any of the given rules */
  hasRule(attribute: string, rules: string[]): boolean {
    return (this.rules[attribute] ?? []).some((rule) => rules.includes(rule.name))
  }

  /** The first format of the `date_format` rule of an attribute */
  getDateFormat(attribute: string): string | undefined {
    return this.rules[attribute]?.find((rule) => rule.name === 'date_format')?.parameters[0]
  }

  /** The values to compare for `distinct`: every other item of the same wildcard attribute */
  getDistinctValues(attribute: string): unknown[] {
    const primary = this.getPrimaryAttribute(attribute)

    return (this.implicitAttributes[primary] ?? [])
      .filter((other) => other !== attribute && dataHas(this.data, other))
      .map((other) => this.getValue(other))
  }

  /** The other field and the values of the `*_if` / `*_unless` rules, converted like Laravel */
  parseDependentRuleParameters(parameters: string[]): [unknown[], unknown] {
    const field = parameters[0] as string
    const other = this.getValue(field)
    let values: unknown[] = parameters.slice(1)

    if (this.hasRule(field, ['boolean']) || typeof other === 'boolean') {
      values = values.map((value) => (value === 'true' ? true : value === 'false' ? false : value))
    }

    if (other === null || other === undefined) {
      values = values.map((value) => (value === 'null' ? null : value))
    }

    return [values, other]
  }

  /** The size of a value: number, length of a string, items in an array, kilobytes of a file */
  getSize(attribute: string, value: unknown): number {
    if (typeof value === 'number') return value
    if (this.hasRule(attribute, NUMERIC_RULES) && isNumeric(value)) return toNumber(value)
    if (Array.isArray(value)) return value.length
    if (isPlainObject(value)) return Object.keys(value).length
    if (isFile(value)) return value.size / 1024

    return mbLength(toStr(value))
  }

  /** `numeric`, `array`, `file` or `string`: picks the line of the size rules */
  getAttributeType(attribute: string): string {
    const value = this.getValue(attribute)

    if (this.hasRule(attribute, NUMERIC_RULES) || typeof value === 'number') return 'numeric'
    if (this.hasRule(attribute, ['array', 'list']) || isCollection(value)) return 'array'
    if (isFile(value)) return 'file'

    return 'string'
  }

  // Results ---------------------------------------------------------------------------------------

  /** The error messages; validates first if needed */
  errors(): MessageBag {
    return this.messages()
  }

  messages(): MessageBag {
    if (this.running || (!this.bag && this.async)) throw new Error(PENDING)
    if (!this.bag) this.passes()

    return this.bag as MessageBag
  }

  /** The bag being filled while the rules run */
  protected currentBag(): MessageBag {
    return this.bag as MessageBag
  }

  getMessageBag(): MessageBag {
    return this.messages()
  }

  /** The rules that failed per attribute: `{ email: { Required: [] } }` */
  failed(): Record<string, Record<string, string[]>> {
    return this.failedRules
  }

  /** The validated data: only the attributes that have rules. Throws when invalid. */
  validated(): Partial<TData> {
    if (this.messages().isNotEmpty()) throw new ValidationException(this)

    const results: Record<string, unknown> = {}
    const attributes = Object.keys(this.rules)

    for (const attribute of attributes) {
      if (this.shouldBeExcluded(attribute) || !dataHas(this.data, attribute)) continue

      const value = this.getValue(attribute)

      if (
        this.factory.excludesUnvalidatedArrayKeys() &&
        this.hasRule(attribute, ['array', 'list']) &&
        value !== null &&
        attributes.some((other) => other.startsWith(`${attribute}.`))
      ) {
        continue
      }

      dataSet(results, attribute, value)
    }

    return results as Partial<TData>
  }

  /** The validated data as a `ValidatedInput`, or only some keys of it */
  safe(): ValidatedInput<Partial<TData>>
  safe(keys: string[]): Partial<TData>
  safe(keys?: string[]): ValidatedInput<Partial<TData>> | Partial<TData> {
    const input = new ValidatedInput(this.validated())

    return keys ? input.only(keys) : input
  }

  /** The top level data without errors */
  valid(): Partial<TData> {
    const invalid = this.invalidKeys()

    return Object.fromEntries(Object.entries(this.data).filter(([key]) => !invalid.has(key))) as Partial<TData>
  }

  /** The top level data with errors */
  invalid(): Partial<TData> {
    const invalid = this.invalidKeys()

    return Object.fromEntries(Object.entries(this.data).filter(([key]) => invalid.has(key))) as Partial<TData>
  }

  protected invalidKeys(): Set<string> {
    return new Set(this.messages().keys().map((key) => key.split('.')[0] as string))
  }

  // Options ---------------------------------------------------------------------------------------

  /** Stop at the first attribute that fails */
  stopOnFirstFailure(stop = true): this {
    this.stopOnFirst = stop

    return this
  }

  /** Runs after the rules; add errors with `validator.errors().add()`. May be async. */
  after(callback: AfterCallback | AfterCallback[]): this {
    this.afterCallbacks.push(...(Array.isArray(callback) ? callback : [callback]))

    return this
  }

  getCustomMessages(): CustomMessages {
    return this.customMessages
  }

  getCustomAttributes(): CustomAttributes {
    return this.customAttributes
  }

  setCustomMessages(messages: CustomMessages): this {
    Object.assign(this.customMessages, messages)

    return this
  }

  /** Display names of the attributes: `{ email: 'email address' }` */
  setAttributeNames(attributes: CustomAttributes): this {
    this.customAttributes = { ...attributes }

    return this
  }

  addCustomAttributes(attributes: CustomAttributes): this {
    Object.assign(this.customAttributes, attributes)

    return this
  }

  /** Display names of values: `{ payment: { cc: 'credit card' } }` */
  setValueNames(values: CustomValues): this {
    this.customValues = { ...values }

    return this
  }

  addCustomValues(values: CustomValues): this {
    Object.assign(this.customValues, values)

    return this
  }

  /** Formats the attributes without a display name */
  setAttributeFormatter(formatter: AttributeFormatter | null): this {
    this.attributeFormatter = formatter

    return this
  }

  /** Alias of `setAttributeFormatter()`, as in Laravel */
  setImplicitAttributesFormatter(formatter: AttributeFormatter | null): this {
    return this.setAttributeFormatter(formatter)
  }

  /** Locale of the messages of this validation */
  setLocale(locale: string): this {
    this.locale = locale

    return this
  }

  getLocale(): string {
    return this.locale ?? this.factory.getLocale()
  }

  getFactory(): Factory {
    return this.factory
  }

  // Messages ------------------------------------------------------------------------------------

  protected translate(key: string): unknown {
    const line = this.factory.getTranslator().get(key, {}, this.locale)

    return line === key ? undefined : line
  }

  /** The message template for a failed rule, before replacements */
  getMessage(attribute: string, rule: string): string {
    const lowerRule = snake(rule)
    const inline = this.getInlineMessage(attribute, lowerRule)

    if (inline !== undefined) return inline

    const isSizeRule = SIZE_RULES.includes(lowerRule)
    const type = this.getAttributeType(attribute)
    const customKey = `custom.${attribute}.${lowerRule}`
    const custom = this.getCustomMessageFromTranslator(isSizeRule ? [`${customKey}.${type}`, customKey] : [customKey])

    if (custom !== undefined) return custom

    if (isSizeRule) return this.lineOrKey(`validation.${lowerRule}.${type}`)

    const line = this.translate(`validation.${lowerRule}`)

    if (typeof line === 'string') return line

    const fallback = this.fromLocalArray(attribute, lowerRule, this.factory.getFallbackMessages())

    return typeof fallback === 'string' ? fallback : `validation.${lowerRule}`
  }

  protected lineOrKey(key: string): string {
    const line = this.translate(key)

    return typeof line === 'string' ? line : key
  }

  protected getInlineMessage(attribute: string, rule: string): string | undefined {
    const entry = this.fromLocalArray(attribute, snake(rule), this.customMessages)

    if (entry === undefined || typeof entry === 'string') return entry

    return entry[this.getAttributeType(attribute)]
  }

  /** Looks for `attribute.rule`, `rule` and `attribute` in custom messages; keys may have `*` */
  protected fromLocalArray(
    attribute: string,
    rule: string,
    source: Record<string, ValidationLine>,
  ): ValidationLine | undefined {
    const sourceKeys = Object.keys(source)

    for (const key of [`${attribute}.${rule}`, rule, attribute]) {
      for (const sourceKey of sourceKeys) {
        const matches = sourceKey.includes('*')
          ? new RegExp(`^${sourceKey.split('*').map(escapeRegExp).join('[^.]*')}$`, 'u').test(key)
          : sourceKey === key

        if (matches) return source[sourceKey]
      }
    }

    return undefined
  }

  protected getCustomMessageFromTranslator(keys: string[]): string | undefined {
    for (const key of keys) {
      const line = this.translate(`validation.${key}`)

      if (typeof line === 'string') return line
    }

    const custom = this.translate('validation.custom')

    if (!isPlainObject(custom)) return undefined

    const lines = dot(custom)

    for (const key of keys) {
      const search = key.slice('custom.'.length)

      for (const [pattern, line] of Object.entries(lines)) {
        if (typeof line === 'string' && pattern.includes('*') && strIs(pattern, search)) return line
      }
    }

    return undefined
  }

  /** The wildcard attribute a concrete attribute came from (`items.0.id` → `items.*.id`) */
  getPrimaryAttribute(attribute: string): string {
    for (const [pattern, attributes] of Object.entries(this.implicitAttributes)) {
      if (attributes.includes(attribute)) return pattern
    }

    return attribute
  }

  /** The name shown in messages: a custom name, a translated name, or the formatted attribute */
  getDisplayableAttribute(attribute: string): string {
    const primary = this.getPrimaryAttribute(attribute)

    for (const name of [attribute, primary]) {
      if (this.customAttributes[name] !== undefined) return this.customAttributes[name] as string

      const line = this.translate(`validation.attributes.${name}`)

      if (typeof line === 'string') return line
    }

    const formatter = this.attributeFormatter ?? this.factory.getAttributeFormatter()

    if (formatter) return formatter(attribute)

    // Laravel leaves the expanded wildcard attributes as they are
    if (primary !== attribute) return attribute

    return snake(attribute).replace(/_/g, ' ')
  }

  /** The text shown for a value: a custom name, a translated name, `true`/`false`, `empty` */
  getDisplayableValue(attribute: string, value: unknown): string {
    const primary = this.getPrimaryAttribute(attribute)

    if (isCollection(value)) return 'array'

    const text = toStr(value)

    for (const name of [attribute, primary]) {
      const custom = this.customValues[name]?.[text]

      if (custom !== undefined) return custom

      const line = this.translate(`validation.values.${name}.${text}`)

      if (typeof line === 'string') return line
    }

    if (typeof value === 'boolean') return value ? 'true' : 'false'
    if (value === null || value === undefined) return 'empty'

    return text
  }

  /** Replaces `:attribute`, `:input`, `:index`, `:position` and the placeholders of the rule */
  makeReplacements(
    message: string,
    attribute: string,
    rule: string,
    parameters: string[],
    extra: Record<string, unknown> = {},
  ): string {
    const name = this.getDisplayableAttribute(attribute)
    let result = message
      .split(':attribute')
      .join(name)
      .split(':ATTRIBUTE')
      .join(name.toUpperCase())
      .split(':Attribute')
      .join(ucfirst(name))

    const input = this.getValue(attribute)

    if (!isCollection(input) && result.includes(':input')) {
      result = result.split(':input').join(this.getDisplayableValue(attribute, input))
    }

    result = this.replaceIndexAndPosition(result, attribute)

    for (const [key, value] of Object.entries(extra)) {
      result = result.split(`:${key}`).join(toStr(value))
    }

    const lowerRule = snake(rule)
    const custom = this.factory.getReplacer(lowerRule)

    if (custom) return custom(result, attribute, lowerRule, parameters, this)

    const builtin = replacers[lowerRule]

    return builtin ? builtin(result, attribute, lowerRule, parameters, this) : result
  }

  protected replaceIndexAndPosition(message: string, attribute: string): string {
    if (!message.includes('index') && !message.includes('position')) return message

    const indexes = attribute.split('.').filter((segment) => /^\d+$/.test(segment))
    let result = message

    for (let index = ORDINALS.length - 1; index >= 0; index--) {
      const segment = indexes[index]

      if (segment === undefined) continue

      const ordinal = ORDINALS[index] as string

      result = result
        .split(`:${ordinal}index`)
        .join(segment)
        .split(`:${ordinal}position`)
        .join(String(Number(segment) + 1))
    }

    return result
  }
}
