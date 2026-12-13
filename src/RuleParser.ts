import { ConditionalRules, NestedRules, RuleString } from './Rule'
import { DEPENDENT_RULES } from './rules'
import { dataGet, isCollection, isPlainObject, keysOf } from './support/data'
import { snake, strGetCsv } from './support/php'
import type {
  AttributeRules,
  ClosureRule,
  PassesRule,
  RulesDefinition,
  ValidationData,
  ValidationRule,
} from './types'

export type RuleObject = (ValidationRule | PassesRule) & { ruleName?: string }

export interface ParsedRule {
  /** Snake case name: `required`, `required_if`... (`closure` or the object's name for objects) */
  name: string
  parameters: string[]
  regex?: RegExp
  object?: RuleObject
}

export interface ExplodedRules {
  rules: Record<string, ParsedRule[]>
  /** Wildcard attributes and the attributes they expanded to: `items.*.id` → `items.0.id`, ... */
  implicitAttributes: Record<string, string[]>
}

const ALIASES: Record<string, string> = { int: 'integer', bool: 'boolean' }

export function normalizeRuleName(name: string): string {
  const normalized = snake(name.trim())

  return ALIASES[normalized] ?? normalized
}

function isRuleObject(value: unknown): value is RuleObject {
  return (
    typeof value === 'object' &&
    value !== null &&
    (typeof (value as ValidationRule).validate === 'function' || typeof (value as PassesRule).passes === 'function')
  )
}

function objectName(rule: RuleObject): string {
  if (rule.ruleName) return rule.ruleName

  const name = Object.getPrototypeOf(rule)?.constructor?.name

  return name && name !== 'Object' ? snake(name) : 'object'
}

/** `regex:` rules may contain `|`, so they are read up to their closing delimiter */
export function splitRuleString(rules: string): string[] {
  const result: string[] = []
  let rest = rules

  while (rest !== '') {
    const regex = /^(not_regex|regex):(.)/.exec(rest)
    let end = -1

    if (regex) {
      const delimiter = regex[2] as string
      const closing = ({ '(': ')', '{': '}', '[': ']', '<': '>' } as Record<string, string>)[delimiter] ?? delimiter

      for (let index = regex[0].length; index < rest.length; index++) {
        if (rest[index] === '\\') {
          index++
        } else if (rest[index] === closing) {
          const after = /^[a-zA-Z]*(\||$)/.exec(rest.slice(index + 1))

          if (after) {
            end = index + 1 + after[0].length - after[1]!.length
            break
          }
        }
      }
    }

    if (end === -1) end = rest.includes('|') ? rest.indexOf('|') : rest.length

    result.push(rest.slice(0, end))
    rest = rest.slice(end + 1)
  }

  return result.filter((rule) => rule.trim() !== '')
}

/** `min:3` → `{ name: 'min', parameters: ['3'] }`; parameters are CSV, so quotes keep commas */
export function parseStringRule(rule: string): ParsedRule {
  const colon = rule.indexOf(':')

  if (colon === -1) return { name: normalizeRuleName(rule), parameters: [] }

  const name = normalizeRuleName(rule.slice(0, colon))
  const parameter = rule.slice(colon + 1)

  return { name, parameters: ['regex', 'not_regex'].includes(name) ? [parameter] : strGetCsv(parameter) }
}

function toParameter(value: unknown): string {
  if (value === null || value === undefined) return 'null'

  return String(value)
}

function fromParameters(name: string, values: unknown[]): ParsedRule {
  const normalized = normalizeRuleName(name)
  const regex = values.find((value): value is RegExp => value instanceof RegExp)

  if (regex) return { name: normalized, parameters: [String(regex)], regex }

  return { name: normalized, parameters: values.flat().map(toParameter) }
}

/** Every concrete attribute a wildcard attribute matches in the data, with the `*` keys */
export function expandWildcard(attribute: string, data: unknown): Array<{ attribute: string; keys: string[] }> {
  const segments = attribute.split('.')
  const results: Array<{ attribute: string; keys: string[] }> = []

  const walk = (index: number, value: unknown, path: string[], keys: string[]): void => {
    if (index === segments.length) {
      results.push({ attribute: path.join('.'), keys })

      return
    }

    const segment = segments[index] as string

    if (segment === '*') {
      if (!isCollection(value)) return

      for (const key of keysOf(value)) {
        walk(index + 1, (value as Record<string, unknown>)[key], [...path, key], [...keys, key])
      }

      return
    }

    const next = isCollection(value) ? (value as Record<string, unknown>)[segment] : undefined

    walk(index + 1, next, [...path, segment], keys)
  }

  walk(0, data, [], [])

  return results
}

function replaceAsterisks(parameters: string[], keys: string[]): string[] {
  return parameters.map((parameter) => {
    let index = 0

    return parameter.replace(/\*/g, (match) => keys[index++] ?? match)
  })
}

/** Parses rules like Laravel's ValidationRuleParser: explodes strings and expands wildcards */
export class RuleParser {
  constructor(
    protected data: ValidationData,
    protected isDependent: (rule: string) => boolean = () => false,
  ) {}

  explode(definition: RulesDefinition): ExplodedRules {
    const result: ExplodedRules = { rules: {}, implicitAttributes: {} }

    for (const [attribute, rules] of Object.entries(this.flatten(definition))) {
      if (!attribute.includes('*')) {
        this.add(result, attribute, rules, [])
        continue
      }

      const expanded = expandWildcard(attribute, this.data)

      result.implicitAttributes[attribute] = [
        ...(result.implicitAttributes[attribute] ?? []),
        ...expanded.map((item) => item.attribute),
      ]

      for (const item of expanded) this.add(result, item.attribute, rules, item.keys)
    }

    return result
  }

  /** Nested rule objects become dot paths: `{ user: { name: 'required' } }` → `user.name` */
  protected flatten(definition: RulesDefinition, prefix = ''): Record<string, AttributeRules | NestedRules> {
    const flat: Record<string, AttributeRules | NestedRules> = {}

    for (const [key, rules] of Object.entries(definition)) {
      if (isPlainObject(rules) && !isRuleObject(rules)) {
        Object.assign(flat, this.flatten(rules as RulesDefinition, `${prefix}${key}.`))
      } else {
        flat[prefix + key] = rules as AttributeRules
      }
    }

    return flat
  }

  protected add(result: ExplodedRules, attribute: string, rules: AttributeRules | NestedRules, keys: string[]): void {
    const resolved = rules instanceof NestedRules ? rules.compile(dataGet(this.data, attribute), attribute, this.data) : rules
    const parsed = this.explodeRules(resolved).map((rule) =>
      keys.length && (DEPENDENT_RULES.includes(rule.name) || this.isDependent(rule.name))
        ? { ...rule, parameters: replaceAsterisks(rule.parameters, keys) }
        : rule,
    )

    result.rules[attribute] = [...(result.rules[attribute] ?? []), ...parsed]
  }

  explodeRules(rules: AttributeRules | ConditionalRules | unknown): ParsedRule[] {
    if (typeof rules === 'string') return splitRuleString(rules).map(parseStringRule)

    if (Array.isArray(rules)) return rules.flatMap((rule) => this.prepareRule(rule))

    return this.prepareRule(rules)
  }

  protected prepareRule(rule: unknown): ParsedRule[] {
    if (rule === null || rule === undefined || rule === '') return []

    if (rule instanceof ConditionalRules) return this.explodeRules(rule.resolve(this.data))

    if (rule instanceof RuleString) return splitRuleString(rule.toString()).map(parseStringRule)

    if (typeof rule === 'string') return [parseStringRule(rule)]

    if (typeof rule === 'function') {
      return [{ name: 'closure', parameters: [], object: { validate: rule as ClosureRule, ruleName: 'closure' } }]
    }

    if (isRuleObject(rule)) return [{ name: objectName(rule), parameters: [], object: rule }]

    // `['max', 255]`
    if (Array.isArray(rule)) return [fromParameters(String(rule[0]), rule.slice(1))]

    // `{ in: ['a', 'b'] }`, `{ min: 3 }`, `{ regex: /^\d+$/ }`
    if (isPlainObject(rule)) {
      return Object.entries(rule).map(([name, value]) => {
        if (Array.isArray(value) || value instanceof RegExp) return fromParameters(name, [value])

        return parseStringRule(`${name}:${toParameter(value)}`)
      })
    }

    throw new TypeError(`Invalid validation rule: ${String(rule)}`)
  }
}
