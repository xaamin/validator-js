// Helpers to read data with dot notation. Objects and arrays both act like PHP arrays.

export type Collection = Record<string, unknown> | unknown[]

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false

  const proto = Object.getPrototypeOf(value)

  return proto === Object.prototype || proto === null
}

/** An array or a plain object: what PHP calls an array */
export function isCollection(value: unknown): value is Collection {
  return Array.isArray(value) || isPlainObject(value)
}

export function keysOf(value: Collection): string[] {
  return Array.isArray(value) ? value.map((_, index) => String(index)) : Object.keys(value)
}

export function valuesOf(value: Collection): unknown[] {
  return Array.isArray(value) ? value : Object.values(value)
}

export function hasKey(target: unknown, key: string): boolean {
  if (Array.isArray(target)) {
    return /^\d+$/.test(key) && Number(key) < target.length && target[Number(key)] !== undefined
  }

  return isPlainObject(target) && Object.prototype.hasOwnProperty.call(target, key) && target[key] !== undefined
}

/** Only call after `hasKey()` */
function child(target: unknown, key: string): unknown {
  return (target as Record<string, unknown>)[key]
}

/** Value at a dot path. A key that contains dots is found as is first: `{ 'a.b': 1 }`. */
export function dataGet(data: unknown, path: string): unknown {
  if (hasKey(data, path)) return child(data, path)

  let current = data

  for (const segment of path.split('.')) {
    if (!hasKey(current, segment)) return undefined

    current = child(current, segment)
  }

  return current
}

/** Whether a dot path exists. `undefined` values count as missing. */
export function dataHas(data: unknown, path: string): boolean {
  if (hasKey(data, path)) return true

  let current = data

  for (const segment of path.split('.')) {
    if (!hasKey(current, segment)) return false

    current = child(current, segment)
  }

  return true
}

/** Sets a value at a dot path, creating arrays for numeric segments and objects otherwise */
export function dataSet(target: Record<string, unknown>, path: string, value: unknown): void {
  const segments = path.split('.')
  let current: Record<string, unknown> = target

  segments.forEach((segment, index) => {
    if (index === segments.length - 1) {
      current[segment] = value

      return
    }

    if (!isCollection(current[segment])) {
      current[segment] = /^\d+$/.test(segments[index + 1] as string) ? [] : {}
    }

    current = current[segment] as Record<string, unknown>
  })
}

/** Every leaf of the data with its dot path. Empty arrays and objects are leaves. */
export function dot(data: unknown, prefix = ''): Record<string, unknown> {
  const result: Record<string, unknown> = {}

  if (!isCollection(data)) return result

  for (const key of keysOf(data)) {
    const value = (data as Record<string, unknown>)[key]
    const path = prefix + key

    if (isCollection(value) && keysOf(value).length > 0) {
      Object.assign(result, dot(value, `${path}.`))
    } else {
      result[path] = value
    }
  }

  return result
}
