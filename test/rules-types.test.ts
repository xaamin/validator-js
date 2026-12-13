import { Validator } from '../src'

function passes(value: unknown, rules: unknown, extra: Record<string, unknown> = {}): boolean {
  return Validator.make({ field: value, ...extra }, { field: rules as string }).passes()
}

function message(value: unknown, rules: unknown, extra: Record<string, unknown> = {}): string {
  return Validator.make({ field: value, ...extra }, { field: rules as string }).errors().first('field')
}

function file(sizeKb: number, name = 'a.txt', type = 'text/plain'): File {
  return new File(['x'.repeat(sizeKb * 1024)], name, { type })
}

beforeEach(() => Validator.reset())

describe('string', () => {
  it('accepts strings only', () => {
    expect(passes('abc', 'string')).toBe(true)
    expect(passes('', 'string')).toBe(true) // empty is skipped
    expect(passes(12, 'string')).toBe(false)
    expect(passes(['a'], 'string')).toBe(false)
    expect(passes(null, 'string')).toBe(false)
    expect(passes(null, 'nullable|string')).toBe(true)
  })
})

describe('numeric', () => {
  it('follows is_numeric', () => {
    for (const value of [1, 1.5, -3, '12', ' 12', '12 ', '+1.5', '-.5', '1e3', '1.', '0x']) {
      expect(passes(value, 'numeric'), String(value)).toBe(value !== '0x')
    }
    expect(passes('abc', 'numeric')).toBe(false)
    expect(passes(true, 'numeric')).toBe(false)
    expect(passes(NaN, 'numeric')).toBe(false)
    expect(passes(Infinity, 'numeric')).toBe(false)
    expect(passes(10n, 'numeric')).toBe(true)
  })

  it('strict only accepts numbers', () => {
    expect(passes(5, 'numeric:strict')).toBe(true)
    expect(passes('5', 'numeric:strict')).toBe(false)
    expect(passes(NaN, 'numeric:strict')).toBe(false)
  })
})

describe('integer', () => {
  it('follows FILTER_VALIDATE_INT', () => {
    expect(passes(5, 'integer')).toBe(true)
    expect(passes(5.5, 'integer')).toBe(false)
    expect(passes('5', 'integer')).toBe(true)
    expect(passes(' -5 ', 'integer')).toBe(true)
    expect(passes('+5', 'integer')).toBe(true)
    expect(passes('0', 'integer')).toBe(true)
    expect(passes('05', 'integer')).toBe(false)
    expect(passes('5.0', 'integer')).toBe(false)
    expect(passes('9223372036854775807', 'integer')).toBe(true)
    expect(passes('9223372036854775808', 'integer')).toBe(false)
    expect(passes('-9223372036854775808', 'integer')).toBe(true)
    expect(passes('-9223372036854775809', 'integer')).toBe(false)
    expect(passes(true, 'integer')).toBe(false)
    expect(passes('int', 'int')).toBe(false) // alias
  })

  it('strict only accepts integer numbers', () => {
    expect(passes(5, 'integer:strict')).toBe(true)
    expect(passes('5', 'integer:strict')).toBe(false)
  })
})

describe('boolean', () => {
  it('accepts true, false, 0, 1, "0", "1"', () => {
    for (const value of [true, false, 0, 1, '0', '1']) expect(passes(value, 'boolean')).toBe(true)
    expect(passes('true', 'boolean')).toBe(false)
    expect(passes('false', 'boolean')).toBe(false)
    expect(passes(2, 'bool')).toBe(false)
  })

  it('strict only accepts booleans', () => {
    expect(passes(true, 'boolean:strict')).toBe(true)
    expect(passes(1, 'boolean:strict')).toBe(false)
  })
})

describe('array and list', () => {
  it('accepts arrays and plain objects', () => {
    expect(passes([1, 2], 'array')).toBe(true)
    expect(passes({ a: 1 }, 'array')).toBe(true)
    expect(passes([], 'array')).toBe(true)
    expect(passes('a', 'array')).toBe(false)
    expect(passes(new Date(), 'array')).toBe(false)
  })

  it('limits the keys', () => {
    expect(passes({ a: 1, b: 2 }, 'array:a,b,c')).toBe(true)
    expect(passes({ a: 1, d: 2 }, 'array:a,b,c')).toBe(false)
    expect(passes(['x'], 'array:0')).toBe(true)
  })

  it('list only accepts arrays', () => {
    expect(passes([1], 'list')).toBe(true)
    expect(passes({ 0: 1 }, 'list')).toBe(false)
  })
})

describe('json', () => {
  it('accepts valid JSON strings', () => {
    expect(passes('{"a":1}', 'json')).toBe(true)
    expect(passes('1', 'json')).toBe(true)
    expect(passes('{a:1}', 'json')).toBe(false)
    expect(passes({ a: 1 }, 'json')).toBe(false)
  })
})

describe('decimal', () => {
  it('checks decimal places', () => {
    expect(passes('1.25', 'decimal:2')).toBe(true)
    expect(passes('1.2', 'decimal:2')).toBe(false)
    expect(passes('1', 'decimal:0')).toBe(true)
    expect(passes(1.5, 'decimal:1')).toBe(true)
    expect(passes('1.2', 'decimal:1,3')).toBe(true)
    expect(passes('1.2345', 'decimal:1,3')).toBe(false)
    expect(passes('abc', 'decimal:2')).toBe(false)
    expect(passes('1e3', 'decimal:0')).toBe(false)
  })

  it('requires a parameter', () => {
    expect(() => passes('1', 'decimal')).toThrow('requires at least 1 parameters')
  })

  it('replaces :decimal', () => {
    expect(message('1.2', 'decimal:2')).toBe('The field field must have 2 decimal places.')
    expect(message('1', 'decimal:2,4')).toBe('The field field must have 2-4 decimal places.')
  })
})

describe('size rules', () => {
  it('measure strings in code points', () => {
    expect(passes('ñandú', 'size:5')).toBe(true)
    expect(passes('😀😀', 'size:2')).toBe(true)
    expect(passes('abc', 'min:3')).toBe(true)
    expect(passes('ab', 'min:3')).toBe(false)
    expect(passes('abcd', 'max:3')).toBe(false)
    expect(passes('abc', 'between:2,4')).toBe(true)
    expect(passes('a', 'between:2,4')).toBe(false)
  })

  it('compare numbers by value', () => {
    expect(passes(20, 'min:18')).toBe(true)
    expect(passes(10, 'min:18')).toBe(false)
    expect(passes(5, 'size:5')).toBe(true)
  })

  it('numeric strings are values only with a numeric rule', () => {
    expect(passes('20', 'numeric|min:18')).toBe(true)
    expect(passes('20', 'integer|max:18')).toBe(false)
    expect(passes('20', 'min:18')).toBe(false) // length 2
    expect(passes('1.5', 'decimal:1|between:1,2')).toBe(true)
  })

  it('count arrays and objects (#355)', () => {
    expect(passes([], 'array|min:1')).toBe(false)
    expect(passes([1, 2], 'array|min:1|max:2')).toBe(true)
    expect(passes({ a: 1, b: 2, c: 3 }, 'max:2')).toBe(false)
  })

  it('measure files in kilobytes', () => {
    expect(passes(file(2), 'file|max:3')).toBe(true)
    expect(passes(file(4), 'file|max:3')).toBe(false)
    expect(passes(file(4), 'size:4')).toBe(true)
  })

  it('require parameters', () => {
    expect(() => passes('a', 'size')).toThrow()
    expect(() => passes('a', 'between:1')).toThrow()
    expect(() => passes('a', 'min')).toThrow()
    expect(() => passes('a', 'max')).toThrow()
  })

  it('pick the message for the type (#457)', () => {
    expect(message(5, 'min:10')).toBe('The field field must be at least 10.')
    expect(message('abc', 'min:10')).toBe('The field field must be at least 10 characters.')
    expect(message([1], 'array|min:2')).toBe('The field field must have at least 2 items.')
    expect(message([1, 2, 3], 'max:2')).toBe('The field field must not have more than 2 items.')
    expect(message(file(4), 'file|max:3')).toBe('The field field must not be greater than 3 kilobytes.')
    expect(message('abc', 'between:5,6')).toBe('The field field must be between 5 and 6 characters.')
    expect(message('abc', 'size:5')).toBe('The field field must be 5 characters.')
  })
})

describe('gt, gte, lt, lte', () => {
  it('compare with a literal number', () => {
    expect(passes(5, 'gt:4')).toBe(true)
    expect(passes(4, 'gt:4')).toBe(false)
    expect(passes(4, 'gte:4')).toBe(true)
    expect(passes('3', 'lt:4')).toBe(true)
    expect(passes(4, 'lte:4')).toBe(true)
    expect(passes(5, 'lte:4')).toBe(false)
  })

  it('fail for non numeric values against a literal', () => {
    expect(passes('abcde', 'gt:4')).toBe(false)
  })

  it('compare with another field', () => {
    expect(passes(5, 'gt:other', { other: 3 })).toBe(true)
    expect(passes('5', 'gt:other', { other: '3' })).toBe(true)
    expect(passes('abc', 'gt:other', { other: 'ab' })).toBe(true)
    expect(passes([1], 'lt:other', { other: [1, 2] })).toBe(true)
    expect(passes([1, 2], 'gte:other', { other: [1, 2] })).toBe(true)
    expect(passes('abc', 'lte:other', { other: 'ab' })).toBe(false)
  })

  it('fail when the types differ', () => {
    expect(passes('abc', 'gt:other', { other: [1] })).toBe(false)
  })

  it('fail when the other field is missing and the parameter is not numeric', () => {
    expect(passes(5, 'gt:missing')).toBe(false)
  })

  it('replace :value with the size of the other field or the literal', () => {
    expect(message(1, 'gt:4')).toBe('The field field must be greater than 4.')
    expect(message('a', 'gt:other', { other: 'abc' })).toBe('The field field must be greater than 3 characters.')
    expect(message([1], 'array|gte:other', { other: [1, 2] })).toBe('The field field must have 2 items or more.')
  })

  it('require a parameter', () => {
    expect(() => passes(1, 'gt')).toThrow()
  })
})

describe('digits rules', () => {
  it('digits counts digits only (#322)', () => {
    expect(passes('1234', 'digits:4')).toBe(true)
    expect(passes(1234, 'digits:4')).toBe(true)
    expect(passes('12 34', 'digits:5')).toBe(false)
    expect(passes(' 123', 'digits:4')).toBe(false)
    expect(passes('12.3', 'digits:4')).toBe(false)
    expect(passes('123', 'digits:4')).toBe(false)
    expect(passes(['1'], 'digits:1')).toBe(false)
    expect(message('1', 'digits:4')).toBe('The field field must be 4 digits.')
  })

  it('digits_between (#321)', () => {
    expect(passes('123', 'digits_between:2,4')).toBe(true)
    expect(passes('1', 'digits_between:2,4')).toBe(false)
    expect(passes('1 2', 'digits_between:2,4')).toBe(false)
    expect(message('1', 'digits_between:2,4')).toBe('The field field must be between 2 and 4 digits.')
  })

  it('min_digits and max_digits', () => {
    expect(passes('123', 'min_digits:3')).toBe(true)
    expect(passes('12', 'min_digits:3')).toBe(false)
    expect(passes('123', 'max_digits:3')).toBe(true)
    expect(passes('1234', 'max_digits:3')).toBe(false)
    expect(passes('12a', 'max_digits:3')).toBe(false)
    expect(message('12', 'min_digits:3')).toBe('The field field must have at least 3 digits.')
    expect(message('1234', 'max_digits:3')).toBe('The field field must not have more than 3 digits.')
  })

  it('require parameters', () => {
    expect(() => passes('1', 'digits')).toThrow()
    expect(() => passes('1', 'digits_between:1')).toThrow()
    expect(() => passes('1', 'min_digits')).toThrow()
    expect(() => passes('1', 'max_digits')).toThrow()
  })
})

describe('multiple_of', () => {
  it('uses exact decimals', () => {
    expect(passes(0.3, 'multiple_of:0.1')).toBe(true)
    expect(passes('10', 'multiple_of:5')).toBe(true)
    expect(passes('-10', 'multiple_of:5')).toBe(true)
    expect(passes('+10', 'multiple_of:5')).toBe(true)
    expect(passes(7, 'multiple_of:5')).toBe(false)
    expect(passes(0, 'multiple_of:5')).toBe(true)
    expect(passes(0, 'multiple_of:0')).toBe(false)
    expect(passes(5, 'multiple_of:0')).toBe(false)
    expect(passes('1e3', 'multiple_of:10')).toBe(true)
    expect(passes('.5', 'multiple_of:0.25')).toBe(true)
    expect(passes('abc', 'multiple_of:5')).toBe(false)
    expect(passes(5, 'multiple_of:abc')).toBe(false)
    expect(message(7, 'multiple_of:5')).toBe('The field field must be a multiple of 5.')
    expect(() => passes(5, 'multiple_of')).toThrow()
  })
})

describe('alpha rules', () => {
  it('alpha accepts unicode letters (#195)', () => {
    expect(passes('José', 'alpha')).toBe(true)
    expect(passes('日本語', 'alpha')).toBe(true)
    expect(passes('abc1', 'alpha')).toBe(false)
    expect(passes(123, 'alpha')).toBe(false)
    expect(passes('José', 'alpha:ascii')).toBe(false)
    expect(passes('Jose', 'alpha:ascii')).toBe(true)
  })

  it('alpha_dash', () => {
    expect(passes('josé_1-a', 'alpha_dash')).toBe(true)
    expect(passes(123, 'alpha_dash')).toBe(true)
    expect(passes('a b', 'alpha_dash')).toBe(false)
    expect(passes('josé', 'alpha_dash:ascii')).toBe(false)
    expect(passes('jose_1-a', 'alpha_dash:ascii')).toBe(true)
    expect(passes(['a'], 'alpha_dash')).toBe(false)
  })

  it('alpha_num', () => {
    expect(passes('josé1', 'alpha_num')).toBe(true)
    expect(passes(12, 'alpha_num')).toBe(true)
    expect(passes('a-b', 'alpha_num')).toBe(false)
    expect(passes('josé1', 'alpha_num:ascii')).toBe(false)
    expect(passes('jose1', 'alpha_num:ascii')).toBe(true)
  })

  it('ascii, lowercase and uppercase', () => {
    expect(passes('abc !', 'ascii')).toBe(true)
    expect(passes('ñ', 'ascii')).toBe(false)
    expect(passes({}, 'ascii')).toBe(false)
    expect(passes('abc', 'lowercase')).toBe(true)
    expect(passes('Abc', 'lowercase')).toBe(false)
    expect(passes('ABC', 'uppercase')).toBe(true)
    expect(passes('ABc', 'uppercase')).toBe(false)
    expect(passes(true, 'uppercase')).toBe(false)
    expect(passes(true, 'lowercase')).toBe(false)
  })
})

describe('starts_with and ends_with', () => {
  it('checks prefixes and suffixes', () => {
    expect(passes('hello', 'starts_with:he,x')).toBe(true)
    expect(passes('hello', 'starts_with:x,y')).toBe(false)
    expect(passes(123, 'starts_with:12')).toBe(true)
    expect(passes('hello', 'ends_with:lo')).toBe(true)
    expect(passes('hello', 'ends_with:x')).toBe(false)
    expect(passes('hello', 'doesnt_start_with:he')).toBe(false)
    expect(passes('hello', 'doesnt_start_with:x')).toBe(true)
    expect(passes('hello', 'doesnt_end_with:lo')).toBe(false)
    expect(passes('hello', 'doesnt_end_with:x')).toBe(true)
    expect(passes(['he'], 'starts_with:he')).toBe(false)
    expect(passes(['he'], 'ends_with:he')).toBe(false)
    expect(passes(['he'], 'doesnt_start_with:he')).toBe(true)
    expect(passes(['he'], 'doesnt_end_with:he')).toBe(true)
  })

  it('replaces :values', () => {
    expect(message('hello', 'starts_with:a,b')).toBe('The field field must start with one of the following: a, b.')
    expect(message('hello', 'ends_with:a,b')).toBe('The field field must end with one of the following: a, b.')
    expect(message('hello', 'doesnt_start_with:he')).toBe(
      'The field field must not start with one of the following: he.',
    )
    expect(message('hello', 'doesnt_end_with:lo')).toBe('The field field must not end with one of the following: lo.')
  })
})

describe('regex and not_regex', () => {
  it('matches PHP patterns', () => {
    expect(passes('abc', 'regex:/^[a-c]+$/')).toBe(true)
    expect(passes('abd', 'regex:/^[a-c]+$/')).toBe(false)
    expect(passes('ABC', 'regex:/^abc$/i')).toBe(true)
    expect(passes(123, 'regex:/^\\d+$/')).toBe(true)
    expect(passes(['a'], 'regex:/a/')).toBe(false)
  })

  it('keeps pipes inside the pattern of a rule string (#443)', () => {
    expect(passes('b', 'required|regex:/^(a|b)$/|string')).toBe(true)
    expect(passes('c', 'required|regex:/^(a|b)$/i|string')).toBe(false)
    expect(passes('a|', 'regex:/^a\\|$/')).toBe(true)
    expect(passes('c', 'not_regex:/^(a|b)$/|string')).toBe(true)
  })

  it('supports other delimiters', () => {
    expect(passes('a/b', 'regex:#^a/b$#')).toBe(true)
    expect(passes('ab', 'regex:{^ab$}')).toBe(true)
    expect(passes('ab', 'regex:(^ab$)')).toBe(true)
  })

  it('supports PCRE modifiers and syntax', () => {
    expect(passes('a\nb', 'regex:/^b$/m')).toBe(true)
    expect(passes('a\nb', 'regex:/a.b/s')).toBe(true)
    expect(passes('ñ', 'regex:/^\\p{L}$/u')).toBe(true)
    expect(passes('ñ', 'regex:/^\\pL$/')).toBe(true)
    expect(passes('abc', 'regex:/\\Aabc\\z/D')).toBe(true)
    expect(passes('abc', 'regex:/\\Aab\\Z/')).toBe(false)
    expect(passes('ab', 'regex:/^(?P<x>a)b$/')).toBe(true)
    expect(passes('a b', 'regex:/^a\\hb$/')).toBe(true)
  })

  it('throws for invalid patterns and unsupported modifiers', () => {
    expect(() => passes('a', 'regex:abc')).toThrow('Invalid regular expression pattern')
    expect(() => passes('a', 'regex:/')).toThrow('Invalid regular expression pattern')
    expect(() => passes('a', 'regex:/a/x')).toThrow('Unsupported regular expression modifier')
    expect(() => passes('a', 'regex:/a/U')).toThrow('Unsupported regular expression modifier')
  })

  it('accepts a RegExp in a tuple or an object', () => {
    expect(passes('abc', [['regex', /^abc$/]])).toBe(true)
    expect(passes('abd', [['regex', /^abc$/]])).toBe(false)
    expect(passes('abc', [{ regex: /^abc$/ }])).toBe(true)
    expect(passes('abc', [{ not_regex: /^abc$/ }])).toBe(false)
    expect(passes('abc', [{ regex: '/^a|b$/' }])).toBe(true)
  })

  it('not_regex fails non strings', () => {
    expect(passes('abc', 'not_regex:/x/')).toBe(true)
    expect(passes('abc', 'not_regex:/a/')).toBe(false)
    expect(passes(['a'], 'not_regex:/x/')).toBe(false)
  })

  it('requires a pattern', () => {
    expect(() => passes('a', [['regex']])).toThrow()
  })

  it('uses the Laravel message', () => {
    expect(message('x', 'regex:/a/')).toBe('The field field format is invalid.')
    expect(message('a', 'not_regex:/a/')).toBe('The field field format is invalid.')
  })
})

describe('email', () => {
  it('rfc by default, with unicode (#438) and multi-level domains', () => {
    for (const email of [
      'john@example.com',
      'john.doe+tag@mail.sub.example.co.uk',
      'jösé@exämple.com',
      'user@localhost',
      '"john doe"@example.com',
      'john@[127.0.0.1]',
      'john@[IPv6:::1]',
    ]) {
      expect(passes(email, 'email'), email).toBe(true)
    }

    for (const email of [
      'plain',
      'a@',
      '@b.com',
      'a@b@c.com',
      'a..b@example.com',
      'a b@example.com',
      'john@[300.0.0.1]',
      'john@[IPv6:zz]',
      'john@-example.com',
    ]) {
      expect(passes(email, 'email'), email).toBe(false)
    }

    expect(passes(123, 'email')).toBe(false)
    expect(passes(`${'a'.repeat(320)}@b.com`, 'email')).toBe(false)
  })

  it('strict needs a dot in the domain and a short local part', () => {
    expect(passes('john@example.com', 'email:strict')).toBe(true)
    expect(passes('user@localhost', 'email:strict')).toBe(false)
    expect(passes(`${'a'.repeat(65)}@example.com`, 'email:strict')).toBe(false)
    expect(passes(`${'a'.repeat(65)}@example.com`, 'email')).toBe(true)
  })

  it('filter is ASCII only and filter_unicode allows unicode local parts', () => {
    expect(passes('john@example.com', 'email:filter')).toBe(true)
    expect(passes('jösé@example.com', 'email:filter')).toBe(false)
    expect(passes('user@localhost', 'email:filter')).toBe(false)
    expect(passes(`${'a'.repeat(65)}@example.com`, 'email:filter')).toBe(false)
    expect(passes('john@[127.0.0.1]', 'email:filter')).toBe(true)
    expect(passes('jösé@example.com', 'email:filter_unicode')).toBe(true)
    expect(passes('john@[1.2.3]', 'email:filter_unicode')).toBe(false)
  })

  it('combines validations and ignores dns and spoof', () => {
    expect(passes('john@example.com', 'email:rfc,dns,spoof')).toBe(true)
    expect(passes('user@localhost', 'email:rfc,strict')).toBe(false)
    expect(passes('john@example.com', 'email:RFC')).toBe(true)
  })

  it('uses the Laravel message', () => {
    expect(message('x', 'email')).toBe('The field field must be a valid email address.')
  })
})

describe('url', () => {
  it('accepts common URLs, localhost (#445, #284) and IPv6 hosts', () => {
    for (const url of [
      'http://example.com',
      'https://www.example.com/path?query=1&b[]=2#frag',
      'http://localhost',
      'http://localhost:8000/api',
      'http://127.0.0.1:3000',
      'http://[::1]:8080/',
      'https://user:pass@example.com',
      'ftp://files.example.com',
      'https://exämple.com',
      'https://xn--exmple-cua.com',
    ]) {
      expect(passes(url, 'url'), url).toBe(true)
    }

    for (const url of ['example.com', 'http://', 'http://exa mple.com', 'http://[zz]/', '//example.com', 'mailto:a@b.com']) {
      expect(passes(url, 'url'), url).toBe(false)
    }

    expect(passes(123, 'url')).toBe(false)
  })

  it('restricts the protocols', () => {
    expect(passes('https://example.com', 'url:http,https')).toBe(true)
    expect(passes('ftp://example.com', 'url:http,https')).toBe(false)
    expect(passes('HTTP://example.com', 'url:http')).toBe(true)
  })
})

describe('uuid and ulid', () => {
  it('uuid with versions', () => {
    const v4 = '9b2b0f7a-1c4e-4d2a-8f3b-2a1e5c6d7e8f'
    expect(passes(v4, 'uuid')).toBe(true)
    expect(passes(v4.toUpperCase(), 'uuid')).toBe(true)
    expect(passes('not-a-uuid', 'uuid')).toBe(false)
    expect(passes(123, 'uuid')).toBe(false)
    expect(passes(v4, 'uuid:4')).toBe(true)
    expect(passes(v4, 'uuid:7')).toBe(false)
    expect(passes('ffffffff-ffff-ffff-ffff-ffffffffffff', 'uuid:max')).toBe(true)
    expect(passes(v4, 'uuid:max')).toBe(false)
    expect(passes('00000000-0000-0000-0000-000000000000', 'uuid:nil')).toBe(true)
    expect(passes('00000000-0000-0000-0000-000000000000', 'uuid:0')).toBe(true)
    expect(passes(v4, 'uuid:nil')).toBe(false)
  })

  it('ulid', () => {
    expect(passes('01ARZ3NDEKTSV4RRFFQ69G5FAV', 'ulid')).toBe(true)
    expect(passes('01arz3ndektsv4rrffq69g5fav', 'ulid')).toBe(true)
    expect(passes('81ARZ3NDEKTSV4RRFFQ69G5FAV', 'ulid')).toBe(false)
    expect(passes('01ARZ3NDEKTSV4RRFFQ69G5FAU', 'ulid')).toBe(false)
    expect(passes('01ARZ3NDEK', 'ulid')).toBe(false)
    expect(passes(1, 'ulid')).toBe(false)
  })
})

describe('ip addresses (#471)', () => {
  it('ipv4', () => {
    expect(passes('192.168.0.1', 'ipv4')).toBe(true)
    expect(passes('0.0.0.0', 'ipv4')).toBe(true)
    expect(passes('255.255.255.255', 'ipv4')).toBe(true)
    expect(passes('256.0.0.1', 'ipv4')).toBe(false)
    expect(passes('01.1.1.1', 'ipv4')).toBe(false)
    expect(passes('1.1.1', 'ipv4')).toBe(false)
    expect(passes('a.b.c.d', 'ipv4')).toBe(false)
    expect(passes(1, 'ipv4')).toBe(false)
  })

  it('ipv6', () => {
    for (const ip of [
      '::1',
      '::',
      '2001:db8::1',
      '2001:0db8:0000:0000:0000:ff00:0042:8329',
      'fe80::',
      '::ffff:192.168.0.1',
      '1:2:3:4:5:6:1.2.3.4',
      '1::',
    ]) {
      expect(passes(ip, 'ipv6'), ip).toBe(true)
    }

    for (const ip of [
      '1.2.3.4',
      '2001:db8::1::1',
      '12345::',
      'g::1',
      '1:2:3:4:5:6:7:8:9',
      '1:2:3:4:5:6:7',
      '1:2:3:4:5:6:7::8',
      '::ffff:999.0.0.1',
      ':1',
    ]) {
      expect(passes(ip, 'ipv6'), ip).toBe(false)
    }

    expect(passes(1, 'ipv6')).toBe(false)
  })

  it('ip accepts both', () => {
    expect(passes('10.0.0.1', 'ip')).toBe(true)
    expect(passes('::1', 'ip')).toBe(true)
    expect(passes('nope', 'ip')).toBe(false)
  })
})

describe('mac_address, hex_color and base64', () => {
  it('mac_address', () => {
    expect(passes('01-23-45-67-89-ab', 'mac_address')).toBe(true)
    expect(passes('01:23:45:67:89:AB', 'mac_address')).toBe(true)
    expect(passes('0123.4567.89ab', 'mac_address')).toBe(true)
    expect(passes('01-23:45-67-89-ab', 'mac_address')).toBe(false)
    expect(passes('01-23-45-67-89', 'mac_address')).toBe(false)
    expect(passes(1, 'mac_address')).toBe(false)
  })

  it('hex_color', () => {
    for (const color of ['#fff', '#FFFF', '#a1b2c3', '#a1b2c3d4']) expect(passes(color, 'hex_color')).toBe(true)
    for (const color of ['fff', '#ff', '#fffff', '#ggg']) expect(passes(color, 'hex_color')).toBe(false)
    expect(passes(123, 'hex_color')).toBe(false)
  })

  it('base64', () => {
    expect(passes('aGVsbG8=', 'base64')).toBe(true)
    expect(passes('aGVsbG8gd29ybGQ=', 'base64')).toBe(true)
    expect(passes('aGVsbA==', 'base64')).toBe(true)
    expect(passes('aGVsbG8', 'base64')).toBe(false)
    expect(passes('a$==', 'base64')).toBe(false)
    expect(passes(1, 'base64')).toBe(false)
  })
})

describe('timezone', () => {
  it('accepts identifiers', () => {
    expect(passes('America/Mexico_City', 'timezone')).toBe(true)
    expect(passes('UTC', 'timezone')).toBe(true)
    expect(passes('Mars/Phobos', 'timezone')).toBe(false)
    expect(passes(1, 'timezone')).toBe(false)
    expect(passes('America/Mexico_City', 'timezone:all')).toBe(true)
    expect(passes('America/Mexico_City', 'timezone:per_country,MX')).toBe(true)
  })

  it('filters by group', () => {
    expect(passes('Europe/Madrid', 'timezone:Europe')).toBe(true)
    expect(passes('America/Mexico_City', 'timezone:Europe')).toBe(false)
    expect(passes('UTC', 'timezone:UTC')).toBe(true)
  })

  it('all_with_bc accepts aliases', () => {
    expect(passes('US/Eastern', 'timezone:all_with_bc')).toBe(true)
    expect(passes('Not/AZone', 'timezone:all_with_bc')).toBe(false)
  })
})
