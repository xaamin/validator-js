import { MessageBag } from './MessageBag'
import type { Validation } from './Validation'

/** Thrown by `validate()` and `validated()` when the data is invalid */
export class ValidationException extends Error {
  /** HTTP status Laravel uses for validation errors */
  status = 422

  readonly validator: Validation | null

  protected bag: MessageBag

  constructor(validator: Validation | MessageBag) {
    const bag = validator instanceof MessageBag ? validator : validator.errors()

    super(ValidationException.summarize(bag))

    this.name = 'ValidationException'
    this.bag = bag
    this.validator = validator instanceof MessageBag ? null : validator
  }

  /** Builds an exception from messages: `ValidationException.withMessages({ email: 'Taken.' })` */
  static withMessages(messages: Record<string, string | string[]>): ValidationException {
    return new ValidationException(new MessageBag(messages))
  }

  /** `The name field is required. (and 2 more errors)` */
  static summarize(bag: MessageBag): string {
    const messages = bag.all()

    if (messages.length === 0) return 'The given data was invalid.'

    const additional = messages.length - 1
    const first = messages[0] as string

    if (additional === 0) return first

    return `${first} (and ${additional} more error${additional === 1 ? '' : 's'})`
  }

  /** The messages grouped by attribute */
  errors(): Record<string, string[]> {
    return this.bag.messages()
  }
}
