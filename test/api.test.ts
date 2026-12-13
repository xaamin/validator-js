import {
  ArrayTranslator,
  Factory,
  haveIBeenPwned,
  MessageBag,
  Password,
  Rule,
  ValidatedInput,
  Validation,
  ValidationException,
  validator,
  Validator,
  type DataAwareRule,
  type PassesRule,
  type ValidationRule,
  type ValidatorAwareRule,
} from '../src'

beforeEach(() => {
  Validator.reset()
})

afterEach(() => {
  vi.unstubAllGlobals()
  Password.defaults(null)
  Password.setUncompromisedVerifier(null)
})

describe('Validator facade', () => {
  test('make, validate and the helper', () => {
    expect(Validator.make({ a: 1 }, { a: 'required' }).passes()).toBe(true)
    expect(validator({}, { a: 'required' }).fails()).toBe(true)
    expect(Validator.validate({ a: 1, b: 2 }, { a: 'required' })).toEqual({ a: 1 })
    expect(() => Validator.validate({}, { a: 'required' })).toThrow(ValidationException)
  })

  test('async validations', async () => {
    Validator.extend('later', async (_attribute, value) => value === 'ok')

    await expect(Validator.async({ a: 'ok' }, { a: 'later' }).validate()).resolves.toEqual({ a: 'ok' })
    await expect(Validator.async({ a: 'no' }, { a: 'later' }).validate()).rejects.toBeInstanceOf(ValidationException)
    expect(() => Validator.validate({ a: 'ok' }, { a: 'later' })).toThrow(/Validator\.async/)
  })

  test('extend, extendImplicit and extendDependent', () => {
    Validator.extend('upper', (_attribute, value) => String(value).toUpperCase() === value, ':attribute upper')

    expect(Validator.make({ a: 'x' }, { a: 'upper' }).errors().first('a')).toBe('a upper')
    // not implicit: skipped when missing
    expect(Validator.make({}, { a: 'upper' }).passes()).toBe(true)

    Validator.extendImplicit('upper', (_attribute, value) => value !== undefined, 'needed')

    expect(Validator.make({}, { a: 'upper' }).errors().first('a')).toBe('needed')

    // extending again removes implicit flag
    Validator.extend('upper', () => false)
    expect(Validator.make({}, { a: 'upper' }).passes()).toBe(true)

    Validator.extendDependent('same_as', (_attribute, value, parameters, v) => value === v.getValue(parameters[0] as string))

    const v = Validator.make(
      { items: [{ a: 1, b: 1 }, { a: 1, b: 2 }] },
      { 'items.*.a': 'same_as:items.*.b' },
    )

    expect(v.errors().keys()).toEqual(['items.1.a'])
    expect(Validator.instance().isDependentExtension('same_as')).toBe(true)
  })

  test('swap, reset and instance', () => {
    const factory = new Factory()

    Validator.swap(factory)
    expect(Validator.instance()).toBe(factory)
    Validator.reset()
    expect(Validator.instance()).not.toBe(factory)
  })

  test('include and exclude unvalidated array keys', () => {
    const data = { users: [{ name: 'a', extra: 1 }] }
    const rules = { users: 'array', 'users.*.name': 'required' }

    expect(Validator.validate(data, rules)).toEqual({ users: [{ name: 'a' }] })

    Validator.includeUnvalidatedArrayKeys()
    expect(Validator.validate(data, rules)).toEqual({ users: [{ name: 'a', extra: 1 }] })

    Validator.excludeUnvalidatedArrayKeys()
    expect(Validator.validate(data, rules)).toEqual({ users: [{ name: 'a' }] })
  })

  test('translator accessors', () => {
    const translator = new ArrayTranslator()

    Validator.setTranslator(translator)
    expect(Validator.getTranslator()).toBe(translator)
  })
})

describe('Validation', () => {
  test('sync validations return plain values', () => {
    const v = Validator.make({ a: '' }, { a: 'required' })

    expect(v.isAsync()).toBe(false)
    expect(v.passes()).toBe(false)
    expect(v.fails()).toBe(true)
    expect(() => v.validate()).toThrow(ValidationException)
    expect(Validator.make({ a: 1 }, { a: 'required' }).validate()).toEqual({ a: 1 })
  })

  test('sync validations throw on async rules without leaving unhandled rejections', async () => {
    Validator.extend('later_reject', async () => {
      throw new Error('ignored')
    })

    expect(() => Validator.make({ a: 1 }, { a: 'later_reject' }).passes()).toThrow(
      'An async rule was found in a sync validation. Create it with Validator.async(data, rules) instead.',
    )
    await new Promise((resolve) => setTimeout(resolve, 5))
  })

  test('async validations always return promises', async () => {
    Validator.extend('later', async (_attribute, value) => value === 'ok')

    const v = Validator.async({ a: 'no' }, { a: 'required|later' })
    const passes = v.passes()

    expect(v.isAsync()).toBe(true)
    expect(passes).toBeInstanceOf(Promise)
    expect(() => v.errors()).toThrow(/has not finished/)
    await expect(passes).resolves.toBe(false)
    expect(v.errors().first('a')).toBe('validation.later')
    await expect(v.fails()).resolves.toBe(true)
    await expect(v.validate()).rejects.toBeInstanceOf(ValidationException)
    await expect(Validator.async({ a: 1 }, { a: 'required' }).passes()).resolves.toBe(true)
  })

  test('types follow the mode', () => {
    expectTypeOf(Validator.make({ a: 1 }, {}).passes()).toEqualTypeOf<boolean>()
    expectTypeOf(Validator.make({ a: 1 }, {}).validate()).toEqualTypeOf<Partial<{ a: number }>>()
    expectTypeOf(Validator.async({ a: 1 }, {}).passes()).toEqualTypeOf<Promise<boolean>>()
    expectTypeOf(Validator.async({ a: 1 }, {}).fails()).toEqualTypeOf<Promise<boolean>>()
    expectTypeOf(Validator.async({ a: 1 }, {}).validate()).toEqualTypeOf<Promise<Partial<{ a: number }>>>()
  })

  test('reading results before running an async validation throws', () => {
    expect(() => Validator.async({ a: 1 }, { a: 'required' }).errors()).toThrow(/await passes\(\)/)
  })

  test('async attributes run concurrently and keep the order of the messages', async () => {
    const order: string[] = []

    Validator.extend('slow', async (attribute, _value, parameters) => {
      await new Promise((resolve) => setTimeout(resolve, Number(parameters[0])))
      order.push(attribute)

      return false
    }, ':attribute failed')

    const v = Validator.async({ a: 1, b: 1, c: '' }, { a: 'slow:30', b: 'slow:1', c: 'required' })
    const started = Date.now()

    expect(await v.passes()).toBe(false)
    expect(Date.now() - started).toBeLessThan(60)
    expect(order).toEqual(['b', 'a'])
    expect(v.errors().keys()).toEqual(['a', 'b', 'c'])
  })

  test('rules of one attribute stay in order, so bail and implicit rules still stop', async () => {
    const calls: string[] = []

    Validator.extend('track', async (_attribute, value, parameters) => {
      calls.push(parameters[0] as string)

      return value === 'ok'
    })

    await Validator.async({ a: 'no' }, { a: 'bail|track:1|track:2' }).passes()
    expect(calls).toEqual(['1'])

    Validator.extendImplicit('must', async (_attribute, value) => value !== undefined)
    calls.length = 0
    await Validator.async({}, { a: 'must|track:3' }).passes()
    expect(calls).toEqual([])
  })

  test('sync after callbacks run once async rules finish', async () => {
    Validator.extend('later', async () => true)

    const v = Validator.async({ a: 1 }, { a: 'later' }).after((validation) => {
      validation.errors().add('a', 'After')
    })

    expect(await v.passes()).toBe(false)
    expect(v.errors().get('a')).toEqual(['After'])

    const w = Validator.async({ a: 1 }, { a: 'later' }).after(async (validation) => {
      await Promise.resolve()
      validation.errors().add('a', 'Async after')
    })

    expect(await w.passes()).toBe(false)
    expect(w.errors().get('a')).toEqual(['Async after'])
  })

  test('Password with async custom rules', async () => {
    Validator.extend('later_ok', async (_attribute, value) => value !== 'blocked1')

    const rule = Password.min(8).rules('later_ok')

    expect(await Validator.async({ p: 'allowed12' }, { p: rule }).passes()).toBe(true)

    const blocked = Validator.async({ p: 'blocked1' }, { p: rule }, { 'p.later_ok': 'Blocked' })

    expect(await blocked.passes()).toBe(false)
    expect(blocked.errors().first('p')).toBe('Blocked')
  })

  test('stopOnFirstFailure waits for async attributes', async () => {
    Validator.extend('later_fail', async () => false)

    const v = Validator.async({ a: 1, b: '' }, { a: 'later_fail', b: 'required' }).stopOnFirstFailure()

    expect(await v.passes()).toBe(false)
    expect(v.errors().keys()).toEqual(['a'])
  })

  test('validated with nested and wildcard keys', () => {
    const v = Validator.make(
      { user: { name: 'n', age: 3 }, items: [{ id: 1, x: 2 }], other: 1 },
      { 'user.name': 'required', 'items.*.id': 'integer', missing: 'sometimes|string' },
    )

    expect(v.validated()).toEqual({ user: { name: 'n' }, items: [{ id: 1 }] })
  })

  test('validated skips excluded attributes and throws when invalid', () => {
    const v = Validator.make({ a: 1, b: 2 }, { a: 'exclude|integer', b: 'integer' })

    expect(v.validated()).toEqual({ b: 2 })
    expect(() => Validator.make({}, { a: 'required' }).validated()).toThrow(ValidationException)
  })

  test('validated keeps null arrays', () => {
    const v = Validator.make({ a: null }, { a: 'nullable|array', 'a.*': 'integer' })

    expect(v.validated()).toEqual({ a: null })
  })

  test('safe, valid and invalid', () => {
    const v = Validator.make({ a: 1, b: 2 }, { a: 'required', b: 'required' })

    expect(v.safe()).toBeInstanceOf(ValidatedInput)
    expect(v.safe().all()).toEqual({ a: 1, b: 2 })
    expect(v.safe(['a'])).toEqual({ a: 1 })

    const w = Validator.make({ a: 1, b: 'x', c: { d: 'y' } }, { b: 'integer', 'c.d': 'integer' })

    expect(w.valid()).toEqual({ a: 1 })
    expect(w.invalid()).toEqual({ b: 'x', c: { d: 'y' } })
  })

  test('failed rules use Studly names', () => {
    const v = Validator.make({ a: 'x' }, { a: 'integer|min:3|required_with:b' })

    v.passes()
    expect(v.failed()).toEqual({ a: { Integer: [], Min: ['3'] } })
  })

  test('errors, messages and getMessageBag', () => {
    const v = Validator.make({}, { a: 'required' })

    expect(v.errors()).toBeInstanceOf(MessageBag)
    expect(v.messages()).toBe(v.errors())
    expect(v.getMessageBag()).toBe(v.errors())
  })

  test('stopOnFirstFailure', () => {
    const v = Validator.make({}, { a: 'required', b: 'required' }).stopOnFirstFailure()

    expect(v.errors().keys()).toEqual(['a'])
  })

  test('after callbacks', async () => {
    const v = Validator.make({ a: 1 }, { a: 'required' }).after((validation) => {
      validation.errors().add('a', 'After')
    })

    expect(v.errors().first('a')).toBe('After')

    const w = Validator.async({ a: 1 }, { a: 'required' }).after([
      async (validation) => {
        validation.errors().add('b', 'Later')
      },
    ])

    await expect(w.passes()).resolves.toBe(false)
    expect(w.errors().first('b')).toBe('Later')
  })

  test('sometimes()', () => {
    const v = Validator.make({ games: 30 }, { games: 'integer' })

    v.sometimes('reason', 'required', (input) => (input.games as number) >= 20)
    v.sometimes(['other'], 'required', () => false)

    expect(v.errors().keys()).toEqual(['reason'])

    const items: unknown[] = []
    const w = Validator.make({ list: [{ type: 'a' }, { type: 'b' }] }, {})

    w.sometimes('list.*.name', 'required', (_input, item) => {
      items.push(item)

      return (item as { type: string }).type === 'a'
    })

    expect(items).toEqual([{ type: 'a' }, { type: 'b' }])
    expect(w.errors().keys()).toEqual(['list.0.name'])
    expect(w.getPrimaryAttribute('list.0.name')).toBe('list.*.name')

    const x = Validator.make({ list: null }, {})

    x.sometimes('list.*.name', 'required', () => true)
    expect(x.passes()).toBe(true)
  })

  test('rules accessors', () => {
    const v = Validator.make<Record<string, unknown>>({ a: 'x' }, { a: 'required' })

    v.addRules({ a: 'integer' })
    expect(v.getRules().a?.map((rule) => rule.name)).toEqual(['required', 'integer'])
    expect(v.hasRule('a', ['integer'])).toBe(true)
    expect(v.hasRule('missing', ['integer'])).toBe(false)
    expect(v.fails()).toBe(true)

    v.setRules({ a: 'string' })
    expect(v.passes()).toBe(true)

    v.setData({ a: 1 })
    expect(v.getData()).toEqual({ a: 1 })
    expect(v.fails()).toBe(true)

    // Laravel keeps rules added with addRules() when the data changes
    v.addRules({ 'list.*': 'integer' })
    v.setData({ a: 'x', list: [1, 'y'] })
    expect(v.fails()).toBe(true)
    expect(v.errors().keys()).toEqual(['list.1'])
  })

  test('custom messages and attributes setters', () => {
    const v = Validator.make({}, { a: 'required' })

    v.setCustomMessages({ required: ':attribute!' })
    v.addCustomAttributes({ a: 'Alpha' })
    expect(v.getCustomMessages()).toEqual({ required: ':attribute!' })
    expect(v.getCustomAttributes()).toEqual({ a: 'Alpha' })
    expect(v.errors().first('a')).toBe('Alpha!')

    v.setAttributeNames({ a: 'Beta' })
    expect(v.fails()).toBe(true)
    expect(v.errors().first('a')).toBe('Beta!')
    expect(v.getFactory()).toBe(Validator.instance())
    expect(v.getLocale()).toBe('en')
  })

  test('addFailure with an exclude rule excludes the attribute', () => {
    const v = Validator.make({ a: 1 }, { a: 'integer' })

    v.passes()
    v.addFailure('a', 'exclude')
    v.addFailure('b', 'required')
    expect(v.errors().keys()).toEqual(['b'])
  })

  test('unknown and invalid rules', () => {
    expect(() => Validator.make({ a: 1 }, { a: 'nope' }).passes()).toThrow('Validation rule "nope" does not exist.')
    expect(() => Validator.make({ a: 1 }, { a: [42 as never] })).toThrow(TypeError)
  })
})

describe('async rules', () => {
  test('extensions returning promises', async () => {
    Validator.extend('unique_name', async (_attribute, value) => value !== 'taken', 'The :attribute is taken.')

    const v = Validator.async({ name: 'taken' }, { name: 'required|unique_name' })

    await expect(v.passes()).resolves.toBe(false)
    expect(v.errors().first('name')).toBe('The name is taken.')
  })

  test('rejected promises propagate', async () => {
    Validator.extend('boom', async () => {
      throw new Error('boom')
    })

    const v = Validator.async({ a: 1 }, { a: 'boom' })

    await expect(v.passes()).rejects.toThrow('boom')
    // The failed run does not block reading results of a later one
    expect(() => v.errors()).not.toThrow(/has not finished/)
  })
})

describe('rule objects', () => {
  test('ValidationRule with fail(message, replace)', () => {
    const rule: ValidationRule = {
      validate(_attribute, value, fail) {
        if (value !== 'ok') fail('The :attribute must be :expected.', { expected: 'ok' })
      },
    }

    expect(Validator.make({ a: 'x' }, { a: [rule] }).errors().first('a')).toBe('The a must be ok.')
    expect(Validator.make({ a: 'ok' }, { a: rule }).passes()).toBe(true)
    // not implicit: skipped when missing
    expect(Validator.make({}, { a: rule }).passes()).toBe(true)
  })

  test('fail() with a translation key and without message', () => {
    const translated: ValidationRule = { validate: (_a, _v, fail) => fail('validation.required') }

    expect(Validator.make({ a: 'x' }, { a: translated }).errors().first('a')).toBe('The a field is required.')

    class UppercaseRule implements ValidationRule {
      validate(_attribute: string, _value: unknown, fail: (message?: string) => void): void {
        fail()
      }
    }

    const v = Validator.make({ a: 'x' }, { a: new UppercaseRule() })

    expect(v.errors().first('a')).toBe('validation.uppercase_rule')
    expect(v.failed()).toEqual({ a: { UppercaseRule: [] } })
  })

  test('PassesRule with string and array messages', () => {
    const single: PassesRule = { passes: () => false, message: () => 'Bad :attribute' }
    const many: PassesRule = { passes: () => false, message: () => ['One', 'Two'] }
    const ok: PassesRule = { passes: () => true, message: () => 'never' }

    expect(Validator.make({ a: 1 }, { a: single }).errors().get('a')).toEqual(['Bad a'])
    expect(Validator.make({ a: 1 }, { a: many }).errors().get('a')).toEqual(['One', 'Two'])
    expect(Validator.make({ a: 1 }, { a: ok }).passes()).toBe(true)
  })

  test('implicit objects run on missing values', () => {
    const rule: ValidationRule = {
      implicit: true,
      validate: (_attribute, value, fail) => {
        if (value === undefined) fail('Missing')
      },
    }

    expect(Validator.make({}, { a: rule }).errors().first('a')).toBe('Missing')
  })

  test('data and validator aware rules', () => {
    const seen: unknown[] = []
    const rule: ValidationRule & DataAwareRule & ValidatorAwareRule = {
      setData: (data) => seen.push(data),
      setValidator: (v) => seen.push(v instanceof Validation),
      validate: () => undefined,
    }
    const data = { a: 1 }

    Validator.make(data, { a: rule }).passes()
    expect(seen).toEqual([data, true])
  })

  test('closures, async objects and inline messages by rule name', async () => {
    const closure = (_attribute: string, value: unknown, fail: (m?: string) => void): void => {
      if (value !== 1) fail('Closure :attribute')
    }

    expect(Validator.make({ a: 2 }, { a: closure }).errors().first('a')).toBe('Closure a')
    expect(Validator.make({ a: 2 }, { a: [closure] }, { 'a.closure': 'Inline' }).errors().first('a')).toBe('Inline')

    const asyncRule: ValidationRule = {
      validate: async (_a, value, fail) => {
        if (value !== 1) fail('Async')
      },
    }
    const asyncPasses: PassesRule = { passes: async () => false, message: () => 'AsyncPasses' }
    const v = Validator.async({ a: 2, b: 1 }, { a: asyncRule, b: asyncPasses })

    await expect(v.passes()).resolves.toBe(false)
    expect(v.errors().messages()).toEqual({ a: ['Async'], b: ['AsyncPasses'] })
  })
})

describe('MessageBag', () => {
  test('methods', () => {
    const bag = new MessageBag({ a: 'one', b: ['two', 'three'] })

    bag.add('a', 'one').addIf(true, 'c', 'four').addIf(false, 'd', 'never')
    expect(bag.get('a')).toEqual(['one'])
    expect(bag.has()).toBe(true)
    expect(bag.has('a')).toBe(true)
    expect(bag.has(['a', 'b'])).toBe(true)
    expect(bag.has(['a', 'z'])).toBe(false)
    expect(bag.has([])).toBe(false)
    expect(bag.hasAny(['z', 'b'])).toBe(true)
    expect(bag.hasAny('z')).toBe(false)
    expect(bag.missing('z')).toBe(true)
    expect(bag.first()).toBe('one')
    expect(bag.first('z')).toBe('')
    expect(bag.get('z')).toEqual([])
    expect(bag.all()).toEqual(['one', 'two', 'three', 'four'])
    expect(bag.keys()).toEqual(['a', 'b', 'c'])
    expect(bag.count()).toBe(4)
    expect(bag.any()).toBe(true)
    expect(bag.isEmpty()).toBe(false)
    expect(bag.isNotEmpty()).toBe(true)
    expect(bag.toJSON()).toEqual(bag.toArray())
    expect(bag.getMessages()).toEqual(bag.messages())

    bag.forget('c')
    expect(bag.keys()).toEqual(['a', 'b'])

    bag.merge(new MessageBag({ a: 'one', e: 'five' })).merge({ f: ['six'], g: 'seven' })
    expect(bag.unique()).toEqual(['one', 'two', 'three', 'five', 'six', 'seven'])
    expect(new MessageBag().first()).toBe('')
    expect(new MessageBag().isEmpty()).toBe(true)
  })

  test('wildcards', () => {
    const bag = new MessageBag({ 'items.0.name': 'a', 'items.1.name': 'b', other: 'c' })

    expect(bag.get('items.*')).toEqual(['a', 'b'])
    expect(bag.first('items.*.name')).toBe('a')
    expect(bag.has('items.*')).toBe(true)
    expect(bag.has('nope.*')).toBe(false)
  })

  test('format', () => {
    const bag = new MessageBag({ a: 'one' })

    expect(bag.getFormat()).toBe(':message')
    expect(bag.get('a', '<p>:message</p>')).toEqual(['<p>one</p>'])
    expect(bag.all(':key: :message')).toEqual(['a: one'])

    bag.setFormat('* :message')
    expect(bag.first('a')).toBe('* one')
    bag.setFormat()
    expect(bag.first('a')).toBe('one')
  })
})

describe('ValidationException', () => {
  test('summarize and helpers', () => {
    expect(ValidationException.summarize(new MessageBag())).toBe('The given data was invalid.')
    expect(ValidationException.summarize(new MessageBag({ a: 'A' }))).toBe('A')
    expect(ValidationException.summarize(new MessageBag({ a: 'A', b: 'B' }))).toBe('A (and 1 more error)')
    expect(ValidationException.summarize(new MessageBag({ a: ['A', 'C'], b: 'B' }))).toBe('A (and 2 more errors)')

    const fromMessages = ValidationException.withMessages({ email: 'Taken.' })

    expect(fromMessages.status).toBe(422)
    expect(fromMessages.name).toBe('ValidationException')
    expect(fromMessages.message).toBe('Taken.')
    expect(fromMessages.errors()).toEqual({ email: ['Taken.'] })
    expect(fromMessages.validator).toBeNull()

    const v = Validator.make({}, { a: 'required' })

    try {
      v.validate()
    } catch (error) {
      expect((error as ValidationException).validator).toBe(v)
      expect((error as ValidationException).errors()).toEqual({ a: ['The a field is required.'] })
    }
  })
})

describe('ValidatedInput', () => {
  test('methods', () => {
    const input = new ValidatedInput({ a: 1, b: { c: 2 }, d: 3 })

    expect(input.only('a', ['b.c', 'zz'])).toEqual({ a: 1, b: { c: 2 } })
    expect(input.except('a', ['d'])).toEqual({ b: { c: 2 } })
    expect(input.has('a', 'b.c')).toBe(true)
    expect(input.has('z')).toBe(false)
    expect(input.missing('z')).toBe(true)
    expect(input.get('b.c')).toBe(2)
    expect(input.get('z', 'fallback')).toBe('fallback')
    expect(input.merge({ e: 4 }).all()).toEqual({ a: 1, b: { c: 2 }, d: 3, e: 4 })
    expect(input.toArray()).toBe(input.all())
    expect(input.toJSON()).toBe(input.all())
  })
})

describe('rule parsing', () => {
  test('regex with pipes and empty segments', () => {
    expect(Validator.make({ a: 'b' }, { a: 'required||regex:/^(a|b)$/|string' }).passes()).toBe(true)
    expect(Validator.make({ a: 'c' }, { a: 'regex:/^(a|b)$/i|string' }).passes()).toBe(false)
    expect(Validator.make({ a: 'a|' }, { a: 'regex:#^a\\|$#' }).passes()).toBe(true)
    expect(Validator.make({ a: '(x)' }, { a: 'regex:{^\\(x\\)$}' }).passes()).toBe(true)
    // no closing delimiter: falls back to a plain split
    expect(() => Validator.make({ a: 'a' }, { a: 'regex:/abc|string' }).passes()).toThrow()
    expect(Validator.make({ a: 'x' }, { a: '' }).passes()).toBe(true)
  })

  test('tuples and object maps', () => {
    expect(Validator.make({ a: 'abc' }, { a: [['max', 2]] }).fails()).toBe(true)
    expect(Validator.make({ a: 'b,c' }, { a: [['in', 'a', 'b,c']] }).passes()).toBe(true)
    expect(Validator.make({ a: 'b' }, { a: [{ in: ['a', 'b'] }] }).passes()).toBe(true)
    expect(Validator.make({ a: 'ab' }, { a: [{ min: 3 }] }).fails()).toBe(true)
    expect(Validator.make({ a: '12' }, { a: [{ regex: /^\d+$/ }] }).passes()).toBe(true)
    expect(Validator.make({ a: 'x' }, { a: [['regex', /^\d+$/]] }).fails()).toBe(true)
    expect(Validator.make({ a: 'null' }, { a: [['in', null]] }).passes()).toBe(true)
    expect(Validator.make({ a: 'x' }, { a: [null as never, undefined as never, 'string'] }).passes()).toBe(true)
  })

  test('nested definitions, aliases and camelCase names', () => {
    expect(Validator.make({ user: {} }, { user: { name: 'required' } }).errors().keys()).toEqual(['user.name'])
    expect(Validator.make({ a: 'x' }, { a: 'int' }).fails()).toBe(true)
    expect(Validator.make({ a: 1 }, { a: 'bool' }).passes()).toBe(true)
    expect(Validator.make({ b: 1 }, { a: 'requiredIf:b,1' }).errors().first('a')).toBe(
      'The a field is required when b is 1.',
    )
  })

  test('wildcards on objects, nested and missing parents (#441)', () => {
    expect(
      Validator.make({ map: { x: { v: 1 }, y: { v: 'a' } } }, { 'map.*.v': 'integer' }).errors().keys(),
    ).toEqual(['map.y.v'])
    expect(
      Validator.make({ g: [{ u: [{ n: 'a' }, {}] }] }, { 'g.*.u.*.n': 'required' }).errors().keys(),
    ).toEqual(['g.0.u.1.n'])
    expect(Validator.make({}, { 'items.*.name': 'required' }).passes()).toBe(true)
    expect(Validator.make({ items: 'x' }, { 'items.*.name': 'required' }).passes()).toBe(true)
    expect(Validator.make({ a: 'x' }, { 'a.b.*': 'required' }).passes()).toBe(true)
  })

  test('Rule.forEach', () => {
    const v = Validator.make(
      { items: [1, 'x'] },
      { 'items.*': Rule.forEach((value) => (typeof value === 'number' ? 'integer|max:0' : 'string')) },
    )

    expect(v.errors().keys()).toEqual(['items.0'])
  })

  test('Rule.when and Rule.unless', () => {
    const data = { role: 'admin' }
    const isAdmin = (input: Record<string, unknown>): boolean => input.role === 'admin'

    expect(Validator.make(data, { key: Rule.when(isAdmin, 'required') }).fails()).toBe(true)
    expect(Validator.make(data, { key: Rule.when(false, 'required', 'string') }).passes()).toBe(true)
    expect(Validator.make({ key: 1 }, { key: Rule.when(false, 'required', ['string']) }).fails()).toBe(true)
    expect(Validator.make(data, { key: Rule.when(true, ['required']) }).fails()).toBe(true)
    expect(Validator.make(data, { key: [Rule.unless(isAdmin, 'required')] }).passes()).toBe(true)
    expect(Validator.make(data, { key: Rule.unless(false, 'required') }).fails()).toBe(true)
    expect(Validator.make(data, { key: Rule.unless(true, 'required') }).passes()).toBe(true)
  })

  test('conditional rules', () => {
    expect(Validator.make({}, { a: [Rule.requiredIf(() => true)] }).fails()).toBe(true)
    expect(Validator.make({}, { a: [Rule.requiredIf(false)] }).passes()).toBe(true)
    expect(Validator.validate({ a: 1, b: 2 }, { a: [Rule.excludeIf(() => true)], b: 'integer' })).toEqual({ b: 2 })
    expect(Validator.make({ a: 1 }, { a: [Rule.prohibitedIf(() => true)] }).fails()).toBe(true)
    expect(Validator.make({ a: 1 }, { a: Rule.prohibitedIf(false) }).passes()).toBe(true)
  })

  test('Rule.in and Rule.notIn', () => {
    expect(String(Rule.in(['a', 'b,c', 'd"e']))).toBe('in:"a","b,c","d""e"')
    expect(String(Rule.in('a', 'b'))).toBe('in:"a","b"')
    expect(String(Rule.notIn('a', 'b'))).toBe('not_in:"a","b"')
    expect(String(Rule.notIn(['a']))).toBe('not_in:"a"')
    expect(Validator.make({ a: 'b,c' }, { a: [Rule.in(['a', 'b,c'])] }).passes()).toBe(true)
    expect(Validator.make({ a: 'd"e' }, { a: [Rule.in(['d"e'])] }).passes()).toBe(true)
    expect(Validator.make({ a: 'a' }, { a: [Rule.notIn(['a'])] }).fails()).toBe(true)
  })

  test('Rule.anyOf sync and async', async () => {
    const rule = Rule.anyOf(['integer', ['string', 'email']])

    expect(Validator.make({ a: 5 }, { a: rule }).passes()).toBe(true)
    expect(Validator.make({ a: 'x@y.com' }, { a: rule }).passes()).toBe(true)
    expect(Validator.make({ a: 'x' }, { a: rule }).errors().first('a')).toBe('The a field is invalid.')

    Validator.extend('later', async (_a, value) => value === 'ok')

    const asyncRule = Rule.anyOf(['integer', 'later'])
    const pass = Validator.async({ a: 'ok' }, { a: asyncRule })
    const fail = Validator.async({ a: 'no' }, { a: asyncRule })

    await expect(pass.passes()).resolves.toBe(true)
    await expect(fail.passes()).resolves.toBe(false)
    expect(fail.errors().first('a')).toBe('The a field is invalid.')
  })

  test('Rule.array, contains, doesntContain', () => {
    expect(Rule.array()).toBe('array')
    expect(Rule.array(['a', 'b'])).toBe('array:a,b')
    expect(Rule.contains(['a', 'b'])).toBe('contains:"a","b"')
    expect(Rule.contains('a', 'b')).toBe('contains:"a","b"')
    expect(Rule.doesntContain(['a'])).toBe('doesnt_contain:"a"')
    expect(Rule.doesntContain('a', 'b')).toBe('doesnt_contain:"a","b"')
  })

  test('Rule.date()', () => {
    const date = new Date('2024-01-02T00:00:00.000Z')

    expect(String(Rule.date())).toBe('date')
    expect(String(Rule.date().format('Y-m-d').beforeToday())).toBe('date_format:Y-m-d|before:today')
    expect(String(Rule.date().afterToday().todayOrBefore().todayOrAfter())).toBe(
      'date|after:today|before_or_equal:today|after_or_equal:today',
    )
    expect(String(Rule.date().between(date, '2024-02-01'))).toBe(
      'date|after:2024-01-02T00:00:00.000Z|before:2024-02-01',
    )
    expect(String(Rule.date().betweenOrEqual('2024-01-01', date))).toBe(
      'date|after_or_equal:2024-01-01|before_or_equal:2024-01-02T00:00:00.000Z',
    )
    expect(String(Rule.date().rule('nullable'))).toBe('date|nullable')
    expect(Validator.make({ d: '2000-01-01' }, { d: Rule.date().beforeToday() }).passes()).toBe(true)
  })

  test('Rule.numeric()', () => {
    const rule = Rule.numeric()
      .integer()
      .decimal(1)
      .decimal(1, 2)
      .min(1)
      .max(9)
      .between(1, 9)
      .gt('a')
      .gte(1)
      .lt('b')
      .lte(9)
      .multipleOf(2)
      .digits(1)
      .digitsBetween(1, 2)
      .minDigits(1)
      .maxDigits(2)

    expect(String(rule)).toBe(
      'numeric|integer|decimal:1|decimal:1,2|min:1|max:9|between:1,9|gt:a|gte:1|lt:b|lte:9|multiple_of:2|digits:1|digits_between:1,2|min_digits:1|max_digits:2',
    )
    expect(Validator.make({ n: 4 }, { n: Rule.numeric().min(1).max(5) }).passes()).toBe(true)
  })

  test('Rule.email()', () => {
    expect(String(Rule.email())).toBe('email')
    expect(String(Rule.email().rfcCompliant())).toBe('email:rfc')
    expect(String(Rule.email().strict().withNativeValidation())).toBe('email:strict,filter')
    expect(String(Rule.email().withNativeValidation(true))).toBe('email:filter_unicode')
  })
})

describe('Rule.enum', () => {
  enum Status {
    Active = 'active',
    Inactive = 'inactive',
  }

  enum Level {
    Low = 1,
    High = 2,
  }

  test('values of string and numeric enums and lists', () => {
    expect(Validator.make({ s: 'active' }, { s: Rule.enum(Status) }).passes()).toBe(true)
    expect(Validator.make({ s: 'Active' }, { s: Rule.enum(Status) }).errors().first('s')).toBe(
      'The selected s is invalid.',
    )
    expect(Validator.make({ l: 2 }, { l: Rule.enum(Level) }).passes()).toBe(true)
    expect(Validator.make({ l: '2' }, { l: Rule.enum(Level) }).passes()).toBe(true)
    expect(Validator.make({ l: 'High' }, { l: Rule.enum(Level) }).passes()).toBe(false)
    expect(Validator.make({ l: 'x' }, { l: Rule.enum(['x', 'y']) }).passes()).toBe(true)
  })

  test('only and except', () => {
    expect(Validator.make({ s: 'active' }, { s: Rule.enum(Status).only(Status.Inactive) }).passes()).toBe(false)
    expect(Validator.make({ s: 'active' }, { s: Rule.enum(Status).only([Status.Active]) }).passes()).toBe(true)
    expect(Validator.make({ s: 'active' }, { s: Rule.enum(Status).except(Status.Active) }).passes()).toBe(false)
    expect(Validator.make({ s: 'active' }, { s: Rule.enum(Status).except([Status.Inactive]) }).passes()).toBe(true)
  })
})

describe('Password', () => {
  const check = (password: unknown, rule: Password): string[] =>
    Validator.make({ password }, { password: rule }).errors().get('password')

  test('length and character rules', () => {
    expect(check('short', Password.min(8))).toEqual(['The password field must be at least 8 characters.'])
    expect(check('a'.repeat(12), Password.min(8).max(10))).toEqual([
      'The password field must not be greater than 10 characters.',
    ])
    expect(check(12345678, Password.min(8))).toEqual(['The password field must be a string.'])
    expect(check('12345678', Password.min(8).letters())).toEqual([
      'The password field must contain at least one letter.',
    ])
    expect(check('abcdefgh', Password.min(8).mixedCase().numbers().symbols())).toEqual([
      'The password field must contain at least one uppercase and one lowercase letter.',
      'The password field must contain at least one symbol.',
      'The password field must contain at least one number.',
    ])
    expect(check('Abcdef1!', Password.min(8).letters().mixedCase().numbers().symbols())).toEqual([])
    expect(check('abc', new Password().rules(['starts_with:x']).rules('alpha'))).toEqual([
      'The password field must start with one of the following: x.',
      'The password field must be at least 8 characters.',
    ])
  })

  test('defaults', () => {
    expect(String(Password.default().constructor.name)).toBe('Password')
    expect(check('1234567', Password.default())).toHaveLength(1)

    Password.defaults(Password.min(3))
    expect(check('1234', Password.default())).toEqual([])

    Password.defaults(() => Password.min(10))
    expect(check('123456789', Password.default())).toHaveLength(1)

    expect(Password.required()).toHaveLength(3)
    expect(Password.sometimes()).toHaveLength(4)
    expect(Validator.make({}, { password: Password.sometimes() }).passes()).toBe(true)
    expect(Validator.make({}, { password: Password.required() }).fails()).toBe(true)
  })

  test('uncompromised with a custom verifier', async () => {
    Password.setUncompromisedVerifier((password) => password !== 'Password1!')

    const leaked = Validator.make({ p: 'Password1!' }, { p: Password.min(8).uncompromised() })

    // A sync verifier keeps the validation sync
    expect(leaked.passes()).toBe(false)
    expect(leaked.errors().first('p')).toBe(
      'The given p has appeared in a data leak. Please choose a different p.',
    )

    Password.setUncompromisedVerifier(async () => true)
    await expect(Validator.async({ p: 'Password1!' }, { p: Password.min(8).uncompromised(3) }).passes()).resolves.toBe(
      true,
    )
  })

  test('haveIBeenPwned', async () => {
    // SHA-1 of "password" = 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
    const fetch = vi.fn(async () => ({
      ok: true,
      text: async () => '0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:10\r\n',
    }))

    vi.stubGlobal('fetch', fetch)

    await expect(haveIBeenPwned('password', 0)).resolves.toBe(false)
    await expect(haveIBeenPwned('password', 10)).resolves.toBe(true)
    await expect(haveIBeenPwned('something else', 0)).resolves.toBe(true)
    expect(fetch).toHaveBeenCalledWith('https://api.pwnedpasswords.com/range/5BAA6', {
      headers: { 'Add-Padding': 'true' },
    })

    vi.stubGlobal('fetch', async () => ({ ok: false }))
    await expect(haveIBeenPwned('password', 0)).resolves.toBe(true)

    vi.stubGlobal('fetch', async () => {
      throw new Error('offline')
    })
    await expect(haveIBeenPwned('password', 0)).resolves.toBe(true)
  })
})

describe('ArrayTranslator', () => {
  test('lines, locales and lookups', () => {
    const translator = new ArrayTranslator('es', 'en')

    translator.addLines('es', { required: 'Requerido', min: { string: 'Corto' } })
    translator.addLines('es', { min: { numeric: 'Pequeño' }, custom: { 'a.b': { required: 'Dotted' } } })

    expect(translator.getLines('es')?.min).toEqual({ string: 'Corto', numeric: 'Pequeño' })
    expect(translator.hasLocale('es')).toBe(true)
    expect(translator.hasLocale('fr')).toBe(false)
    expect(translator.getLocale()).toBe('es')
    expect(translator.getFallback()).toBe('en')
    expect(translator.get('validation.required')).toBe('Requerido')
    expect(translator.get('validation.required', {}, 'en')).toBe('The :attribute field is required.')
    expect(translator.get('validation.min.string')).toBe('Corto')
    expect(translator.get('validation.max.string')).toBe('The :attribute field must not be greater than :max characters.')
    expect(translator.get('validation.custom.a.b.required')).toBe('Dotted')
    expect(translator.get('validation.required.deeper')).toBe('validation.required.deeper')
    expect(translator.get('auth.failed')).toBe('auth.failed')
    expect(translator.get('validation.nope')).toBe('validation.nope')

    translator.setFallback(null).setLocale('fr')
    expect(translator.get('validation.required')).toBe('validation.required')
    expect(new ArrayTranslator().getLines('en')?.required).toBe('The :attribute field is required.')
  })
})

describe('edge cases', () => {
  test('null data, bail and excluded parents', () => {
    expect(Validator.make(null as never, { a: 'required' }).fails()).toBe(true)
    expect(Validator.make({ a: 'x' }, { a: 'bail|integer|min:3' }).errors().get('a')).toHaveLength(1)
    expect(Validator.make({ a: 'x' }, { a: 'integer|min:3' }).errors().get('a')).toHaveLength(2)
    expect(Validator.make({ a: {} }, { a: 'exclude', 'a.b': 'required' }).passes()).toBe(true)
  })

  test('sometimes() with a missing item', () => {
    const items: unknown[] = []
    const v = Validator.make({ list: [null] }, {})

    v.sometimes('list.*.name', 'required', (_input, item) => {
      items.push(item)

      return false
    })

    expect(items).toEqual([{}])
  })

  test('size line missing for a locale without fallback', () => {
    Validator.addMessages('xx', { required: 'x' })
    Validator.setLocale('xx')
    Validator.setFallbackLocale(null)

    expect(Validator.make({ a: 'abc' }, { a: 'max:1' }).errors().first('a')).toBe('validation.max.string')
  })

  test('dependent parameters with more asterisks than keys', async () => {
    const { RuleParser } = await import('../src/RuleParser')
    const exploded = new RuleParser({ items: [1] }).explode({ 'items.*': 'same:x.*.*' })

    expect(exploded.rules['items.0']?.[0]?.parameters).toEqual(['x.0.*'])
    expect(new RuleParser({ items: [1] }).explode({ 'items.*': 'custom:x.*' }).rules['items.0']?.[0]?.parameters).toEqual([
      'x.*',
    ])
  })

  test('replacers without parameters and array values', () => {
    const v = Validator.make({ b: [1] }, {})

    v.passes()
    for (const rule of [
      'required_if',
      'required_unless',
      'between',
      'min',
      'min_digits',
      'max',
      'max_digits',
      'size',
      'digits',
      'multiple_of',
      'decimal',
      'date_format',
      'in_array',
      'before',
      'gt',
    ]) {
      v.addFailure(rule, rule, [])
    }

    v.addFailure('a', 'required_if', ['b', '1'])
    expect(v.errors().first('a')).toBe('The a field is required when b is array.')
    expect(v.errors().first('min')).toBe('The min field must be at least  characters.')
    expect(v.errors().first('decimal')).toBe('The decimal field must have  decimal places.')
  })
})

describe('validator helpers used by rules', () => {
  test('distinct, date formats and dependent parameter conversion', () => {
    expect(Validator.make({ ids: [1, 2, 1] }, { 'ids.*': 'distinct' }).errors().keys()).toEqual(['ids.0', 'ids.2'])
    expect(
      Validator.make({ d: '02/01/2024', s: '01/01/2024' }, { d: 'date_format:d/m/Y|after:s' }).passes(),
    ).toBe(true)
    expect(Validator.make({ f: '1' }, { f: 'boolean', a: 'required_if:f,true' }).fails()).toBe(true)
    expect(Validator.make({ f: true }, { a: 'required_if:f,true' }).fails()).toBe(true)
    expect(Validator.make({ f: null }, { a: 'required_if:f,null' }).fails()).toBe(true)
    expect(Validator.make({ f: null }, { a: 'required_if:f,x' }).passes()).toBe(true)
    expect(Validator.make({ f: false }, { a: 'required_if:f,false,x' }).fails()).toBe(true)
    expect(Validator.make({ a: 1 }, { a: 'distinct' }).passes()).toBe(true)
  })
})
