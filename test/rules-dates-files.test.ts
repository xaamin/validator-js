import { Rule, Validator } from '../src'
import { parseDateTime } from '../src/support/dates'
import { fileName } from '../src/support/files'

function passes(value: unknown, rules: string | unknown[], data: Record<string, unknown> = {}): boolean {
  return Validator.make({ ...data, field: value }, { field: rules as string }).passes()
}

function firstError(data: Record<string, unknown>, rules: Record<string, unknown>, attributes = {}): string {
  const validation = Validator.make(data, rules as never, {}, attributes)

  validation.passes()

  return validation.errors().first()
}

beforeEach(() => {
  Validator.reset()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('date', () => {
  test.each([
    '2024-01-15',
    '2024/01/15',
    '2024-1-5',
    '2024-01-15T10:30:00.000Z',
    '2024-01-15T10:30:00Z',
    '2024-01-15 10:30',
    '2024-01-15 10:30:59',
    '2024-01-15 10:30:00,5',
    '2024-01-15 10:30 pm',
    '2024-01-15 10:30 a.m.',
    '2024-01-15T10:30:00+02:00',
    '2024-01-15T10:30:00-0530',
    '2024-01-15 10:30 UTC',
    '2024-01-15 10:30 GMT',
    '01/15/2024',
    '01/15/2024 10:30',
    '15-01-2024',
    '15.01.2024',
    '15.01.2024 23:59',
    'Monday, 15 January 2024',
    '15-Jan-2024',
    '15th Jan 2024',
    '1st March 2024',
    '15 Sept 2024',
    'Monday, January 15, 2024',
    'Jan 15th 2024',
    'January 15 2024 10:00',
    'Mon Jan 15, 2024',
    '2020-02-29',
    '  2024-01-15  ',
  ])('passes %s', (value) => {
    expect(passes(value, 'date')).toBe(true)
  })

  test.each([
    '2019-02-29',
    '2021-04-31',
    '2020-02-30',
    '2024-13-01',
    '2024-00-10',
    '2024-01-00',
    '2024-01-15 24:00',
    '2024-01-15 10:60',
    '2024-01-15 10:30:60',
    '2024-01-15 13:00 pm',
    '2024-01-15 00:30 am',
    'Tuesday, 15 January 2024',
    'Tuesday, January 15, 2024',
    'not a date',
    'tomorrow',
    '2024-01-15T10:30:00+2:00',
    '2024-01/15',
  ])('fails %s', (value) => {
    expect(passes(value, 'date')).toBe(false)
  })

  test('accepts Date objects but not invalid ones, numbers or other types', () => {
    expect(passes(new Date(), 'date')).toBe(true)
    expect(passes(new Date('nope'), 'date')).toBe(false)
    expect(passes(1700000000, 'date')).toBe(false)
    expect(passes(true, 'date')).toBe(false)
    expect(passes({}, 'date')).toBe(false)
  })

  test('skips empty and missing values', () => {
    expect(passes('', 'date')).toBe(true)
    expect(Validator.make({}, { field: 'date' }).passes()).toBe(true)
  })

  test('message', () => {
    expect(firstError({ start: 'x' }, { start: 'date' })).toBe('The start field must be a valid date.')
  })
})

describe('date_format', () => {
  test.each([
    ['Y-m-d', '2024-01-05'],
    ['j/n/Y', '5/1/2024'],
    ['l jS F Y', 'Friday 5th January 2024'],
    ['jS', '1st'],
    ['jS', '2nd'],
    ['jS', '3rd'],
    ['jS', '11th'],
    ['jS', '12th'],
    ['jS', '13th'],
    ['jS', '21st'],
    ['jS', '22nd'],
    ['jS', '23rd'],
    ['jS', '24th'],
    ['y-m-d', '24-01-05'],
    ['y-m-d', '99-01-05'],
    ['g:i a', '1:05 pm'],
    ['h:i A', '01:05 AM'],
    ['G:i', '0:05'],
    ['Y-m-d N', '2024-01-05 5'],
    ['Y-m-d N', '2024-01-07 7'],
    ['Y-m-d w', '2024-01-07 0'],
    ['H:i:s', '23:59:59'],
    ['H:i:s.v', '23:59:59.123'],
    ['H:i:s.u', '23:59:59.123456'],
    ['U', '1700000000'],
    ['U', 1700000000],
    ['Y-m-d e', '2024-01-05 UTC'],
    ['Y-m-d e', '2024-01-05 Europe/Madrid'],
    ['Y-m-d e', '2024-01-05 +02:00'],
    ['Y-m-d T', '2024-01-05 CET'],
    ['Y-m-d T', '2024-01-05 +01:00'],
    ['Y-m-d\\TH:i:sP', '2024-01-05T10:00:00+02:00'],
    ['Y-m-d\\TH:i:sp', '2024-01-05T10:00:00Z'],
    ['Y-m-d\\TH:i:sp', '2024-01-05T10:00:00-03:00'],
    ['Y-m-d H:i:s O', '2024-01-05 10:00:00 +0200'],
    ['!Y-m-d|', '2024-01-05'],
    ['Y.m.d', '2024.01.05'],
    ['\\Y\\e\\a\\r Y', 'Year 2024'],
    ['Y-m-d\\', '2024-01-05'],
  ])('%s passes %s', (format, value) => {
    expect(passes(value, `date_format:${format}`)).toBe(true)
  })

  test.each([
    ['Y-m-d', '2024-1-5'],
    ['Y-m-d', '2024-02-30'],
    ['Y-m-d', '05-01-2024'],
    ['l, Y-m-d', 'Monday, 2024-01-05'],
    ['jS', '1th'],
    ['Y-m-d N', '2024-01-05 1'],
    ['jS', '11st'],
    ['H:i', '24:00'],
    ['Y.m.d', '2024-01-05'],
  ])('%s fails %s', (format, value) => {
    expect(passes(value, `date_format:${format}`)).toBe(false)
  })

  test('formats with commas go in a tuple, since parameters are CSV like Laravel', () => {
    expect(passes('Fri, 05 Jan 2024', [['date_format', 'D, d M Y']])).toBe(true)
    expect(passes('Mon, 05 Jan 2024', [['date_format', 'D, d M Y']])).toBe(false)
    expect(passes('Friday', [['date_format', 'l']])).toBe(false)
  })

  test('accepts any of several formats', () => {
    expect(passes('05/01/2024', 'date_format:Y-m-d,d/m/Y')).toBe(true)
    expect(passes('2024-01-05', ['date_format:Y-m-d,d/m/Y'])).toBe(true)
    expect(passes('Jan 2024', 'date_format:Y-m-d,d/m/Y')).toBe(false)
  })

  test('fails non scalar values and requires a format', () => {
    expect(passes(new Date(), 'date_format:Y-m-d')).toBe(false)
    expect(passes(['2024-01-01'], 'date_format:Y-m-d')).toBe(false)
    expect(() => passes('2024-01-01', 'date_format')).toThrow(/requires at least 1 parameters/)
  })

  test('message shows the format', () => {
    expect(firstError({ day: 'x' }, { day: 'date_format:Y-m-d' })).toBe(
      'The day field must match the format Y-m-d.',
    )
  })
})

describe('date comparisons', () => {
  test('with literal dates', () => {
    expect(passes('2024-01-02', 'after:2024-01-01')).toBe(true)
    expect(passes('2024-01-01', 'after:2024-01-01')).toBe(false)
    expect(passes('2024-01-01', 'after_or_equal:2024-01-01')).toBe(true)
    expect(passes('2023-12-31', 'after_or_equal:2024-01-01')).toBe(false)
    expect(passes('2023-12-31', 'before:2024-01-01')).toBe(true)
    expect(passes('2024-01-01', 'before:2024-01-01')).toBe(false)
    expect(passes('2024-01-01', 'before_or_equal:2024-01-01')).toBe(true)
    expect(passes('2024-01-02', 'before_or_equal:2024-01-01')).toBe(false)
    expect(passes('2024-01-01', 'date_equals:2024-01-01')).toBe(true)
    expect(passes('2024-01-02', 'date_equals:2024-01-01')).toBe(false)
  })

  test('with another field (#279, #210, PRs #449/#451)', () => {
    const data = { start: '2024-01-10' }

    expect(passes('2024-01-11', 'after:start', data)).toBe(true)
    expect(passes('2024-01-09', 'after:start', data)).toBe(false)
    expect(passes('2024-01-10', 'after_or_equal:start', data)).toBe(true)
    expect(passes('2024-01-09', 'before:start', data)).toBe(true)
    expect(passes('2024-01-10', 'before_or_equal:start', data)).toBe(true)
    expect(passes('2024-01-11', 'before_or_equal:start', data)).toBe(false)
  })

  test('with nested fields and wildcards', () => {
    const validation = Validator.make(
      { items: [{ start: '2024-01-10', end: '2024-01-11' }, { start: '2024-01-10', end: '2024-01-09' }] },
      { 'items.*.end': 'after:items.*.start' },
    )

    expect(validation.fails()).toBe(true)
    expect(validation.errors().keys()).toEqual(['items.1.end'])
  })

  test('fails when the other field is missing or invalid', () => {
    expect(passes('2024-01-11', 'after:start')).toBe(false)
    expect(passes('2024-01-11', 'after:start', { start: 'nope' })).toBe(false)
    expect(passes('2024-01-11', 'after:start', { start: null })).toBe(false)
  })

  test('fails invalid values', () => {
    expect(passes('nope', 'after:2024-01-01')).toBe(false)
    expect(passes(['2024-02-01'], 'after:2024-01-01')).toBe(false)
    expect(passes(true, 'after:2024-01-01')).toBe(false)
    expect(passes(new Date('2024-02-01T00:00:00'), 'after:2024-01-01')).toBe(true)
    expect(() => passes('2024-01-01', 'after')).toThrow(/requires at least 1 parameters/)
  })

  test('with relative words', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2024, 5, 15, 12, 0, 0))

    expect(passes('2024-06-16', 'after:today')).toBe(true)
    expect(passes('2024-06-15', 'after:today')).toBe(false)
    expect(passes('2024-06-15', 'after_or_equal:today')).toBe(true)
    expect(passes('2024-06-15 13:00', 'after:now')).toBe(true)
    expect(passes('2024-06-15 11:00', 'after:now')).toBe(false)
    expect(passes('2024-06-16', 'date_equals:tomorrow')).toBe(true)
    expect(passes('2024-06-14', 'date_equals:yesterday')).toBe(true)
    expect(passes('2024-06-15', 'date_equals:midnight')).toBe(true)
    expect(passes('2024-06-16 12:00', 'date_equals:+1 day')).toBe(true)
    expect(passes('2024-06-01 12:00', 'date_equals:-2 weeks')).toBe(true)
    expect(passes('2024-03-15 12:00', 'date_equals:3 months ago')).toBe(true)
    expect(passes('2025-06-15 12:00', 'date_equals:next year')).toBe(true)
    expect(passes('2024-05-15 12:00', 'date_equals:last month')).toBe(true)
    expect(passes('2024-06-15 13:30', 'date_equals:+1 hour +30 minutes')).toBe(true)
    expect(passes('2024-06-16', 'date_equals:today +1 day')).toBe(true)
    expect(passes('2024-06-29 12:00', 'date_equals:+1 fortnight')).toBe(true)
    expect(passes('2024-06-15 12:00:10', 'date_equals:+10 secs')).toBe(true)
    expect(passes('2024-06-15 12:05', 'date_equals:+5 min')).toBe(true)
    expect(passes('2024-06-15 12:00:30', 'date_equals:+30 seconds')).toBe(true)
    // The value may be relative too, like Carbon::parse()
    expect(passes('tomorrow', 'after:today')).toBe(true)
  })

  test('parseDateTime rejects unknown expressions', () => {
    expect(parseDateTime('soon')).toBeNull()
    expect(parseDateTime('today +1 eon')).toBeNull()
    expect(parseDateTime('')).toBeNull()
    expect(parseDateTime(123)).toBeNull()
    expect(parseDateTime('now', 1000)).toBe(1000)
  })

  test('uses the date_format of the attribute', () => {
    expect(passes('16/01/2024', 'date_format:d/m/Y|after:15/01/2024')).toBe(true)
    expect(passes('14/01/2024', 'date_format:d/m/Y|after:15/01/2024')).toBe(false)
    expect(passes('16/01/2024', 'date_format:d/m/Y|after:start', { start: '15/01/2024' })).toBe(true)
    expect(passes('14/01/2024', 'date_format:d/m/Y|after:start', { start: '15/01/2024' })).toBe(false)
    // A parameter that is not in the format is parsed as a date
    expect(passes('16/01/2024', 'date_format:d/m/Y|after:2024-01-15')).toBe(true)
    // The value of the other field may also use any parseable date
    expect(passes('16/01/2024', 'date_format:d/m/Y|after:start', { start: '2024-01-15' })).toBe(true)
    // When the other field is null or missing, it passes like Laravel
    expect(passes('16/01/2024', 'date_format:d/m/Y|after:start', { start: null })).toBe(true)
    expect(passes('16/01/2024', 'date_format:d/m/Y|after:start')).toBe(true)
    expect(passes('16/01/2024', 'date_format:d/m/Y|after:start', { start: 'nope' })).toBe(false)
    expect(passes('16/01/2024', 'date_format:d/m/Y|after:start', { start: ['15/01/2024'] })).toBe(false)
  })

  test(':date shows the literal date or the other field', () => {
    expect(firstError({ end: '2023-01-01' }, { end: 'after:2024-01-01' })).toBe(
      'The end field must be a date after 2024-01-01.',
    )
    expect(firstError({ start_date: '2024-01-10', end: '2024-01-01' }, { end: 'after:start_date' })).toBe(
      'The end field must be a date after start date.',
    )
    expect(
      firstError({ start: '2024-01-10', end: '2024-01-01' }, { end: 'before_or_equal:start|after:start' }, {
        start: 'beginning',
      }),
    ).toBe('The end field must be a date after beginning.')
    expect(firstError({ end: '2024-01-02' }, { end: 'date_equals:2024-01-01' })).toBe(
      'The end field must be a date equal to 2024-01-01.',
    )
  })
})

describe('files', () => {
  const png = (bytes = 10, name = 'photo.png', type = 'image/png'): File => new File(['x'.repeat(bytes)], name, { type })

  test('file', () => {
    expect(passes(png(), 'file')).toBe(true)
    expect(passes(new Blob(['abc']), 'file')).toBe(true)
    expect(passes('photo.png', 'file')).toBe(false)
    expect(passes({ name: 'a.png', size: 1, type: 'image/png' }, 'file')).toBe(false)
  })

  test('image', () => {
    expect(passes(png(), 'image')).toBe(true)
    expect(passes(png(1, 'a.jpg', 'image/jpeg'), 'image')).toBe(true)
    expect(passes(png(1, 'a.webp', 'image/webp'), 'image')).toBe(true)
    expect(passes(png(1, 'a.svg', 'image/svg+xml'), 'image')).toBe(false)
    expect(passes(png(1, 'a.svg', 'image/svg+xml'), 'image:allow_svg')).toBe(true)
    expect(passes(png(1, 'a.pdf', 'application/pdf'), 'image')).toBe(false)
    expect(passes('a.png', 'image')).toBe(false)
  })

  test('mimes', () => {
    expect(passes(png(1, 'a.jpeg', 'image/jpeg'), 'mimes:jpg')).toBe(true)
    expect(passes(png(1, 'a.jpg', 'image/jpeg'), 'mimes:JPEG')).toBe(true)
    expect(passes(png(), 'mimes:pdf,png')).toBe(true)
    expect(passes(png(), 'mimes:pdf')).toBe(false)
    // The type wins over the name
    expect(passes(png(1, 'fake.pdf', 'image/png'), 'mimes:pdf')).toBe(false)
    // Unknown types fall back to the name
    expect(passes(png(1, 'data.custom', 'application/x-custom'), 'mimes:custom')).toBe(true)
    expect(passes(png(1, 'data.custom', ''), 'mimes:custom')).toBe(true)
    expect(passes(png(1, 'noextension', ''), 'mimes:custom')).toBe(false)
    expect(passes(png(1, '.hidden', ''), 'mimes:hidden')).toBe(false)
    expect(passes(new Blob(['a']), 'mimes:txt')).toBe(false)
    expect(passes('a.png', 'mimes:png')).toBe(false)
  })

  test('mimetypes', () => {
    expect(passes(png(), 'mimetypes:image/png')).toBe(true)
    expect(passes(png(), 'mimetypes:image/*')).toBe(true)
    expect(passes(png(), 'mimetypes:video/*,application/pdf')).toBe(false)
    expect(passes('a', 'mimetypes:image/png')).toBe(false)
  })

  test('extensions', () => {
    expect(passes(png(1, 'A.PNG'), 'extensions:png')).toBe(true)
    expect(passes(png(1, 'a.png'), 'extensions:JPG,PNG')).toBe(true)
    expect(passes(png(1, 'a.png'), 'extensions:jpg')).toBe(false)
    expect(passes(new Blob(['a']), 'extensions:png')).toBe(false)
    expect(passes('a.png', 'extensions:png')).toBe(false)
    expect(fileName(new Blob(['a']))).toBe('')
  })

  test('size, min, max and between in kilobytes', () => {
    expect(passes(png(2048), 'file|size:2')).toBe(true)
    expect(passes(png(2048), 'file|max:1')).toBe(false)
    expect(passes(png(1024), 'file|max:1')).toBe(true)
    expect(passes(png(512), 'file|min:1')).toBe(false)
    expect(passes(png(1536), 'file|between:1,2')).toBe(true)
  })

  test('size messages use the file lines', () => {
    expect(firstError({ photo: png(4096) }, { photo: 'file|max:2' })).toBe(
      'The photo field must not be greater than 2 kilobytes.',
    )
    expect(firstError({ photo: png() }, { photo: 'mimes:pdf,doc' })).toBe(
      'The photo field must be a file of type: pdf, doc.',
    )
  })
})

describe('same, different and confirmed', () => {
  test('same', () => {
    expect(passes('a', 'same:other', { other: 'a' })).toBe(true)
    expect(passes('a', 'same:other', { other: 'b' })).toBe(false)
    expect(passes('1', 'same:other', { other: 1 })).toBe(false)
    expect(passes('a', 'same:other')).toBe(false)
    expect(passes(null, 'same:other')).toBe(true)
    expect(passes('a', 'same:user.name', { user: { name: 'a' } })).toBe(true)
    expect(passes(new Date(5), 'same:other', { other: new Date(5) })).toBe(true)
    expect(() => passes('a', 'same')).toThrow()
    expect(firstError({ a: 'x', b: 'y' }, { a: 'same:b' })).toBe('The a field must match b.')
  })

  test('different', () => {
    expect(passes('a', 'different:other', { other: 'b' })).toBe(true)
    expect(passes('a', 'different:other', { other: 'a' })).toBe(false)
    expect(passes('a', 'different:other')).toBe(true)
    expect(passes('a', 'different:one,two', { one: 'b', two: 'c' })).toBe(true)
    expect(passes('a', 'different:one,two', { one: 'b', two: 'a' })).toBe(false)
    expect(passes([1, 2], 'different:other', { other: [1, 2] })).toBe(false)
    expect(passes([1, 2], 'different:other', { other: [1, 3] })).toBe(true)
    expect(passes({ a: 1 }, 'different:other', { other: { a: 1, b: 2 } })).toBe(true)
    expect(passes({ a: 1 }, 'different:other', { other: [1] })).toBe(true)
    expect(passes({ a: 1 }, 'different:other', { other: 'x' })).toBe(true)
    expect(() => passes('a', 'different')).toThrow()
    expect(firstError({ a: 'x', b: 'x' }, { a: 'different:b' })).toBe('The a field and b must be different.')
  })

  test('confirmed', () => {
    expect(passes('secret', 'confirmed', { field_confirmation: 'secret' })).toBe(true)
    expect(passes('secret', 'confirmed', { field_confirmation: 'other' })).toBe(false)
    expect(passes('secret', 'confirmed')).toBe(false)
    expect(passes('secret', 'confirmed:repeat', { repeat: 'secret' })).toBe(true)
    expect(passes({ a: [1, 2] }, 'confirmed', { field_confirmation: { a: [1, 2] } })).toBe(true)
    expect(passes({ a: [1, 2] }, 'confirmed', { field_confirmation: { a: [2, 1] } })).toBe(false)
    expect(firstError({ password: 'a' }, { password: 'confirmed' })).toBe(
      'The password field confirmation does not match.',
    )
  })
})

describe('in and not_in', () => {
  test('in (#429 zero)', () => {
    expect(passes(0, 'in:0,1')).toBe(true)
    expect(passes('0', 'in:0,1')).toBe(true)
    expect(passes(1, 'in:0,1')).toBe(true)
    expect(passes(2, 'in:0,1')).toBe(false)
    expect(passes('a', 'in:a,b')).toBe(true)
    expect(passes('c', 'in:a,b')).toBe(false)
    expect(passes('a,b', Rule.in(['a,b', 'c']) as never)).toBe(true)
    expect(passes('a', [Rule.in(['a,b', 'c'])])).toBe(false)
    expect(passes('x"y', [Rule.in(['x"y'])])).toBe(true)
    expect(passes(['a'], 'in:a,b')).toBe(false)
  })

  test('in with arrays and the array rule', () => {
    expect(passes(['a', 'b'], 'array|in:a,b,c')).toBe(true)
    expect(passes(['a', 'd'], 'array|in:a,b,c')).toBe(false)
    expect(passes([['a']], 'array|in:a,b,c')).toBe(false)
    expect(passes({ x: 'a' }, 'array|in:a,b')).toBe(true)
  })

  test('not_in', () => {
    expect(passes(0, 'not_in:0,1')).toBe(false)
    expect(passes(2, 'not_in:0,1')).toBe(true)
    expect(passes(['c'], 'array|not_in:a,b')).toBe(true)
    expect(passes(['a', 'c'], 'array|not_in:a,b')).toBe(false)
    expect(passes([['c']], 'array|not_in:a,b')).toBe(false)
    expect(passes(['c'], 'not_in:a,b')).toBe(false)
    expect(passes('a', [Rule.notIn(['a', 'b'])])).toBe(false)
    expect(passes('c', [Rule.notIn('a', 'b')])).toBe(true)
  })

  test('messages', () => {
    expect(firstError({ role: 'x' }, { role: 'in:a,b' })).toBe('The selected role is invalid.')
    expect(firstError({ role: 'a' }, { role: 'not_in:a,b' })).toBe('The selected role is invalid.')
  })
})

describe('in_array, in_array_keys and distinct', () => {
  test('in_array', () => {
    expect(passes('b', 'in_array:list.*', { list: ['a', 'b'] })).toBe(true)
    expect(passes('c', 'in_array:list.*', { list: ['a', 'b'] })).toBe(false)
    expect(passes(1, 'in_array:list.*', { list: ['1'] })).toBe(true)
    expect(passes('x', 'in_array:users.*.name', { users: [{ name: 'x' }] })).toBe(true)
    expect(() => passes('a', 'in_array')).toThrow()
    expect(firstError({ a: 'z', list: ['x'] }, { a: 'in_array:list.*' })).toBe('The a field must exist in list.')
  })

  test('in_array_keys', () => {
    expect(passes({ a: 1 }, 'in_array_keys:a,b')).toBe(true)
    expect(passes({ c: 1 }, 'in_array_keys:a,b')).toBe(false)
    expect(passes('a', 'in_array_keys:a')).toBe(false)
    expect(() => passes({ a: 1 }, 'in_array_keys')).toThrow()
    expect(firstError({ a: { c: 1 } }, { a: 'in_array_keys:a,b' })).toBe(
      'The a field must contain at least one of the following keys: a, b.',
    )
  })

  test('distinct (loose by default)', () => {
    const validation = Validator.make({ items: [1, '1', 2] }, { 'items.*': 'distinct' })

    expect(validation.fails()).toBe(true)
    expect(validation.errors().keys()).toEqual(['items.0', 'items.1'])
    expect(validation.errors().first()).toBe('The items.0 field has a duplicate value.')
    expect(Validator.make({ items: [1, 2, 3] }, { 'items.*': 'distinct' }).passes()).toBe(true)
  })

  test('distinct strict', () => {
    expect(Validator.make({ items: [1, '1'] }, { 'items.*': 'distinct:strict' }).passes()).toBe(true)
    expect(Validator.make({ items: [1, 1] }, { 'items.*': 'distinct:strict' }).passes()).toBe(false)
  })

  test('distinct ignore_case', () => {
    expect(Validator.make({ items: ['A', 'a'] }, { 'items.*': 'distinct' }).passes()).toBe(true)
    expect(Validator.make({ items: ['A', 'a'] }, { 'items.*': 'distinct:ignore_case' }).passes()).toBe(false)
  })

  test('distinct with nested wildcards and objects', () => {
    expect(
      Validator.make({ users: [{ email: 'a' }, { email: 'b' }, { email: 'a' }] }, { 'users.*.email': 'distinct' }).passes(),
    ).toBe(false)
    expect(Validator.make({ items: [{ a: 1 }, { a: 1 }] }, { 'items.*': 'distinct' }).passes()).toBe(false)
    expect(Validator.make({ items: [{ a: 1 }, { a: 2 }] }, { 'items.*': 'distinct' }).passes()).toBe(true)
    expect(Validator.make({ item: 'a' }, { item: 'distinct' }).passes()).toBe(true)
  })
})

describe('contains and doesnt_contain', () => {
  test('contains', () => {
    expect(passes(['a', 'b', 'c'], 'contains:a,b')).toBe(true)
    expect(passes(['a'], 'contains:a,b')).toBe(false)
    expect(passes([1, 2], 'contains:1')).toBe(true)
    expect(passes({ x: 'a' }, 'contains:a')).toBe(true)
    expect(passes('a', 'contains:a')).toBe(false)
    expect(passes(['a,b'], [Rule.contains(['a,b'])])).toBe(true)
    expect(passes([['a']], 'contains:a')).toBe(false)
    expect(firstError({ list: ['x'] }, { list: 'contains:a' })).toBe('The list field is missing a required value.')
  })

  test('doesnt_contain', () => {
    expect(passes(['c'], 'doesnt_contain:a,b')).toBe(true)
    expect(passes(['a'], 'doesnt_contain:a,b')).toBe(false)
    expect(passes('c', 'doesnt_contain:a')).toBe(false)
    expect(passes(['a'], [Rule.doesntContain('a', 'b')])).toBe(false)
    expect(firstError({ list: ['a'] }, { list: 'doesnt_contain:a,b' })).toBe(
      'The list field must not contain any of the following: a, b.',
    )
  })
})

describe('enum', () => {
  enum Status {
    Active = 'active',
    Inactive = 'inactive',
  }

  enum Level {
    Low = 1,
    High = 2,
  }

  test('string enums', () => {
    expect(passes('active', [Rule.enum(Status)])).toBe(true)
    expect(passes('Active', [Rule.enum(Status)])).toBe(false)
  })

  test('numeric enums skip the reverse mapping', () => {
    expect(passes(1, [Rule.enum(Level)])).toBe(true)
    expect(passes('2', [Rule.enum(Level)])).toBe(true)
    expect(passes('Low', [Rule.enum(Level)])).toBe(false)
    expect(passes(3, [Rule.enum(Level)])).toBe(false)
  })

  test('arrays and objects', () => {
    expect(passes('b', [Rule.enum(['a', 'b'])])).toBe(true)
    expect(passes('c', [Rule.enum(['a', 'b'])])).toBe(false)
    expect(passes('y', [Rule.enum({ X: 'x', Y: 'y' })])).toBe(true)
  })

  test('only and except', () => {
    expect(passes('active', [Rule.enum(Status).only(Status.Inactive)])).toBe(false)
    expect(passes('inactive', [Rule.enum(Status).only([Status.Inactive])])).toBe(true)
    expect(passes('active', [Rule.enum(Status).except(Status.Active)])).toBe(false)
    expect(passes('inactive', [Rule.enum(Status).except([Status.Active])])).toBe(true)
  })

  test('message, and skipped when empty', () => {
    expect(firstError({ status: 'x' }, { status: [Rule.enum(Status)] })).toBe('The selected status is invalid.')
    expect(passes('', [Rule.enum(Status)])).toBe(true)
    expect(Validator.make({}, { status: [Rule.enum(Status)] }).passes()).toBe(true)
  })
})
