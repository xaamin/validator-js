import en from './lang/en'
import { isPlainObject } from './support/data'
import type { Translator, ValidationLines } from './types'

function merge(target: Record<string, unknown>, source: Record<string, unknown>): Record<string, unknown> {
  for (const [key, value] of Object.entries(source)) {
    target[key] =
      isPlainObject(value) && isPlainObject(target[key])
        ? merge({ ...(target[key] as Record<string, unknown>) }, value)
        : value
  }

  return target
}

/**
 * The built-in translator: `validation.*` lines per locale, with a fallback locale. English is
 * loaded by default; add other locales with `addLines('es', es)`.
 */
export class ArrayTranslator implements Translator {
  protected lines: Record<string, ValidationLines> = { en }

  constructor(
    protected locale = 'en',
    protected fallback: string | null = 'en',
  ) {}

  /** Merges lines into a locale, so you can override only a few of them */
  addLines(locale: string, lines: ValidationLines): this {
    this.lines[locale] = merge({ ...(this.lines[locale] ?? {}) }, lines as Record<string, unknown>) as ValidationLines

    return this
  }

  getLines(locale: string): ValidationLines | undefined {
    return this.lines[locale]
  }

  hasLocale(locale: string): boolean {
    return locale in this.lines
  }

  getLocale(): string {
    return this.locale
  }

  setLocale(locale: string): this {
    this.locale = locale

    return this
  }

  getFallback(): string | null {
    return this.fallback
  }

  setFallback(locale: string | null): this {
    this.fallback = locale

    return this
  }

  /** The line of `validation.<path>`, or the key itself when it does not exist */
  get(key: string, _replace?: Record<string, unknown>, locale?: string): unknown {
    const locales = [locale ?? this.locale]

    if (this.fallback && !locales.includes(this.fallback)) locales.push(this.fallback)

    for (const current of locales) {
      const found = this.find(this.lines[current], key)

      if (found !== undefined) return found
    }

    return key
  }

  protected find(lines: ValidationLines | undefined, key: string): unknown {
    if (!lines || !key.startsWith('validation.')) return undefined

    const path = key.slice('validation.'.length)
    // Keys may contain dots (custom.items.*.name.required), so try the longest match first
    let current: unknown = lines
    let rest = path

    while (rest !== '') {
      if (!isPlainObject(current)) return undefined

      const keys = Object.keys(current)
        .filter((candidate) => rest === candidate || rest.startsWith(`${candidate}.`))
        .sort((a, b) => b.length - a.length)

      const next = keys[0]

      if (next === undefined) return undefined

      current = current[next]
      rest = rest.slice(next.length + 1)
    }

    return current
  }
}
