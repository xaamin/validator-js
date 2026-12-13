import { Validator } from '../src'
import { dataGet, dataHas, dot } from '../src/support/data'
import { isUrl } from '../src/support/network'
import { isNumeric, looseEquals, phpBool, phpTrim, phpType, strGetCsv, strIs, toStr } from '../src/support/php'

describe('php helpers', () => {
  test('phpTrim only trims ASCII whitespace', () => {
    expect(phpTrim('  a \n')).toBe('a')
    expect(phpTrim('   ')).toBe('')
    expect(phpTrim(' a')).toBe(' a')
  })

  test('isNumeric follows PHP 8', () => {
    expect(isNumeric(10n)).toBe(true)
    expect(isNumeric(' 1.5e3 ')).toBe(true)
    expect(isNumeric('   ')).toBe(false)
    expect(isNumeric('.5')).toBe(true)
    expect(isNumeric('0x1A')).toBe(false)
    expect(isNumeric(Infinity)).toBe(false)
    expect(isNumeric(null)).toBe(false)
  })

  test('toStr', () => {
    expect(toStr(null)).toBe('')
    expect(toStr(undefined)).toBe('')
    expect(toStr(new Date('2024-01-01T00:00:00Z'))).toBe('2024-01-01T00:00:00.000Z')
    expect(toStr(5)).toBe('5')
  })

  test('strGetCsv handles quotes and escaped quotes', () => {
    expect(strGetCsv('a,"b,c",d')).toEqual(['a', 'b,c', 'd'])
    expect(strGetCsv('"say ""hi"""')).toEqual(['say "hi"'])
    expect(strGetCsv('"a" ,b')).toEqual(['a', 'b'])
    expect(strGetCsv('x"y')).toEqual(['x"y'])
  })

  test('strIs', () => {
    expect(strIs('a.*', 'a.b')).toBe(true)
    expect(strIs('a', 'a')).toBe(true)
    expect(strIs('a.*', 'b.c')).toBe(false)
  })

  test('phpType', () => {
    expect(phpType(null)).toBe('null')
    expect(phpType(undefined)).toBe('null')
    expect(phpType([])).toBe('array')
    expect(phpType('x')).toBe('string')
  })

  test('phpBool', () => {
    expect(phpBool([])).toBe(false)
    expect(phpBool([1])).toBe(true)
    expect(phpBool('0')).toBe(false)
    expect(phpBool('a')).toBe(true)
  })

  test('looseEquals', () => {
    expect(looseEquals(1, 1)).toBe(true)
    expect(looseEquals(null, 1)).toBe(false)
    expect(looseEquals(1, undefined)).toBe(false)
    expect(looseEquals(true, 'a')).toBe(true)
    expect(looseEquals('0', false)).toBe(true)
    expect(looseEquals({}, 'a')).toBe(false)
    expect(looseEquals('a', {})).toBe(false)
    expect(looseEquals('1.0', 1)).toBe(true)
    expect(looseEquals('a', 'b')).toBe(false)
  })
})

describe('data helpers', () => {
  test('dataGet and dataHas with arrays, objects and dotted keys', () => {
    const data = { 'a.b': 1, list: [undefined, { x: 2 }], nested: { y: null } }

    expect(dataGet(data, 'a.b')).toBe(1)
    expect(dataGet(data, 'list.1.x')).toBe(2)
    expect(dataHas(data, 'list.0')).toBe(false)
    expect(dataHas(data, 'list.5')).toBe(false)
    expect(dataHas(data, 'list.x')).toBe(false)
    expect(dataHas(data, 'nested.y')).toBe(true)
    expect(dataHas('scalar', 'x')).toBe(false)
  })

  test('dot keeps empty collections as leaves', () => {
    expect(dot({ a: { b: 1 }, c: [], d: {} })).toEqual({ 'a.b': 1, c: [], d: {} })
    expect(dot('scalar')).toEqual({})
  })
})

describe('network helpers', () => {
  test('isUrl with protocols', () => {
    expect(isUrl('https://example.com', ['HTTPS'])).toBe(true)
    expect(isUrl('ftp://example.com', ['http'])).toBe(false)
    expect(isUrl('http://[::1]:8080/path')).toBe(true)
    expect(isUrl('http://[1:2]/')).toBe(false)
  })
})

describe('dates with date_format on the attribute', () => {
  test('the value falls back to a free date when it does not match the format', () => {
    const validation = Validator.make(
      { day: '2021-01-01 10:00' },
      { day: 'date_format:Y-m-d|after:2020-01-01' },
    )

    expect(validation.errors().keys()).toEqual(['day'])
    expect(validation.errors().get('day')).toHaveLength(1)
  })
})
