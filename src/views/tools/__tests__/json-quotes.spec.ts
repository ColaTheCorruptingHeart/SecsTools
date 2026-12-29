import { describe, expect, it } from 'vitest'
import { convertJsonQuotes } from '../jsonQuotes'

describe('convertJsonQuotes', () => {
  it('preserves indentation, numeric spelling and duplicate keys', () => {
    const input = "{\n  'n': 9007199254740993, 'n': 1.20e-3,\n  'rows': [{'name': ''}]\n}"
    expect(convertJsonQuotes(input)).toBe('{\n  "n": 9007199254740993, "n": 1.20e-3,\n  "rows": [{"name": ""}]\n}')
  })

  it('handles apostrophes, embedded double quotes and escaped backslashes', () => {
    const input = String.raw`{'a\'b': 'it\'s "OK"', "name": "O'Brien", 'path': 'C:\\temp\\', 's': '\"\\\''}`
    const converted = convertJsonQuotes(input)!
    expect(JSON.parse(converted)).toEqual({
      "a'b": 'it\'s "OK"',
      name: "O'Brien",
      path: 'C:\\temp\\',
      s: "\"\\'"
    })
    expect(convertJsonQuotes(converted)).toBe(converted)
  })

  it('leaves double-quoted text and escape sequences intact', () => {
    const input = String.raw`{"name":"it's \"quoted\"","sample":"{'a': 1}","line":"a\n\u0041"}`
    expect(convertJsonQuotes(input)).toBe(input)
  })

  it('does not return a partial conversion when a quote is unclosed', () => {
    expect(convertJsonQuotes("{'key': 'incomplete}")).toBeNull()
    expect(convertJsonQuotes("{'key': \"incomplete}")).toBeNull()
    expect(convertJsonQuotes("'ends with a backslash\\")).toBeNull()
  })
})
