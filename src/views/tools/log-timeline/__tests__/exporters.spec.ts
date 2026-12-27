import { Text } from '@codemirror/state'
import { expect, it } from 'vitest'
import { buildUniqueFileName, countMessages, prepareTimelineExport } from '../exporters'

const request = {
  doc: Text.of(['10:00:00 SEND S1F1 W', '10:00:01 RECV S1F2']),
  blocks: [1, 2].map(line => ({ startLine: line, contentStartLine: line, endLine: line })),
  files: ['first.log', 'second.log'].map((name, i) => ({ name, order: i + 1, startLine: i + 1, endLine: i + 1 })),
  sourceNames: new Map([['sf/status', '设备状态']]),
  keepTime: false,
  events: [0, 1].map(messageId => ({
    messageId, line: messageId + 1, time: '', sxFy: 'S1F' + (messageId + 1), type: 'SxFy' as const,
    desc: '包含,"引号"', keyValue: '=1+1', ruleId: 'status', ceid: ''
  }))
}

it('keeps a message together at the export batch boundary and strips time on request', async () => {
  const events = [...Array(2049).fill(request.events[0]), request.events[1]!]
  expect(countMessages(events)).toBe(2)
  const result = await prepareTimelineExport({ ...request, events, format: 'zip' }, () => false)
  expect(result?.text).toBe('S1F1 W\n\nS1F2\n')
  expect(result?.commands.map(c => c.text)).toEqual(['S1F1 W', 'S1F2'])
})

it('removes bracketed and split time headers without duplicating the SxFy line', async () => {
  const doc = Text.of(['[10:00:00] TX S01 F 01 W', 'S1F1', '10:00:01.222 [worker] RX S1F2'])
  const blocks = [
    { startLine: 1, contentStartLine: 1, endLine: 2 },
    { startLine: 3, contentStartLine: 3, endLine: 3 }
  ]
  const result = await prepareTimelineExport({ ...request, doc, blocks, format: 'log' }, () => false)
  expect(result?.text).toBe('S1F1 W\n\nS1F2\n')
})

it('escapes CSV fields, protects spreadsheet cells and reports original and merged lines', async () => {
  const result = await prepareTimelineExport({ ...request, format: 'csv' }, () => false)
  expect(result?.text.startsWith('\uFEFF时间,SxFy,')).toBe(true)
  expect(result?.text).toContain('"\'=1+1","包含,""引号""","设备状态"')
  expect(result?.text).toContain('"second.log","1","2"\r\n')
})

it('prevents numbered duplicates overwriting other command files', () => {
  const names = new Map<string, number>()
  expect(['cmd', 'cmd_001', 'cmd', 'cmd_002'].map(name => buildUniqueFileName(name, names)))
    .toEqual(['cmd.txt', 'cmd_001.txt', 'cmd_002.txt', 'cmd_002_001.txt'])
})
