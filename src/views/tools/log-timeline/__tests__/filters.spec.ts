import { expect, it } from 'vitest'
import log from '../../../../../docs/log-timeline/mixed-events.txt?raw'
import config from '../../../../../docs/log-timeline/legacy-rules.json'
import { analyzeLogTimelineDetailed } from '../parser'
import { readRuleConfig } from '../rules'
import { emptyFilters, filterEvents, filterOptions } from '../filters'
import { changeFocus, countFocusEvents, eventFocus, focusChoices, keyOptions } from '../focus'

const sources = readRuleConfig(config).ceidExtractors.map(row => ({ ...row, enabled: true }))
const { timeline } = analyzeLogTimelineDetailed(log, config.ceidRules, config.sxfyRules, sources)

it('keeps rule keys local, unions sources and intersects advanced filters without changing order', () => {
  const filters = emptyFilters()
  filters.focus = [{ ruleId: 'command', values: ['START'] }, { sourceId: 's6f3', ceid: '1001' }]
  const data = [...timeline, { ...timeline[3]!, keyValue: 'STOP' }, { ...timeline[3]!, ruleId: 'other' }]
  expect(keyOptions(data, 'command')).toEqual(new Map([['START', 1], ['STOP', 1]]))
  expect(filterEvents(data, filters).map(item => item.line)).toEqual([18, 24])
  filters.focus = changeFocus(filters.focus, eventFocus(timeline[3]!), 'add')
  expect(filters.focus[0]).toEqual({ ruleId: 'command', values: ['START'] })
  filters.sxFy.values = ['S2F41']
  expect(filterEvents(data, filters)).toEqual([timeline[3]])
  expect(filterOptions(data, filters, 'sxFy', new Map()).map(row => row.value)).toEqual(['S2F41', 'S6F3'])
  filters.paused = true
  expect(filterEvents(data, filters)).toHaveLength(3)
  filters.paused = false
  filters.focus = changeFocus(filters.focus, eventFocus(timeline[3]!), 'invert')
  expect(filterEvents(data, filters)).toHaveLength(0)
})

it('does not count a merged CEID twice and uses the effective dictionary for each source', () => {
  const extra = { ...sources[0]!, id: 'second', name: '第二来源' }
  const dictionary = [...config.ceidRules, { ...config.ceidRules[0]!, dictionaryId: extra.id, desc: '专属' }]
  const active = [...sources, extra]
  const data = analyzeLogTimelineDetailed(log, dictionary, config.sxfyRules, active).timeline
  const counts = countFocusEvents(data)
  const rules = { sources: active, rules: config.sxfyRules, dictionary }
  const options = focusChoices(rules, counts, true)
  expect(options.filter(row => row.code === '1001').map(row => row.desc)).toEqual(['LotStart', 'LotStart', '专属'])
  expect(counts.totals.get('1001')).toBe(2)
  expect(focusChoices(rules, counts, false).filter(row => !row.count)).toHaveLength(4)
  const filters = emptyFilters()
  filters.focus = eventFocus(data[1]!)
  expect(filters.focus).toHaveLength(2)
  expect(filterEvents(data, filters)).toEqual([data[1]])
  filters.focus = changeFocus(filters.focus, [filters.focus[0]!], 'remove')
  expect(filterEvents(data, filters)).toEqual([data[1]])
})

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
