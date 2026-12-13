import { ArrayTranslator } from './ArrayTranslator'
import { normalizeRuleName } from './RuleParser'
import type {
  AttributeFormatter,
  CustomAttributes,
  CustomMessages,
  Extension,
  FactoryOptions,
  Replacer,
  RulesDefinition,
  Translator,
  ValidationData,
  ValidationLine,
  ValidationLines,
} from './types'
import { Validation } from './Validation'

/**
 * Creates validations and keeps what they share: custom rules, replacers, translations and the
 * locale. Like Laravel's `Illuminate\Validation\Factory`; the `Validator` facade wraps one.
 */
export class Factory {
  protected translator: Translator

  protected extensions: Record<string, Extension> = {}

  protected implicitExtensions = new Set<string>()

  protected dependentExtensions = new Set<string>()

  protected replacers: Record<string, Replacer> = {}

  protected fallbackMessages: Record<string, ValidationLine> = {}

  protected attributeFormatter: AttributeFormatter | null = null

  protected excludeArrayKeys = true

  constructor(options: FactoryOptions = {}) {
    this.translator = options.translator ?? new ArrayTranslator(options.locale ?? 'en', options.fallbackLocale ?? 'en')

    for (const [locale, lines] of Object.entries(options.messages ?? {})) {
      this.addMessages(locale, lines)
    }

    if (options.translator && options.locale) this.setLocale(options.locale)
  }

  /** Creates a sync validation: `passes()` returns a boolean. `make(data, rules, messages?, attributes?)` */
  make<T extends ValidationData>(
    data: T,
    rules: RulesDefinition,
    messages: CustomMessages = {},
    attributes: CustomAttributes = {},
  ): Validation<T, false> {
    return new Validation<T, false>(this, data, rules, messages, attributes, false)
  }

  /** Creates an async validation: `passes()` returns a promise and async rules run concurrently */
  async<T extends ValidationData>(
    data: T,
    rules: RulesDefinition,
    messages: CustomMessages = {},
    attributes: CustomAttributes = {},
  ): Validation<T, true> {
    return new Validation<T, true>(this, data, rules, messages, attributes, true)
  }

  /** Validates and returns the validated data, or throws a `ValidationException` */
  validate<T extends ValidationData>(
    data: T,
    rules: RulesDefinition,
    messages: CustomMessages = {},
    attributes: CustomAttributes = {},
  ): Partial<T> {
    return this.make(data, rules, messages, attributes).validate()
  }

  /** Registers a rule: `extend('uppercase', (attribute, value) => ..., 'The :attribute ...')` */
  extend(rule: string, extension: Extension, message?: string): this {
    const name = normalizeRuleName(rule)

    this.extensions[name] = extension
    this.implicitExtensions.delete(name)
    this.dependentExtensions.delete(name)

    if (message !== undefined) this.fallbackMessages[name] = message

    return this
  }

  /** Registers a rule that runs even when the value is missing or empty */
  extendImplicit(rule: string, extension: Extension, message?: string): this {
    this.extend(rule, extension, message)
    this.implicitExtensions.add(normalizeRuleName(rule))

    return this
  }

  /** Registers an implicit rule whose parameters name other fields (`*` takes the item's index) */
  extendDependent(rule: string, extension: Extension, message?: string): this {
    this.extendImplicit(rule, extension, message)
    this.dependentExtensions.add(normalizeRuleName(rule))

    return this
  }

  /** Replaces your own placeholders in the messages of a rule */
  replacer(rule: string, replacer: Replacer): this {
    this.replacers[normalizeRuleName(rule)] = replacer

    return this
  }

  getExtension(rule: string): Extension | undefined {
    return this.extensions[rule]
  }

  isImplicitExtension(rule: string): boolean {
    return this.implicitExtensions.has(rule)
  }

  isDependentExtension(rule: string): boolean {
    return this.dependentExtensions.has(rule)
  }

  getReplacer(rule: string): Replacer | undefined {
    return this.replacers[rule]
  }

  /** Messages given to `extend()`, used when the translator has no line for the rule */
  getFallbackMessages(): Record<string, ValidationLine> {
    return this.fallbackMessages
  }

  getTranslator(): Translator {
    return this.translator
  }

  /** Use another translator, for example `Lang.instance()` from lang.js-next */
  setTranslator(translator: Translator): this {
    this.translator = translator

    return this
  }

  /** Adds or overrides lines of a locale: `addMessages('es', es)` */
  addMessages(locale: string, lines: ValidationLines): this {
    if (!(this.translator instanceof ArrayTranslator)) {
      throw new Error('addMessages() needs the built-in translator; add the lines to your own translator instead.')
    }

    this.translator.addLines(locale, lines)

    return this
  }

  getLocale(): string {
    return this.translator.getLocale?.() ?? 'en'
  }

  setLocale(locale: string): this {
    this.translator.setLocale?.(locale)

    return this
  }

  setFallbackLocale(locale: string | null): this {
    if (this.translator instanceof ArrayTranslator) this.translator.setFallback(locale)

    return this
  }

  getAttributeFormatter(): AttributeFormatter | null {
    return this.attributeFormatter
  }

  /** Formats every attribute without a display name: `(attribute) => attribute.replace(...)` */
  setAttributeFormatter(formatter: AttributeFormatter | null): this {
    this.attributeFormatter = formatter

    return this
  }

  /** `validated()` returns whole arrays even when only some of their keys have rules */
  includeUnvalidatedArrayKeys(): this {
    this.excludeArrayKeys = false

    return this
  }

  /** `validated()` returns only the keys of arrays that have rules (default, as in Laravel) */
  excludeUnvalidatedArrayKeys(): this {
    this.excludeArrayKeys = true

    return this
  }

  excludesUnvalidatedArrayKeys(): boolean {
    return this.excludeArrayKeys
  }
}
