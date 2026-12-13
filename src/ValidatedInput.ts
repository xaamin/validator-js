import { dataGet, dataHas, dataSet } from './support/data'

/** The validated data returned by `safe()`, like Laravel's `ValidatedInput` */
export class ValidatedInput<T extends Record<string, unknown> = Record<string, unknown>> {
  constructor(protected input: T) {}

  /** Only the given keys (dot notation allowed) */
  only(...keys: Array<string | string[]>): Partial<T> {
    const result: Record<string, unknown> = {}

    for (const key of keys.flat()) {
      if (dataHas(this.input, key)) dataSet(result, key, dataGet(this.input, key))
    }

    return result as Partial<T>
  }

  /** Everything but the given top level keys */
  except(...keys: Array<string | string[]>): Partial<T> {
    const excluded = new Set(keys.flat())

    return Object.fromEntries(Object.entries(this.input).filter(([key]) => !excluded.has(key))) as Partial<T>
  }

  has(...keys: Array<string | string[]>): boolean {
    return keys.flat().every((key) => dataHas(this.input, key))
  }

  missing(...keys: Array<string | string[]>): boolean {
    return !this.has(...keys)
  }

  get<V = unknown>(key: string, fallback?: V): V {
    return (dataHas(this.input, key) ? dataGet(this.input, key) : fallback) as V
  }

  /** A new instance with more data */
  merge<M extends Record<string, unknown>>(items: M): ValidatedInput<T & M> {
    return new ValidatedInput({ ...this.input, ...items })
  }

  all(): T {
    return this.input
  }

  toArray(): T {
    return this.input
  }

  toJSON(): T {
    return this.input
  }
}
