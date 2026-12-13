import type { AttributeRules, DataAwareRule, FailCallback, RuleItem, ValidationData, ValidationRule } from './types'
import type { Validation } from './Validation'

/** Whether a password is safe to use: return false when it appeared in data leaks too often */
export type UncompromisedVerifier = (password: string, threshold: number) => boolean | Promise<boolean>

/**
 * Checks the password against Have I Been Pwned with k-anonymity: only the first 5 characters of
 * its SHA-1 hash leave the device. Network errors pass, as in Laravel.
 */
export const haveIBeenPwned: UncompromisedVerifier = async (password, threshold) => {
  try {
    const buffer = await globalThis.crypto.subtle.digest('SHA-1', new TextEncoder().encode(password))
    const hash = Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
    const response = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
      headers: { 'Add-Padding': 'true' },
    })

    if (!response.ok) return true

    const body = await response.text()

    for (const line of body.split('\n')) {
      const [suffix, count] = line.trim().split(':')

      if (hash.slice(5) === suffix) return Number(count) <= threshold
    }

    return true
  } catch {
    return true
  }
}

const password = (value: unknown): string => String(value)

/** Laravel's password rule: `Password.min(8).letters().mixedCase().numbers().symbols()` */
export class Password implements ValidationRule, DataAwareRule {
  readonly ruleName = 'password'

  protected static defaultCallback: (() => Password) | Password | null = null

  protected static verifier: UncompromisedVerifier = haveIBeenPwned

  protected maxLength: number | null = null

  protected requireLetters = false

  protected requireMixedCase = false

  protected requireNumbers = false

  protected requireSymbols = false

  protected compromisedThreshold: number | null = null

  protected customRules: RuleItem[] = []

  protected data: ValidationData = {}

  constructor(protected minLength = 8) {}

  static min(size: number): Password {
    return new Password(size)
  }

  /** Sets the rule returned by `Password.default()` */
  static defaults(callback: (() => Password) | Password | null): void {
    Password.defaultCallback = callback
  }

  static default(): Password {
    const fallback = Password.defaultCallback

    if (typeof fallback === 'function') return fallback()

    return fallback ?? new Password(8)
  }

  /** `['required', 'string', Password.default()]` */
  static required(): AttributeRules {
    return ['required', 'string', Password.default()]
  }

  /** `['sometimes', 'required', 'string', Password.default()]` */
  static sometimes(): AttributeRules {
    return ['sometimes', 'required', 'string', Password.default()]
  }

  /** Replaces how `uncompromised()` checks passwords (Have I Been Pwned by default) */
  static setUncompromisedVerifier(verifier: UncompromisedVerifier | null): void {
    Password.verifier = verifier ?? haveIBeenPwned
  }

  setData(data: ValidationData): this {
    this.data = data

    return this
  }

  max(size: number): this {
    this.maxLength = size

    return this
  }

  letters(): this {
    this.requireLetters = true

    return this
  }

  mixedCase(): this {
    this.requireMixedCase = true

    return this
  }

  numbers(): this {
    this.requireNumbers = true

    return this
  }

  symbols(): this {
    this.requireSymbols = true

    return this
  }

  /** Fails when the password appeared in more than `threshold` data leaks (async with the default verifier) */
  uncompromised(threshold = 0): this {
    this.compromisedThreshold = threshold

    return this
  }

  /** More rules to check first */
  rules(rules: RuleItem | RuleItem[]): this {
    this.customRules = [...this.customRules, ...(Array.isArray(rules) ? rules : [rules])]

    return this
  }

  validate(attribute: string, value: unknown, fail: FailCallback, validator: Validation): void | Promise<void> {
    const lengthRules: RuleItem[] = [...this.customRules, 'string', `min:${this.minLength}`]

    if (this.maxLength !== null) lengthRules.push(`max:${this.maxLength}`)

    const lengths = validator.subValidation({ [attribute]: lengthRules }).setData(this.data)

    const passes = lengths.passes()

    if (passes instanceof Promise) {
      return passes.then((passed) => this.check(passed, lengths, password(value), fail))
    }

    return this.check(passes, lengths, password(value), fail)
  }

  protected check(lengthsPass: boolean, lengths: Validation<ValidationData, boolean>, value: string, fail: FailCallback): void | Promise<void> {
    if (!lengthsPass) {
      for (const message of lengths.errors().all()) fail(message)

      return
    }

    let failed = false
    const check = (passes: boolean, key: string): void => {
      if (!passes) {
        failed = true
        fail(`validation.password.${key}`)
      }
    }

    if (this.requireMixedCase) check(/(\p{Ll}+.*\p{Lu})|(\p{Lu}+.*\p{Ll})/u.test(value), 'mixed')
    if (this.requireLetters) check(/\p{L}/u.test(value), 'letters')
    if (this.requireSymbols) check(/\p{Z}|\p{S}|\p{P}/u.test(value), 'symbols')
    if (this.requireNumbers) check(/\p{N}/u.test(value), 'numbers')

    if (failed || this.compromisedThreshold === null) return

    const safe = Password.verifier(value, this.compromisedThreshold)
    const result = (isSafe: boolean): void => {
      if (!isSafe) fail('validation.password.uncompromised')
    }

    return safe instanceof Promise ? safe.then(result) : result(safe)
  }
}
