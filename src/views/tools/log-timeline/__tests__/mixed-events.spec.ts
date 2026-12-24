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

it('associates distinct events with their source block and exposes extracted values', () => {
  const result = analyzeLogTimelineDetailed(log, config.ceidRules, config.sxfyRules)
  expect(result.timeline.map(item => item.messageId)).toEqual([0, 0, 2, 4])
  expect(result.timeline[2]).toMatchObject({ keyPath: '[0][0]', keyValue: 'START', ceid: '' })
  expect(buildExportedMatchedBlocks(log, result.timeline, true, result.blocks)).toHaveLength(3)
})
