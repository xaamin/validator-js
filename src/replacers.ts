// Placeholders of each rule, from Laravel's ReplacesAttributes trait
import { dataGet } from './support/data'
import { parseDateTime } from './support/dates'
import type { Replacer } from './types'
import type { Validation } from './Validation'

function replace(message: string, values: Record<string, string>): string {
  return Object.entries(values).reduce((result, [key, value]) => result.split(`:${key}`).join(value), message)
}

function attributeList(validator: Validation, parameters: string[]): string[] {
  return parameters.map((parameter) => validator.getDisplayableAttribute(parameter))
}

function displayableValues(validator: Validation, attribute: string, values: string[]): string {
  return values.map((value) => validator.getDisplayableValue(attribute, value)).join(', ')
}

/** `:other` is the other field and `:value` its current value */
const otherAndValue: Replacer = (message, _attribute, _rule, parameters, validator) =>
  replace(message, {
    other: validator.getDisplayableAttribute(parameters[0] ?? ''),
    value: validator.getDisplayableValue(parameters[0] ?? '', dataGet(validator.getData(), parameters[0] ?? '')),
  })

/** `:other` is the other field and `:values` the listed values */
const otherAndValues: Replacer = (message, _attribute, _rule, parameters, validator) => {
  const other = parameters[0] ?? ''
  const values = displayableValues(validator, other, parameters.slice(1))

  return replace(message, {
    other: validator.getDisplayableAttribute(other),
    values,
    value: values,
  })
}

const other: Replacer = (message, _attribute, _rule, parameters, validator) =>
  replace(message, { other: attributeList(validator, parameters).join(' / ') })

const fieldValues: Replacer = (message, _attribute, _rule, parameters, validator) =>
  replace(message, { values: attributeList(validator, parameters).join(' / ') })

const values: Replacer = (message, _attribute, _rule, parameters) => replace(message, { values: parameters.join(', ') })

const displayedValues: Replacer = (message, attribute, _rule, parameters, validator) =>
  replace(message, { values: displayableValues(validator, attribute, parameters) })

const minMax: Replacer = (message, _attribute, _rule, parameters) =>
  replace(message, { min: parameters[0] ?? '', max: parameters[1] ?? '' })

/** `:date` is a date given as is, or the display name of another field */
const date: Replacer = (message, attribute, _rule, parameters, validator) => {
  const parameter = parameters[0] ?? ''

  return replace(message, {
    date:
      parseDateTime(parameter) === null
        ? validator.getDisplayableAttribute(parameter)
        : validator.getDisplayableValue(attribute, parameter),
  })
}

/** `:value` is the size of the other field, or the number given */
const comparedSize: Replacer = (message, attribute, _rule, parameters, validator) => {
  const parameter = parameters[0] ?? ''
  const compared = dataGet(validator.getData(), parameter)

  if (compared === null || compared === undefined) {
    return replace(message, { value: validator.getDisplayableValue(attribute, parameter) })
  }

  return replace(message, { value: String(validator.getSize(attribute, compared)) })
}

export const replacers: Record<string, Replacer> = {
  accepted_if: otherAndValue,
  declined_if: otherAndValue,
  required_if: otherAndValue,
  missing_if: otherAndValue,
  present_if: otherAndValue,
  prohibited_if: otherAndValue,
  exclude_if: otherAndValue,
  required_unless: otherAndValues,
  prohibited_unless: otherAndValues,
  missing_unless: otherAndValues,
  present_unless: otherAndValues,
  exclude_unless: otherAndValues,
  required_if_accepted: other,
  required_if_declined: other,
  prohibited_if_accepted: other,
  prohibited_if_declined: other,
  prohibits: other,
  same: other,
  different: other,
  required_with: fieldValues,
  required_with_all: fieldValues,
  required_without: fieldValues,
  required_without_all: fieldValues,
  missing_with: fieldValues,
  missing_with_all: fieldValues,
  present_with: fieldValues,
  present_with_all: fieldValues,
  in: displayedValues,
  not_in: displayedValues,
  starts_with: values,
  ends_with: values,
  doesnt_start_with: values,
  doesnt_end_with: values,
  doesnt_contain: values,
  contains: values,
  mimes: values,
  mimetypes: values,
  extensions: values,
  required_array_keys: values,
  in_array_keys: values,
  array: values,
  between: minMax,
  digits_between: minMax,
  min: (message, _attribute, _rule, parameters) => replace(message, { min: parameters[0] ?? '' }),
  min_digits: (message, _attribute, _rule, parameters) => replace(message, { min: parameters[0] ?? '' }),
  max: (message, _attribute, _rule, parameters) => replace(message, { max: parameters[0] ?? '' }),
  max_digits: (message, _attribute, _rule, parameters) => replace(message, { max: parameters[0] ?? '' }),
  size: (message, _attribute, _rule, parameters) => replace(message, { size: parameters[0] ?? '' }),
  digits: (message, _attribute, _rule, parameters) => replace(message, { digits: parameters[0] ?? '' }),
  multiple_of: (message, _attribute, _rule, parameters) => replace(message, { value: parameters[0] ?? '' }),
  decimal: (message, _attribute, _rule, parameters) =>
    replace(message, {
      decimal: parameters[1] === undefined ? (parameters[0] ?? '') : `${parameters[0]}-${parameters[1]}`,
    }),
  date_format: (message, _attribute, _rule, parameters) => replace(message, { format: parameters[0] ?? '' }),
  in_array: (message, _attribute, _rule, parameters, validator) =>
    replace(message, { other: validator.getDisplayableAttribute((parameters[0] ?? '').replace(/\.\*$/, '')) }),
  before: date,
  before_or_equal: date,
  after: date,
  after_or_equal: date,
  date_equals: date,
  gt: comparedSize,
  gte: comparedSize,
  lt: comparedSize,
  lte: comparedSize,
}
