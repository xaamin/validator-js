import { strIs } from './support/php'

/** The error messages per attribute, like Laravel's `Illuminate\Support\MessageBag` */
export class MessageBag {
  protected messageMap: Record<string, string[]> = {}

  protected format = ':message'

  constructor(messages: Record<string, string | string[]> = {}) {
    for (const [key, value] of Object.entries(messages)) {
      for (const message of Array.isArray(value) ? value : [value]) {
        this.add(key, message)
      }
    }
  }

  /** Adds a message to a key; the same message is only stored once per key */
  add(key: string, message: string): this {
    const list = (this.messageMap[key] ??= [])

    if (!list.includes(message)) list.push(message)

    return this
  }

  addIf(condition: boolean, key: string, message: string): this {
    return condition ? this.add(key, message) : this
  }

  merge(messages: MessageBag | Record<string, string | string[]>): this {
    const source = messages instanceof MessageBag ? messages.messages() : messages

    for (const [key, value] of Object.entries(source)) {
      for (const message of Array.isArray(value) ? value : [value]) this.add(key, message)
    }

    return this
  }

  /** Whether there are messages for all the keys (or any message when no key is given) */
  has(key?: string | string[]): boolean {
    if (key === undefined) return this.any()

    const keys = Array.isArray(key) ? key : [key]

    return keys.length > 0 && keys.every((one) => this.first(one) !== '')
  }

  hasAny(keys: string | string[]): boolean {
    return (Array.isArray(keys) ? keys : [keys]).some((key) => this.has(key))
  }

  missing(key: string | string[]): boolean {
    return !this.hasAny(key)
  }

  /** First message for a key (wildcards allowed: `items.*`), or the first message of all */
  first(key?: string, format?: string): string {
    const messages = key === undefined ? this.all(format) : this.get(key, format)

    return messages[0] ?? ''
  }

  /** Messages of a key. With a wildcard (`items.*.name`), the messages of every matching key. */
  get(key: string, format?: string): string[] {
    if (this.messageMap[key]) return this.transform(this.messageMap[key], format, key)

    if (!key.includes('*')) return []

    return Object.keys(this.messageMap)
      .filter((candidate) => strIs(key, candidate))
      .flatMap((candidate) => this.transform(this.messageMap[candidate] as string[], format, candidate))
  }

  /** Every message in a flat list */
  all(format?: string): string[] {
    return Object.entries(this.messageMap).flatMap(([key, messages]) => this.transform(messages, format, key))
  }

  unique(format?: string): string[] {
    return [...new Set(this.all(format))]
  }

  forget(key: string): this {
    delete this.messageMap[key]

    return this
  }

  keys(): string[] {
    return Object.keys(this.messageMap)
  }

  /** The messages grouped by key */
  messages(): Record<string, string[]> {
    return Object.fromEntries(Object.entries(this.messageMap).map(([key, list]) => [key, [...list]]))
  }

  getMessages(): Record<string, string[]> {
    return this.messages()
  }

  toArray(): Record<string, string[]> {
    return this.messages()
  }

  toJSON(): Record<string, string[]> {
    return this.messages()
  }

  count(): number {
    return this.all().length
  }

  any(): boolean {
    return this.count() > 0
  }

  isEmpty(): boolean {
    return !this.any()
  }

  isNotEmpty(): boolean {
    return this.any()
  }

  getFormat(): string {
    return this.format
  }

  /** Default format of the messages returned, with `:message` and `:key` placeholders */
  setFormat(format = ':message'): this {
    this.format = format

    return this
  }

  protected transform(messages: string[], format: string | undefined, key: string): string[] {
    const template = format ?? this.format

    if (template === ':message') return [...messages]

    return messages.map((message) => template.replace(':message', message).replace(':key', key))
  }
}
