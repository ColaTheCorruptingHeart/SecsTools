import { expect, it } from 'vitest'
import JSZip from 'jszip'
import { Archive } from '../ai-package/archive'
import { Text } from '@codemirror/state'
import log from '../../../../../docs/log-timeline/focus-demo.txt?raw'
import rules from '../../../../../docs/log-timeline/focus-demo-rules.json'
import { analyzeLogTimelineDetailed } from '../parser'
import { defaults, planExport, type Selection } from '../ai-package/plan'
import { records } from '../ai-package/records'
import { Encoder } from '../ai-package/encode'
import { Clock, describeSml, Dictionary, encodeValue, parseHeader } from '../ai-package/format'

const doc = Text.of(log.replace(/\r/g, '').split('\n'))
const { timeline, blocks } = analyzeLogTimelineDetailed(log, rules.ceidRules, rules.sxfyRules, rules.ceidExtractors)
const files = [{ name: 'focus-demo.txt', order: 1, startLine: 1, endLine: 706 }]
const source = { files, blocks, allEvents: timeline }
const checked = timeline.filter(e => e.ceid === '3101')
const selection: Selection = { scope: 'checked', context: 0, events: timeline, checked, start: null, end: null }
const all = { ...selection, scope: 'all' as const }

it('keeps the original 70 message numbers and all 56 events in both compact views', () => {
  const plan = planExport(source, all)
  expect(plan.summary.source).toEqual({ messages: 70, hits: 40, events: 56 })
  for (const mode of ['minimal', 'standard'] as const) {
    const encoder = new Encoder(plan, rules, mode)
    const lines = Array.from(records(doc, source, all, plan), r => encoder.encode(r).compact)
      .join('').split('\n').filter(l => /^\d/.test(l))
    expect(lines).toHaveLength(mode === 'minimal' ? 40 : 70)
    expect(lines.reduce((n, l) => n + l.split('|').length - 3, 0)).toBe(56)
    expect(lines).toContain('55|127000|<S6F11|report|main:1201|detail:3101')
    expect(encoder.dictionary.text()).toMatch(/main\+detail:1001.*LotStart/)
    expect(encoder.dictionary.text()).toMatch(/chamber:1001.*ChamberStart/)
  }
})

it('keeps selected events distinct from related events and clips context', () => {
  const plan = planExport(source, selection)
  const item = [...records(doc, source, selection, plan)][0]!
  expect(item.message?.selected).toEqual([false, false, true])
  expect(new Encoder(plan, rules, 'deep').encode(item).index).toMatchObject({
    mid: 55, lines: [570, 584], events: [{ line: 570 }, { line: 573 }, { line: 580 }]
  })
  const extended = planExport(source, { ...selection, context: 20 })
  expect(extended.coverage).toEqual([[35, 70]])
  expect(extended.summary.exported).toEqual({ messages: 36, hits: 20, events: 29, selected: 1, core: 1, context: 35 })
})

it('handles marked ranges regardless of filters, rejecting reversed and empty selections', () => {
  const marked = { ...selection, scope: 'marked' as const, start: blocks[50]!, end: blocks[61]!, events: [] }
  expect(planExport(source, marked).summary.exported).toMatchObject({ messages: 12, events: 14, hits: 8 })
  expect(() => planExport(source, { ...marked, start: blocks[63]! })).toThrow(/起始/)
  expect(() => planExport(source, { ...selection, checked: [] })).toThrow(/范围/)
  expect(planExport({ ...source, allEvents: [] }, all).summary.exported.messages).toBe(70)
  expect(defaults().role).toBe('unknown')
})

it('merges overlapping windows but never extends across empty or same-name files', () => {
  const split = [1, 51, 51, 63].map((mid, i) => ({ name: 'same', order: i + 1,
    startLine: blocks[mid - 1]!.startLine, endLine: [541, 541, 631, 706][i]! }))
  const plan = planExport({ ...source, files: split }, { ...selection, checked: timeline.filter(e => e.ruleId === 'alarm'), context: 10 })
  expect(plan.core).toEqual([[51, 51], [57, 57]])
  expect(plan.coverage).toEqual([[51, 62]])
  expect(plan.gaps).toEqual([[1, 50], [63, 70]])
})

it('retains microseconds, explicit days and unknown times without inventing direction', () => {
  expect(parseHeader('[2026-01-02 23:59:59,999999] [Session=01] [System Bytes=0xFF] TX S5F1 W', '')).toMatchObject({
    sxFy: 'S5F1', time: '2026-01-02 23:59:59,999999', session: '01', systemBytes: '0xFF', direction: 'TX', wait: true
  })
  expect(parseHeader('12:00:00', 'S1F1 W')).toMatchObject({ direction: undefined, sxFy: 'S1F1', wait: true })
  const clock = new Clock()
  expect(clock.offset(1)).toBe('?')
  clock.offset(2, '2026-01-02 23:59:59,999999')
  expect(clock.offset(3, '2026-01-03 00:00:00')).toBe('0.001')
  clock.offset(4, '23:59:59')
  expect(clock.offset(5, '00:00:01')).toBe('0')
  expect(clock.bases.map(b => b.mid)).toEqual([2, 4, 5])
})

it('escapes delimiters, handles code collisions, bad SML and long values', () => {
  for (const v of ['', '中文|\\\n\r%7c=a']) expect(decodeURIComponent(encodeValue(v))).toBe(v)
  const dict = new Dictionary(rules)
  dict.code(checked[0]!)
  expect(dict.code({ ...timeline[0]!, ruleId: 'detail:3101' })).toMatch(/^@/)
  expect(describeSml(2, '<L,2 <U4 5>').diagnostics.length).toBeGreaterThan(0)
  expect(describeSml(1, '<A "' + 'a'.repeat(400) + '">.').fields[0]?.originalLength).toBeGreaterThan(256)
})

it.each([[true, true], [true, false], [false, true], [false, false]])(
  'isolates the selected record with raw=%s rules=%s', async (raw, includeRules) => {
    const plan = planExport(source, selection)
    const archive = new Archive({ plan, rules, settings: { ...defaults(), mode: 'minimal', role: 'target',
      raw, rules: includeRules, machineId: 'A', batchId: 'LOT002' } }, 12)
    for (const record of records(doc, source, selection, plan, raw)) archive.add(record)
    const zip = await JSZip.loadAsync(await (await archive.finish()).arrayBuffer(), { checkCRC32: true })
    const read = (path: string) => zip.file(path)!.async('text')
    expect(JSON.parse(await read('manifest.json'))).toMatchObject({ role: 'target', core: [[55, 55]], gaps: [[1, 54], [56, 70]] })
    expect(zip.file('rules.json') != null).toBe(includeRules)
    expect(zip.file('messages.txt')).toBeNull()
    expect(await read('timeline.txt')).toContain('55|0|<S6F11|report|main:1201|detail:3101')
    const index = JSON.parse(await read('index.jsonl'))
    expect(index.events.map((item: { selected: boolean }) => item.selected)).toEqual([false, false, true])
    expect(zip.file(/^raw\//)).toHaveLength(raw ? 1 : 0)
    if (raw) {
      expect(index.raw.lines).toEqual([1, 15])
      expect(await read(index.raw.path)).toBe(doc.sliceString(doc.line(570).from, doc.line(584).to) + '\n')
    } else expect(index.raw).toBeUndefined()
  }
)

it('round trips every source line including non-message text across parts and same-name files', async () => {
  const text = '文件一\n01:00:00 SEND S1F1\n  <A "例子">.  \n01:00:02\n文件二\n01:00:03 SEND S1F2\n<B 0>.'
  const files = [{ name: 'a', order: 2, startLine: 1, endLine: 4 }, { name: 'a', order: 1, startLine: 5, endLine: 7 }]
  const parsed = analyzeLogTimelineDetailed(text, [], [], [], undefined, files)
  const input = { files, blocks: parsed.blocks, allEvents: parsed.timeline }
  const plan = planExport(input, all)
  const archive = new Archive({ plan, rules, settings: { ...defaults(), machineId: '', batchId: '' } }, 25)
  for (const record of records(Text.of(text.split('\n')), input, all, plan)) archive.add(record)
  const zip = await JSZip.loadAsync(await (await archive.finish()).arrayBuffer())
  expect(zip.file(/^raw\//).length).toBeGreaterThan(1)
  const index = (await zip.file('index.jsonl')!.async('text')).trim().split('\n').map(row => JSON.parse(row))
  expect(index[index.length - 1]).toMatchObject({ mid: 2, file: 1, lines: [2, 3], merged: [6, 7] })
  const lines = []
  for (const { raw } of index) {
    lines.push(...(await zip.file(raw.path)!.async('text')).split('\n').slice(raw.lines[0] - 1, raw.lines[1]))
  }
  expect(lines.join('\n')).toBe(text)
})
