import { expect, it } from 'vitest'
import log from '../../../../../docs/log-timeline/mixed-events.txt?raw'
import config from '../../../../../docs/log-timeline/legacy-rules.json'
import { analyzeLogTimelineDetailed } from '../parser'
import { readRuleConfig } from '../rules'
import { emptyFilters, filterEvents, filterOptions } from '../filters'

const sources = readRuleConfig(config).ceidExtractors.map(row => ({ ...row, enabled: true }))
const { timeline } = analyzeLogTimelineDetailed(log, config.ceidRules, config.sxfyRules, sources)

it('combines dimensions, counts other filters, and keeps hidden selections removable', () => {
  const filters = emptyFilters()
  filters.sxFy.values = ['S6F11', 'S6F3']
  expect(filterEvents(timeline, filters)).toHaveLength(4)
  filters.ceid.values = ['1001']
  expect(filterEvents(timeline, filters).map(row => row.line)).toEqual([4, 18])
  filters.ceid.values = ['1002']
  expect(filterOptions(timeline, filters, 'ceid', new Map()).map(row => row.count)).toEqual([2, 0])
  filters.sxFy.values = []
  expect(filterEvents(timeline, filters).map(row => row.line)).toEqual([36])
})

it('excludes matches only and filters extracted values independently of descriptions', () => {
  const filters = emptyFilters()
  filters.sxFy = { exclude: true, values: ['S6F11'] }
  expect(filterEvents(timeline, filters).map(row => row.line)).toEqual([18, 24, 36])
  filters.keyValue.values = ['START']
  expect(filterEvents(timeline.map(row => ({ ...row, desc: '' })), filters).map(row => row.line)).toEqual([24])
  filters.keyValue.values = []
  filters.source.values = ['ceid/custom']
  expect(filterEvents(timeline, filters).map(row => row.line)).toEqual([36])
})
