import { Factory } from './Factory'
import type {
  AttributeFormatter,
  CustomAttributes,
  CustomMessages,
  Extension,
  Replacer,
  RulesDefinition,
  Translator,
  ValidationData,
  ValidationLines,
} from './types'
import type { Validation } from './Validation'

/**
 * Static facade over one shared `Factory`, like Laravel's `Validator` facade: call it from any
 * module (`Validator.make(data, rules)`) without creating instances, and `swap()` it in tests.
 */
export class Validator {
  private static _instance: Factory = new Factory()

  static swap(instance: Factory): void {
    Validator._instance = instance
  }

  static reset(): void {
    Validator._instance = new Factory()
  }

  static instance(): Factory {
    return Validator._instance
  }

  /** Creates a sync validation: `Validator.make(data, rules, messages?, attributes?)` */
  static make<T extends ValidationData>(
    data: T,
    rules: RulesDefinition,
    messages?: CustomMessages,
    attributes?: CustomAttributes,
  ): Validation<T, false> {
    return Validator._instance.make(data, rules, messages, attributes)
  }

  /** Creates an async validation: `await Validator.async(data, rules).passes()` */
  static async<T extends ValidationData>(
    data: T,
    rules: RulesDefinition,
    messages?: CustomMessages,
    attributes?: CustomAttributes,
  ): Validation<T, true> {
    return Validator._instance.async(data, rules, messages, attributes)
  }

  /** Validates and returns the validated data, or throws a `ValidationException` */
  static validate<T extends ValidationData>(
    data: T,
    rules: RulesDefinition,
    messages?: CustomMessages,
    attributes?: CustomAttributes,
  ): Partial<T> {
    return Validator._instance.validate(data, rules, messages, attributes)
  }

  static extend(rule: string, extension: Extension, message?: string): Factory {
    return Validator._instance.extend(rule, extension, message)
  }

  static extendImplicit(rule: string, extension: Extension, message?: string): Factory {
    return Validator._instance.extendImplicit(rule, extension, message)
  }

  static extendDependent(rule: string, extension: Extension, message?: string): Factory {
    return Validator._instance.extendDependent(rule, extension, message)
  }

  static replacer(rule: string, replacer: Replacer): Factory {
    return Validator._instance.replacer(rule, replacer)
  }

  static addMessages(locale: string, lines: ValidationLines): Factory {
    return Validator._instance.addMessages(locale, lines)
  }

  static getLocale(): string {
    return Validator._instance.getLocale()
  }

  static setLocale(locale: string): Factory {
    return Validator._instance.setLocale(locale)
  }

  static setFallbackLocale(locale: string | null): Factory {
    return Validator._instance.setFallbackLocale(locale)
  }

  static getTranslator(): Translator {
    return Validator._instance.getTranslator()
  }

  static setTranslator(translator: Translator): Factory {
    return Validator._instance.setTranslator(translator)
  }

  static setAttributeFormatter(formatter: AttributeFormatter | null): Factory {
    return Validator._instance.setAttributeFormatter(formatter)
  }

  static includeUnvalidatedArrayKeys(): Factory {
    return Validator._instance.includeUnvalidatedArrayKeys()
  }

  static excludeUnvalidatedArrayKeys(): Factory {
    return Validator._instance.excludeUnvalidatedArrayKeys()
  }
}

/** Laravel's `validator()` helper: `validator(data, rules).fails()` */
export function validator<T extends ValidationData>(
  data: T,
  rules: RulesDefinition,
  messages?: CustomMessages,
  attributes?: CustomAttributes,
): Validation<T, false> {
  return Validator.make(data, rules, messages, attributes)
}
