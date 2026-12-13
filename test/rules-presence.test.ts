import { Validator } from '../src'

type Data = Record<string, unknown>

function passes(data: Data, rules: Record<string, unknown>): boolean {
  return Validator.make(data, rules as never).passes()
}

function first(data: Data, rules: Record<string, unknown>, key: string): string {
  const validation = Validator.make(data, rules as never)

  validation.passes()

  return validation.errors().first(key)
}

describe('required', () => {
  it('fails for missing, null, undefined, blank strings and empty collections', () => {
    expect(passes({}, { name: 'required' })).toBe(false)
    expect(passes({ name: null }, { name: 'required' })).toBe(false)
    expect(passes({ name: undefined }, { name: 'required' })).toBe(false)
    expect(passes({ name: '' }, { name: 'required' })).toBe(false)
    expect(passes({ name: '  \t\n' }, { name: 'required' })).toBe(false)
    expect(passes({ name: [] }, { name: 'required' })).toBe(false)
    expect(passes({ name: {} }, { name: 'required' })).toBe(false)
  })

  it('passes for any other value', () => {
    expect(passes({ name: 'a' }, { name: 'required' })).toBe(true)
    expect(passes({ name: 0 }, { name: 'required' })).toBe(true)
    expect(passes({ name: false }, { name: 'required' })).toBe(true)
    expect(passes({ name: [1] }, { name: 'required' })).toBe(true)
    expect(passes({ name: { a: 1 } }, { name: 'required' })).toBe(true)
    expect(passes({ name: new Date() }, { name: 'required' })).toBe(true)
  })

  it('uses the Laravel message', () => {
    expect(first({}, { first_name: 'required' }, 'first_name')).toBe('The first name field is required.')
  })
})

describe('filled', () => {
  it('only checks present values', () => {
    expect(passes({}, { name: 'filled' })).toBe(true)
    expect(passes({ name: '' }, { name: 'filled' })).toBe(false)
    expect(passes({ name: null }, { name: 'filled' })).toBe(false)
    expect(passes({ name: 'x' }, { name: 'filled' })).toBe(true)
    expect(first({ name: '' }, { name: 'filled' }, 'name')).toBe('The name field must have a value.')
  })
})

describe('present', () => {
  it('requires the key, even when empty', () => {
    expect(passes({}, { name: 'present' })).toBe(false)
    expect(passes({ name: '' }, { name: 'present' })).toBe(true)
    expect(passes({ name: null }, { name: 'present' })).toBe(true)
    expect(first({}, { name: 'present' }, 'name')).toBe('The name field must be present.')
  })

  it('present_if', () => {
    const rules = { name: 'present_if:type,person' }

    expect(passes({ type: 'person' }, rules)).toBe(false)
    expect(passes({ type: 'person', name: '' }, rules)).toBe(true)
    expect(passes({ type: 'company' }, rules)).toBe(true)
    expect(first({ type: 'person' }, rules, 'name')).toBe('The name field must be present when type is person.')
  })

  it('present_unless', () => {
    const rules = { name: 'present_unless:type,company' }

    expect(passes({ type: 'person' }, rules)).toBe(false)
    expect(passes({ type: 'company' }, rules)).toBe(true)
    expect(passes({ type: 'person', name: null }, rules)).toBe(true)
    expect(first({ type: 'person' }, rules, 'name')).toBe('The name field must be present unless type is company.')
  })

  it('present_with', () => {
    const rules = { name: 'present_with:a,b' }

    expect(passes({}, rules)).toBe(true)
    expect(passes({ b: 1 }, rules)).toBe(false)
    expect(passes({ b: 1, name: '' }, rules)).toBe(true)
    expect(first({ a: 1 }, rules, 'name')).toBe('The name field must be present when a / b is present.')
  })

  it('present_with_all', () => {
    const rules = { name: 'present_with_all:a,b' }

    expect(passes({ a: 1 }, rules)).toBe(true)
    expect(passes({ a: 1, b: 2 }, rules)).toBe(false)
    expect(passes({ a: 1, b: 2, name: null }, rules)).toBe(true)
    expect(first({ a: 1, b: 2 }, rules, 'name')).toBe('The name field must be present when a / b are present.')
  })
})

describe('missing', () => {
  it('missing', () => {
    expect(passes({}, { name: 'missing' })).toBe(true)
    expect(passes({ name: '' }, { name: 'missing' })).toBe(false)
    expect(passes({ name: null }, { name: 'missing' })).toBe(false)
    expect(first({ name: 'x' }, { name: 'missing' }, 'name')).toBe('The name field must be missing.')
  })

  it('missing_if', () => {
    const rules = { name: 'missing_if:type,company' }

    expect(passes({ type: 'company', name: 'x' }, rules)).toBe(false)
    expect(passes({ type: 'company' }, rules)).toBe(true)
    expect(passes({ type: 'person', name: 'x' }, rules)).toBe(true)
    expect(first({ type: 'company', name: 'x' }, rules, 'name')).toBe(
      'The name field must be missing when type is company.',
    )
  })

  it('missing_unless', () => {
    const rules = { name: 'missing_unless:type,person' }

    expect(passes({ type: 'company', name: 'x' }, rules)).toBe(false)
    expect(passes({ type: 'person', name: 'x' }, rules)).toBe(true)
    expect(passes({ type: 'company' }, rules)).toBe(true)
    expect(first({ type: 'company', name: 'x' }, rules, 'name')).toBe(
      'The name field must be missing unless type is person.',
    )
  })

  it('missing_with', () => {
    const rules = { name: 'missing_with:a,b' }

    expect(passes({ name: 1 }, rules)).toBe(true)
    expect(passes({ a: 1, name: 1 }, rules)).toBe(false)
    expect(passes({ a: 1 }, rules)).toBe(true)
    expect(first({ b: 1, name: 1 }, rules, 'name')).toBe('The name field must be missing when a / b is present.')
  })

  it('missing_with_all', () => {
    const rules = { name: 'missing_with_all:a,b' }

    expect(passes({ a: 1, name: 1 }, rules)).toBe(true)
    expect(passes({ a: 1, b: 1, name: 1 }, rules)).toBe(false)
    expect(passes({ a: 1, b: 1 }, rules)).toBe(true)
    expect(first({ a: 1, b: 1, name: 1 }, rules, 'name')).toBe(
      'The name field must be missing when a / b are present.',
    )
  })
})

describe('required_if', () => {
  it('requires the field when the other field has one of the values', () => {
    const rules = { reason: 'required_if:status,rejected,cancelled' }

    expect(passes({ status: 'rejected' }, rules)).toBe(false)
    expect(passes({ status: 'cancelled' }, rules)).toBe(false)
    expect(passes({ status: 'approved' }, rules)).toBe(true)
    expect(passes({ status: 'rejected', reason: 'spam' }, rules)).toBe(true)
  })

  it('does not apply when the other field is missing', () => {
    expect(passes({}, { reason: 'required_if:status,rejected' })).toBe(true)
  })

  it('shows the other field and its current value', () => {
    expect(first({ status: 'rejected' }, { reason: 'required_if:status,rejected' }, 'reason')).toBe(
      'The reason field is required when status is rejected.',
    )
  })

  it('compares numbers loosely (#469, #323)', () => {
    expect(passes({ type: 1 }, { name: 'required_if:type,1' })).toBe(false)
    expect(passes({ type: '1' }, { name: 'required_if:type,1' })).toBe(false)
    expect(passes({ type: 0 }, { name: 'required_if:type,0' })).toBe(false)
    expect(passes({ type: 2 }, { name: 'required_if:type,1' })).toBe(true)
    expect(passes({ type: 1.5 }, { name: 'required_if:type,1.50' })).toBe(false)
  })

  it('compares booleans strictly (#285, #211)', () => {
    expect(passes({ agree: true }, { name: 'required_if:agree,true' })).toBe(false)
    expect(passes({ agree: false }, { name: 'required_if:agree,true' })).toBe(true)
    expect(passes({ agree: false }, { name: 'required_if:agree,false' })).toBe(false)
    expect(passes({ agree: true }, { name: 'required_if:agree,1' })).toBe(true)
    expect(first({ agree: true }, { name: 'required_if:agree,true' }, 'name')).toBe(
      'The name field is required when agree is true.',
    )
  })

  it('converts true/false when the other field has the boolean rule', () => {
    const rules = { agree: 'boolean', name: 'required_if:agree,true' }

    // 'true' becomes true, and PHP's loose '1' == true matches it
    expect(passes({ agree: '1' }, rules)).toBe(false)
    expect(passes({ agree: '0' }, rules)).toBe(true)
    expect(passes({ agree: true }, rules)).toBe(false)
  })

  it('matches null', () => {
    expect(passes({ type: null }, { name: 'required_if:type,null' })).toBe(false)
    expect(first({ type: null }, { name: 'required_if:type,null' }, 'name')).toBe(
      'The name field is required when type is empty.',
    )
  })

  it('does not run other rules after it fails (#431, #434)', () => {
    const validation = Validator.make(
      { isSignatory: true, age: '' },
      { age: 'required_if:isSignatory,true|between:18,99' },
    )

    expect(validation.passes()).toBe(false)
    expect(validation.errors().get('age')).toEqual(['The age field is required when is signatory is true.'])
  })

  it('skips the following rules when the condition is not met and the value is empty (#431)', () => {
    expect(passes({ isSignatory: false, age: '' }, { age: 'required_if:isSignatory,true|between:18,99' })).toBe(true)
  })
})

describe('required_unless', () => {
  it('requires the field unless the other field has one of the values', () => {
    const rules = { name: 'required_unless:type,company,ngo' }

    expect(passes({ type: 'person' }, rules)).toBe(false)
    expect(passes({ type: 'company' }, rules)).toBe(true)
    expect(passes({ type: 'ngo' }, rules)).toBe(true)
    expect(passes({}, rules)).toBe(false)
    expect(first({ type: 'person' }, rules, 'name')).toBe(
      'The name field is required unless type is in company, ngo.',
    )
  })

  it('matches null when the other field is missing', () => {
    expect(passes({}, { name: 'required_unless:type,null' })).toBe(true)
  })
})

describe('required_if_accepted / required_if_declined', () => {
  it('required_if_accepted', () => {
    const rules = { name: 'required_if_accepted:terms' }

    expect(passes({ terms: 'yes' }, rules)).toBe(false)
    expect(passes({ terms: true }, rules)).toBe(false)
    expect(passes({ terms: 'no' }, rules)).toBe(true)
    expect(passes({}, rules)).toBe(true)
    expect(first({ terms: 'on' }, rules, 'name')).toBe('The name field is required when terms is accepted.')
  })

  it('required_if_declined', () => {
    const rules = { reason: 'required_if_declined:terms' }

    expect(passes({ terms: 'no' }, rules)).toBe(false)
    expect(passes({ terms: false }, rules)).toBe(false)
    expect(passes({ terms: 'yes' }, rules)).toBe(true)
    expect(first({ terms: 'off' }, rules, 'reason')).toBe('The reason field is required when terms is declined.')
  })
})

describe('required_with / required_with_all / required_without / required_without_all', () => {
  it('required_with', () => {
    const rules = { name: 'required_with:a,b' }

    expect(passes({}, rules)).toBe(true)
    expect(passes({ a: 1 }, rules)).toBe(false)
    expect(passes({ a: '' }, rules)).toBe(true)
    expect(passes({ a: 1, name: 'x' }, rules)).toBe(true)
    expect(first({ a: 1 }, rules, 'name')).toBe('The name field is required when a / b is present.')
  })

  it('required_with_all', () => {
    const rules = { name: 'required_with_all:a,b' }

    expect(passes({ a: 1 }, rules)).toBe(true)
    expect(passes({ a: 1, b: 1 }, rules)).toBe(false)
    expect(first({ a: 1, b: 1 }, rules, 'name')).toBe('The name field is required when a / b are present.')
  })

  it('required_without', () => {
    const rules = { email: 'required_without:phone' }

    expect(passes({}, rules)).toBe(false)
    expect(passes({ phone: '123' }, rules)).toBe(true)
    expect(passes({ email: 'a@b.co' }, rules)).toBe(true)
    expect(first({}, rules, 'email')).toBe('The email field is required when phone is not present.')
  })

  it('required_without treats an empty array as missing (#470)', () => {
    expect(passes({ phones: [] }, { email: 'required_without:phones' })).toBe(false)
    expect(passes({ phones: ['1'] }, { email: 'required_without:phones' })).toBe(true)
  })

  it('required_without_all', () => {
    const rules = { email: 'required_without_all:phone,fax' }

    expect(passes({}, rules)).toBe(false)
    expect(passes({ fax: '1' }, rules)).toBe(true)
    expect(first({}, rules, 'email')).toBe('The email field is required when none of phone / fax are present.')
  })
})

describe('required_array_keys', () => {
  it('requires the keys', () => {
    const rules = { user: 'required_array_keys:name,email' }

    expect(passes({ user: { name: 'a', email: 'b' } }, rules)).toBe(true)
    expect(passes({ user: { name: 'a' } }, rules)).toBe(false)
    expect(passes({ user: 'text' }, rules)).toBe(false)
    expect(passes({ user: ['a', 'b'] }, { user: 'required_array_keys:0,1' })).toBe(true)
    expect(first({ user: { name: 'a' } }, rules, 'user')).toBe(
      'The user field must contain entries for: name, email.',
    )
  })
})

describe('prohibited', () => {
  it('prohibited', () => {
    expect(passes({}, { name: 'prohibited' })).toBe(true)
    expect(passes({ name: '' }, { name: 'prohibited' })).toBe(true)
    expect(passes({ name: [] }, { name: 'prohibited' })).toBe(true)
    expect(passes({ name: 'x' }, { name: 'prohibited' })).toBe(false)
    expect(first({ name: 'x' }, { name: 'prohibited' }, 'name')).toBe('The name field is prohibited.')
  })

  it('prohibited_if', () => {
    const rules = { name: 'prohibited_if:type,company' }

    expect(passes({ type: 'company', name: 'x' }, rules)).toBe(false)
    expect(passes({ type: 'person', name: 'x' }, rules)).toBe(true)
    expect(first({ type: 'company', name: 'x' }, rules, 'name')).toBe(
      'The name field is prohibited when type is company.',
    )
  })

  it('prohibited_unless', () => {
    const rules = { name: 'prohibited_unless:type,person,admin' }

    expect(passes({ type: 'company', name: 'x' }, rules)).toBe(false)
    expect(passes({ type: 'admin', name: 'x' }, rules)).toBe(true)
    expect(first({ type: 'company', name: 'x' }, rules, 'name')).toBe(
      'The name field is prohibited unless type is in person, admin.',
    )
  })

  it('prohibited_if_accepted / prohibited_if_declined', () => {
    expect(passes({ terms: 'yes', name: 'x' }, { name: 'prohibited_if_accepted:terms' })).toBe(false)
    expect(passes({ terms: 'no', name: 'x' }, { name: 'prohibited_if_accepted:terms' })).toBe(true)
    expect(passes({ terms: 'no', name: 'x' }, { name: 'prohibited_if_declined:terms' })).toBe(false)
    expect(passes({ terms: 'yes', name: 'x' }, { name: 'prohibited_if_declined:terms' })).toBe(true)
    expect(first({ terms: 1, name: 'x' }, { name: 'prohibited_if_accepted:terms' }, 'name')).toBe(
      'The name field is prohibited when terms is accepted.',
    )
    expect(first({ terms: 0, name: 'x' }, { name: 'prohibited_if_declined:terms' }, 'name')).toBe(
      'The name field is prohibited when terms is declined.',
    )
  })

  it('prohibits', () => {
    const rules = { email: 'prohibits:phone,fax' }

    expect(passes({ email: 'a@b.co', phone: '1' }, rules)).toBe(false)
    expect(passes({ email: 'a@b.co', phone: '' }, rules)).toBe(true)
    expect(passes({ phone: '1' }, rules)).toBe(true)
    expect(first({ email: 'a@b.co', fax: '1' }, rules, 'email')).toBe(
      'The email field prohibits phone / fax from being present.',
    )
  })
})

describe('accepted / declined', () => {
  it('accepted', () => {
    for (const value of ['yes', 'on', '1', 1, true, 'true']) {
      expect(passes({ terms: value }, { terms: 'accepted' })).toBe(true)
    }

    for (const value of ['no', 0, false, 'false', 'y', '']) {
      expect(passes({ terms: value }, { terms: 'accepted' })).toBe(false)
    }

    expect(passes({}, { terms: 'accepted' })).toBe(false)
    expect(first({}, { terms: 'accepted' }, 'terms')).toBe('The terms field must be accepted.')
  })

  it('accepted_if', () => {
    const rules = { terms: 'accepted_if:role,admin' }

    expect(passes({ role: 'admin' }, rules)).toBe(false)
    expect(passes({ role: 'admin', terms: 'yes' }, rules)).toBe(true)
    expect(passes({ role: 'user' }, rules)).toBe(true)
    expect(first({ role: 'admin' }, rules, 'terms')).toBe('The terms field must be accepted when role is admin.')
  })

  it('declined', () => {
    for (const value of ['no', 'off', '0', 0, false, 'false']) {
      expect(passes({ ads: value }, { ads: 'declined' })).toBe(true)
    }

    expect(passes({ ads: 'yes' }, { ads: 'declined' })).toBe(false)
    expect(passes({}, { ads: 'declined' })).toBe(false)
    expect(first({ ads: 'yes' }, { ads: 'declined' }, 'ads')).toBe('The ads field must be declined.')
  })

  it('declined_if', () => {
    const rules = { ads: 'declined_if:age,12' }

    expect(passes({ age: 12, ads: 'yes' }, rules)).toBe(false)
    expect(passes({ age: '12', ads: 'no' }, rules)).toBe(true)
    expect(passes({ age: 30, ads: 'yes' }, rules)).toBe(true)
    expect(first({ age: 12, ads: 'yes' }, rules, 'ads')).toBe('The ads field must be declined when age is 12.')
  })
})

describe('exclude rules', () => {
  it('exclude always removes the attribute from the validated data', () => {
    const validation = Validator.make({ a: 1, b: 2 }, { a: 'exclude', b: 'required' })

    expect(validation.passes()).toBe(true)
    expect(validation.validated()).toEqual({ b: 2 })
  })

  it('exclude_if skips the remaining rules', () => {
    const rules = { type: 'required', name: 'exclude_if:type,company|required|string' }
    const excluded = Validator.make({ type: 'company', name: 5 }, rules)

    expect(excluded.passes()).toBe(true)
    expect(excluded.validated()).toEqual({ type: 'company' })

    const kept = Validator.make({ type: 'person', name: 'Ana' }, rules)

    expect(kept.passes()).toBe(true)
    expect(kept.validated()).toEqual({ type: 'person', name: 'Ana' })
    expect(passes({ type: 'person' }, rules)).toBe(false)
  })

  it('exclude_unless', () => {
    const rules = { name: 'exclude_unless:type,person|required' }

    expect(Validator.make({ type: 'company' }, rules).validated()).toEqual({})
    expect(passes({ type: 'person' }, rules)).toBe(false)
  })

  it('exclude_with and exclude_without', () => {
    expect(Validator.make({ a: 1, b: 2 }, { a: 'exclude_with:b' }).validated()).toEqual({})
    expect(Validator.make({ a: 1 }, { a: 'exclude_with:b' }).validated()).toEqual({ a: 1 })
    expect(Validator.make({ a: 1 }, { a: 'exclude_without:b' }).validated()).toEqual({})
    expect(Validator.make({ a: 1, b: 2 }, { a: 'exclude_without:b', b: 'required' }).validated()).toEqual({ a: 1, b: 2 })
  })

  it('excludes nested attributes of an excluded attribute', () => {
    const validation = Validator.make(
      { user: { name: 'x', age: 'bad' } },
      { user: 'exclude', 'user.age': 'integer' },
    )

    expect(validation.passes()).toBe(true)
    expect(validation.validated()).toEqual({})
  })
})

describe('nullable', () => {
  it('skips the other rules when the value is null', () => {
    expect(passes({ age: null }, { age: 'nullable|integer|min:18' })).toBe(true)
    expect(passes({ age: null }, { age: 'integer' })).toBe(false)
    expect(passes({ age: 10 }, { age: 'nullable|integer|min:18' })).toBe(false)
  })

  it('does not skip implicit rules', () => {
    expect(passes({ age: null }, { age: 'nullable|required' })).toBe(false)
  })
})

describe('sometimes', () => {
  it('only validates when the attribute is present', () => {
    expect(passes({}, { email: 'sometimes|required|email' })).toBe(true)
    expect(passes({ email: '' }, { email: 'sometimes|required|email' })).toBe(false)
    expect(passes({ email: 'bad' }, { email: 'sometimes|required|email' })).toBe(false)
  })
})

describe('bail and stopping', () => {
  it('without bail every rule runs', () => {
    const validation = Validator.make({ code: 'ab' }, { code: 'integer|min:5' })

    validation.passes()
    expect(validation.errors().get('code')).toHaveLength(2)
  })

  it('bail stops at the first failure of the attribute', () => {
    const validation = Validator.make({ code: 'ab' }, { code: 'bail|integer|min:5' })

    validation.passes()
    expect(validation.errors().get('code')).toEqual(['The code field must be an integer.'])
  })

  it('stops after an implicit rule fails', () => {
    const validation = Validator.make({}, { name: 'required|string|min:3' })

    validation.passes()
    expect(validation.errors().get('name')).toEqual(['The name field is required.'])
  })
})

describe('empty values', () => {
  it('skips non implicit rules on empty strings (#242)', () => {
    expect(passes({ name: '' }, { name: 'min:3' })).toBe(true)
    expect(passes({ name: '   ' }, { name: 'email' })).toBe(true)
  })

  it('validates empty arrays (#355)', () => {
    expect(passes({ tags: [] }, { tags: 'array|min:1' })).toBe(false)
    expect(first({ tags: [] }, { tags: 'array|min:1' }, 'tags')).toBe('The tags field must have at least 1 items.')
  })

  it('boolean ignores an empty string but fails on other values (#181)', () => {
    expect(passes({ active: '' }, { active: 'boolean' })).toBe(true)
    expect(passes({ active: '' }, { active: 'required|boolean' })).toBe(false)
    expect(passes({ active: 'yes' }, { active: 'boolean' })).toBe(false)
    expect(passes({}, { active: 'boolean' })).toBe(true)
  })
})

describe('missing parameters', () => {
  it.each([
    ['required_if:a'],
    ['required_unless:a'],
    ['present_if:a'],
    ['missing_if:a'],
    ['prohibited_if:a'],
    ['accepted_if:a'],
    ['declined_if:a'],
    ['exclude_if:a'],
    ['required_if_accepted'],
    ['required_if_declined'],
    ['prohibited_if_accepted'],
    ['prohibited_if_declined'],
    ['exclude_with'],
    ['exclude_without'],
  ])('%s throws', (rule) => {
    expect(() => passes({ a: 1, name: 'x' }, { name: rule })).toThrow(/requires at least \d parameters/)
  })
})
