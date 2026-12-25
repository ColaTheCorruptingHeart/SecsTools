import { expect, it } from 'vitest'
import log from '../../../../../docs/log-timeline/mixed-events.txt?raw'
import { buildLogMessageBlocks, splitLogLines } from '../parser'
import { firstVisibleHit, hitAt, searchLog } from '../search'

const lines = Uint32Array.from(buildLogMessageBlocks(splitLogLines(log)).flatMap(b => [b.startLine, b.endLine]))
const input = { text: log, lines, query: 'lot001', regex: false, wholeWord: false, matchCase: false }

it('counts positions separately from messages and normalizes CRLF for the editor', () => {
  const result = searchLog({ ...input, text: log.replace(/\r?\n/g, '\r\n') })
  expect(result.count).toBe(4)
  expect(result.messageCount).toBe(3)
  expect([...result.messages]).toEqual([1, 0, 1, 0, 0, 1])
  expect(hitAt(result, 0).from).toBe(log.replaceAll('\r', '').indexOf('LOT001'))
  expect(searchLog({ ...input, scope: Uint8Array.of(1, 1) }).count).toBe(2)
  expect(searchLog({ ...input, matchCase: true }).count).toBe(0)
})

it('supports literal punctuation, Unicode whole words, regex and unassigned text', () => {
  const base = { ...input, text: 'x. 字 100 1001 字符', lines: new Uint32Array() }
  expect(searchLog({ ...base, query: '.' })).toMatchObject({ count: 1, messageCount: 0 })
  expect(searchLog({ ...base, query: '字', wholeWord: true }).count).toBe(1)
  expect(searchLog({ ...base, query: '100', wholeWord: true }).count).toBe(1)
  expect(searchLog({ ...base, query: '1[0-9]+', regex: true }).count).toBe(2)
  expect(searchLog({ ...base, query: '^', regex: true }).count).toBe(0)
  expect(() => searchLog({ ...base, query: '[', regex: true })).toThrow()
})

it('finds viewport matches across chunk boundaries', () => {
  const result = searchLog({ ...input, text: 'ab'.repeat(20000), query: 'ab' })
  expect(firstVisibleHit(result, 32767)).toBe(16383)
  expect(hitAt(result, 16384)).toEqual({ from: 32768, to: 32770 })
})
