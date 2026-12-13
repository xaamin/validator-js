import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { ArrayTranslator, Factory, Validator, type Translator } from '../src'
import es from '../src/lang/es'

beforeEach(() => {
  Validator.reset()
})

describe('message lookup', () => {
  test('uses the default line', () => {
    const v = Validator.make({}, { name: 'required' })

    expect(v.errors().first('name')).toBe('The name field is required.')
  })

  test('attribute.rule wins over rule, rule wins over attribute', () => {
    const messages = {
      'name.required': 'Specific',
      required: 'Generic :attribute',
      name: 'Any rule of name',
    }

    expect(Validator.make({}, { name: 'required' }, messages).errors().first('name')).toBe('Specific')
    expect(Validator.make({}, { other: 'required' }, messages).errors().first('other')).toBe('Generic other')
    expect(
      Validator.make({ name: 'x' }, { name: 'integer' }, { name: 'Any rule of name' }).errors().first('name'),
    ).toBe('Any rule of name')
  })

  test('wildcard keys in custom messages (#453, #274)', () => {
    const v = Validator.make(
      { items: [{ name: '' }, { name: 'ok' }, {}] },
      { 'items.*.name': 'required' },
      { 'items.*.name.required': 'Item :position needs a name' },
    )

    expect(v.errors().messages()).toEqual({
      'items.0.name': ['Item 1 needs a name'],
      'items.2.name': ['Item 3 needs a name'],
    })
  })

  test('size rule inline messages per type', () => {
    const messages = { min: { string: 'Too short', numeric: 'Too small' } }

    expect(Validator.make({ a: 'x' }, { a: 'min:3' }, messages).errors().first('a')).toBe('Too short')
    expect(Validator.make({ a: 1 }, { a: 'min:3' }, messages).errors().first('a')).toBe('Too small')
    // a type missing in the inline object falls through to the default line
    expect(Validator.make({ a: [1] }, { a: 'array|min:3' }, messages).errors().first('a')).toBe(
      'The a field must have at least 3 items.',
    )
  })

  test('size lines by type', () => {
    const first = (data: Record<string, unknown>, rules: string): string =>
      Validator.make(data, { a: rules }).errors().first('a')

    expect(first({ a: 'ab' }, 'max:1')).toBe('The a field must not be greater than 1 characters.')
    expect(first({ a: 5 }, 'max:1')).toBe('The a field must not be greater than 1.')
    expect(first({ a: '5' }, 'numeric|max:1')).toBe('The a field must not be greater than 1.')
    expect(first({ a: [1, 2] }, 'max:1')).toBe('The a field must not have more than 1 items.')
    expect(first({ a: { x: 1, y: 2 } }, 'max:1')).toBe('The a field must not have more than 1 items.')
    expect(first({ a: new File(['x'.repeat(4096)], 'a.txt') }, 'max:1')).toBe(
      'The a field must not be greater than 1 kilobytes.',
    )
    expect(first({ a: 'abc' }, 'between:1,2')).toBe('The a field must be between 1 and 2 characters.')
    expect(first({ a: 'abc' }, 'size:2')).toBe('The a field must be 2 characters.')
  })

  test('translator custom lines, including wildcards and size types', () => {
    Validator.addMessages('en', {
      custom: {
        email: { required: 'We need your email' },
        'items.*.id': { required: 'Each item needs an id' },
        title: { max: { string: 'Title too long' } },
        code: { max: 'Code too long' },
      },
    })

    expect(Validator.make({}, { email: 'required' }).errors().first('email')).toBe('We need your email')
    expect(Validator.make({ items: [{}] }, { 'items.*.id': 'required' }).errors().first('items.0.id')).toBe(
      'Each item needs an id',
    )
    expect(Validator.make({ title: 'abc' }, { title: 'max:1' }).errors().first('title')).toBe('Title too long')
    expect(Validator.make({ code: 'abc' }, { code: 'max:1' }).errors().first('code')).toBe('Code too long')
    expect(Validator.make({}, { other: 'required' }).errors().first('other')).toBe('The other field is required.')
  })

  test('custom section without wildcard match and non-object custom', () => {
    const translator: Translator = {
      get: (key) => (key === 'validation.custom' ? 'not an object' : key === 'validation.required' ? 'Req' : key),
    }

    Validator.setTranslator(translator)

    expect(Validator.make({}, { a: 'required' }).errors().first('a')).toBe('Req')
  })

  test('extension fallback messages and unknown keys', () => {
    Validator.extend('even', (_attribute, value) => Number(value) % 2 === 0, 'The :attribute must be even.')
    Validator.extend('odd', (_attribute, value) => Number(value) % 2 === 1)

    expect(Validator.make({ n: 1 }, { n: 'even' }).errors().first('n')).toBe('The n must be even.')
    expect(Validator.make({ n: 2 }, { n: 'odd' }).errors().first('n')).toBe('validation.odd')
  })

  test('translator line for an extension wins over its fallback', () => {
    Validator.extend('even', (_attribute, value) => Number(value) % 2 === 0, 'Fallback')
    Validator.addMessages('en', { even: 'Translated :attribute' })

    expect(Validator.make({ n: 1 }, { n: 'even' }).errors().first('n')).toBe('Translated n')
  })
})

describe('placeholders', () => {
  test(':attribute, :Attribute and :ATTRIBUTE', () => {
    const v = Validator.make({}, { first_name: 'required' }, { required: ':attribute|:Attribute|:ATTRIBUTE' })

    expect(v.errors().first('first_name')).toBe('first name|First name|FIRST NAME')
  })

  test(':input (#420)', () => {
    const messages = { in: 'Value ":input" is invalid' }

    expect(Validator.make({ v: 12 }, { v: 'in:a' }, messages).errors().first('v')).toBe('Value "12" is invalid')
    expect(Validator.make({ v: true }, { v: 'in:a' }, messages).errors().first('v')).toBe('Value "true" is invalid')
    expect(Validator.make({ v: false }, { v: 'in:a' }, messages).errors().first('v')).toBe('Value "false" is invalid')
    expect(Validator.make({ v: null }, { v: 'string' }, { string: '":input"' }).errors().first('v')).toBe('"empty"')
    // arrays are not replaced
    expect(Validator.make({ v: [1] }, { v: 'string' }, { string: '":input"' }).errors().first('v')).toBe('":input"')
  })

  test(':index, :position and ordinals', () => {
    const v = Validator.make(
      { groups: [{ users: [{}, {}] }] },
      { 'groups.*.users.*.name': 'required' },
      {
        required: ':index/:position :second-index/:second-position',
      },
    )

    expect(v.errors().first('groups.0.users.1.name')).toBe('0/1 1/2')
  })

  test('messages without index placeholders are left alone', () => {
    const v = Validator.make({ items: [{}] }, { 'items.*.a': 'required' }, { required: 'plain' })

    expect(v.errors().first('items.0.a')).toBe('plain')
  })

  test('rule placeholders', () => {
    const first = (data: Record<string, unknown>, rules: Record<string, string>, key: string): string =>
      Validator.make(data, rules).errors().first(key)

    expect(first({ a: 'x' }, { a: 'required_if:b,1', b: 'present' }, 'a')).toBe('')
    expect(first({ b: 1 }, { a: 'required_if:b,1' }, 'a')).toBe('The a field is required when b is 1.')
    expect(first({ b: 2 }, { a: 'required_unless:b,1,3' }, 'a')).toBe('The a field is required unless b is in 1, 3.')
    expect(first({ b: 1 }, { a: 'required_with:b,c' }, 'a')).toBe('The a field is required when b / c is present.')
    expect(first({ a: 'x', b: 'y' }, { a: 'same:b' }, 'a')).toBe('The a field must match b.')
    expect(first({ a: 'z' }, { a: 'in:x,y' }, 'a')).toBe('The selected a is invalid.')
    expect(first({ a: 'z' }, { a: 'starts_with:x,y' }, 'a')).toBe('The a field must start with one of the following: x, y.')
    expect(first({ a: '1' }, { a: 'digits_between:2,3' }, 'a')).toBe('The a field must be between 2 and 3 digits.')
    expect(first({ a: '1' }, { a: 'digits:2' }, 'a')).toBe('The a field must be 2 digits.')
    expect(first({ a: '1' }, { a: 'min_digits:2' }, 'a')).toBe('The a field must have at least 2 digits.')
    expect(first({ a: '123' }, { a: 'max_digits:2' }, 'a')).toBe('The a field must not have more than 2 digits.')
    expect(first({ a: '1.1' }, { a: 'decimal:2' }, 'a')).toBe('The a field must have 2 decimal places.')
    expect(first({ a: '1.1' }, { a: 'decimal:2,3' }, 'a')).toBe('The a field must have 2-3 decimal places.')
    expect(first({ a: 3 }, { a: 'multiple_of:2' }, 'a')).toBe('The a field must be a multiple of 2.')
    expect(first({ a: 'x' }, { a: 'date_format:Y-m-d' }, 'a')).toBe('The a field must match the format Y-m-d.')
    expect(first({ a: 'x', list: ['y'] }, { a: 'in_array:list.*' }, 'a')).toBe('The a field must exist in list.')
    expect(first({ a: '2020-01-01' }, { a: 'after:2021-01-01' }, 'a')).toBe(
      'The a field must be a date after 2021-01-01.',
    )
    expect(first({ a: '2020-01-01', start_date: '2021-01-01' }, { a: 'after:start_date' }, 'a')).toBe(
      'The a field must be a date after start date.',
    )
    expect(first({ a: 1 }, { a: 'gt:5' }, 'a')).toBe('The a field must be greater than 5.')
    expect(first({ a: 'ab', b: 'abc' }, { a: 'gt:b' }, 'a')).toBe('The a field must be greater than 3 characters.')
    expect(first({ a: 'x', b: 'y' }, { a: 'prohibits:b' }, 'a')).toBe('The a field prohibits b from being present.')
    expect(first({ a: 'x', b: 'yes' }, { a: 'prohibited_if_accepted:b' }, 'a')).toBe(
      'The a field is prohibited when b is accepted.',
    )
    expect(first({ a: 'x', b: true }, { a: 'missing_if:b,true' }, 'a')).toBe(
      'The a field must be missing when b is true.',
    )
    expect(first({ a: 'x', b: 2 }, { a: 'missing_unless:b,1' }, 'a')).toBe(
      'The a field must be missing unless b is 1.',
    )
    expect(first({ a: { x: 1 } }, { a: 'required_array_keys:y,z' }, 'a')).toBe(
      'The a field must contain entries for: y, z.',
    )
  })

  test('custom replacers', () => {
    Validator.extend('foo', () => false, 'The :attribute has :foo')
    Validator.replacer('foo', (message, _attribute, _rule, parameters) => message.replace(':foo', parameters.join('+')))

    expect(Validator.make({ a: 1 }, { a: 'foo:1,2' }).errors().first('a')).toBe('The a has 1+2')
  })
})

describe('attribute names', () => {
  test('custom attribute names, including wildcards (#416, #232)', () => {
    const v = Validator.make(
      { items: [{}] },
      { email: 'required', 'items.*.name': 'required' },
      {},
      { email: 'email address', 'items.*.name': 'item name' },
    )

    expect(v.errors().first('email')).toBe('The email address field is required.')
    expect(v.errors().first('items.0.name')).toBe('The item name field is required.')
  })

  test('translated attribute and value names', () => {
    Validator.addMessages('en', {
      attributes: { email: 'e-mail' },
      values: { type: { cc: 'credit card' } },
    })

    expect(Validator.make({}, { email: 'required' }).errors().first('email')).toBe('The e-mail field is required.')
    expect(
      Validator.make({ type: 'cc' }, { number: 'required_if:type,cc' }).errors().first('number'),
    ).toBe('The number field is required when type is credit card.')
  })

  test('setValueNames and addCustomValues', () => {
    const v = Validator.make({ type: 'cc' }, { number: 'required_if:type,cc' }).setValueNames({
      type: { cc: 'card' },
    })

    expect(v.errors().first('number')).toBe('The number field is required when type is card.')

    const w = Validator.make({ type: 'cc' }, { number: 'required_if:type,cc' }).addCustomValues({
      type: { cc: 'credit' },
    })

    expect(w.errors().first('number')).toBe('The number field is required when type is credit.')
  })

  test('default formatting', () => {
    expect(Validator.make({}, { first_name: 'required' }).errors().first('first_name')).toBe(
      'The first name field is required.',
    )
    expect(Validator.make({}, { firstName: 'required' }).errors().first('firstName')).toBe(
      'The first name field is required.',
    )
    expect(Validator.make({ items: [{}] }, { 'items.*.x': 'required' }).errors().first('items.0.x')).toBe(
      'The items.0.x field is required.',
    )
  })

  test('attribute formatter on the factory and the instance', () => {
    Validator.setAttributeFormatter((attribute) => attribute.toUpperCase())

    expect(Validator.make({}, { name: 'required' }).errors().first('name')).toBe('The NAME field is required.')

    const v = Validator.make({}, { name: 'required' }).setAttributeFormatter((attribute) => `[${attribute}]`)

    expect(v.errors().first('name')).toBe('The [name] field is required.')

    const w = Validator.make({}, { name: 'required' }).setImplicitAttributesFormatter((a) => `<${a}>`)

    expect(w.errors().first('name')).toBe('The <name> field is required.')
  })
})

describe('locales', () => {
  test('addMessages and setLocale on the factory', () => {
    Validator.addMessages('es', es)
    Validator.setLocale('es')

    expect(Validator.getLocale()).toBe('es')
    expect(Validator.make({}, { nombre: 'required' }).errors().first('nombre')).toBe(
      'El campo nombre es obligatorio.',
    )
  })

  test('setLocale on an instance', () => {
    Validator.addMessages('es', es)

    const v = Validator.make({}, { nombre: 'required' }).setLocale('es')

    expect(v.getLocale()).toBe('es')
    expect(v.errors().first('nombre')).toBe('El campo nombre es obligatorio.')
    expect(Validator.make({}, { name: 'required' }).getLocale()).toBe('en')
  })

  test('falls back to English and setFallbackLocale(null)', () => {
    Validator.addMessages('xx', { required: 'XX :attribute' })
    Validator.setLocale('xx')

    expect(Validator.make({}, { a: 'required' }).errors().first('a')).toBe('XX a')
    expect(Validator.make({ a: 'x' }, { a: 'integer' }).errors().first('a')).toBe('The a field must be an integer.')

    Validator.setFallbackLocale(null)

    expect(Validator.make({ a: 'x' }, { a: 'integer' }).errors().first('a')).toBe('validation.integer')
  })

  test('every locale file has a required line', async () => {
    const dir = join(__dirname, '..', 'src', 'lang')
    const files = readdirSync(dir).filter((file) => file.endsWith('.ts'))

    expect(files.length).toBeGreaterThan(100)

    for (const file of files) {
      const lines = (await import(join(dir, file))).default

      expect(typeof lines.required, file).toBe('string')
    }
  })

  test('custom translator', () => {
    const translator: Translator = {
      get: (key) => (key === 'validation.required' ? 'Custom :attribute' : key),
    }

    Validator.setTranslator(translator)

    expect(Validator.getTranslator()).toBe(translator)
    expect(Validator.getLocale()).toBe('en')
    expect(Validator.make({}, { a: 'required' }).errors().first('a')).toBe('Custom a')
    expect(() => Validator.addMessages('es', es)).toThrow(/built-in translator/)
    // setFallbackLocale and setLocale do nothing harmful on foreign translators
    Validator.setFallbackLocale('en')
    Validator.setLocale('fr')
  })

  test('factory options', () => {
    const factory = new Factory({ locale: 'es', fallbackLocale: 'en', messages: { es } })

    expect(factory.getLocale()).toBe('es')
    expect(factory.make({}, { a: 'required' }).errors().first('a')).toBe('El campo a es obligatorio.')

    let locale = 'en'
    const translator: Translator = {
      get: (key) => key,
      getLocale: () => locale,
      setLocale: (value) => (locale = value),
    }
    const custom = new Factory({ translator, locale: 'de' })

    expect(custom.getLocale()).toBe('de')
    expect(custom.getTranslator()).toBe(translator)

    const other = new Factory({ translator: new ArrayTranslator('en') })

    expect(other.getLocale()).toBe('en')
  })
})
