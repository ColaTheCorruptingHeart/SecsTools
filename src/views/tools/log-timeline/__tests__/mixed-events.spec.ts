import { legacyExtractors, readRuleConfig } from '../rules'
import { expect, it } from 'vitest'
import log from '../../../../../docs/log-timeline/mixed-events.txt?raw'
import config from '../../../../../docs/log-timeline/legacy-rules.json'
import { analyzeLogTimelineDetailed } from '../parser'
import { buildExportedMatchedBlocks } from '../exporters'

it.each([
  ['S6F11', [1, 4, 24, 38], 3],
  ['S6F3', [1, 18, 24, 38], 4],
  ['CUSTOM', [1, 24, 36, 38], 4]
] as const)('preserves legacy %s matches and export groups', (mode, lines, count) => {
  const result = analyzeLogTimelineDetailed(log, config.ceidRules, config.sxfyRules, mode, config.customCeidRule)
  expect(result.messageCount).toBe(6)
  expect(result.diagnostics).toEqual([])
  expect(result.timeline.map(item => item.line)).toEqual(lines)
  expect(buildExportedMatchedBlocks(log, result.timeline, true)).toHaveLength(count)
})

it('migrates without activating dormant sources and round trips v2', () => {
  const v2 = readRuleConfig(config)
  expect(v2.ceidExtractors.map(row => row.enabled)).toEqual([true, false, false])
  expect(readRuleConfig(JSON.parse(JSON.stringify(v2)))).toEqual(v2)
  expect(readRuleConfig({ ...v2, ceidExtractors: [] }).ceidExtractors).toEqual([])
  expect(() => readRuleConfig({ ...v2, schemaVersion: 4 })).toThrow()
  expect(() => readRuleConfig({ ...v2, ceidExtractors: [{ ...v2.ceidExtractors[0], keyPos: 'x[1]' }] })).toThrow()
  const rules = v2.ceidExtractors.map(row => ({ ...row, enabled: true }))
  const result = analyzeLogTimelineDetailed(log, v2.ceidRules, v2.sxfyRules, rules)
  expect(result.timeline.map(row => row.line)).toEqual([1, 4, 18, 24, 36, 38])
  expect(buildExportedMatchedBlocks(log, result.timeline, true, result.blocks)).toHaveLength(5)
})

it('deduplicates only equal IDs inside the same message and keeps every source', () => {
  const rules = legacyExtractors()
  const extra = { ...rules[0]!, keyPos: '[0][0]', id: 'second' }
  const analyze = (id: number, enabled = true) => analyzeLogTimelineDetailed(
    log.replace('<U4 1>', '<U4 ' + id + '>'), config.ceidRules, [], [...rules, { ...extra, enabled }]
  ).timeline
  expect(analyze(1001)).toHaveLength(1)
  expect(analyze(1001)[0]?.sources?.map(row => row.line)).toEqual([4, 3])
  expect(analyze(1002).map(row => row.ceid)).toEqual(['1001', '1002'])
  expect(analyze(1002, false)).toHaveLength(1)
})

it('associates distinct events with their source block and exposes extracted values', () => {
  const result = analyzeLogTimelineDetailed(log, config.ceidRules, config.sxfyRules)
  expect(result.timeline.map(item => item.messageId)).toEqual([0, 0, 2, 4])
  expect(result.timeline[2]).toMatchObject({ keyPath: '[0][0]', keyValue: 'START', ceid: '' })
  expect(buildExportedMatchedBlocks(log, result.timeline, true, result.blocks)).toHaveLength(3)
})
