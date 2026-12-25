import { describe, expect, it } from 'vitest'
import { indexDictionaries, legacyExtractors, readRuleConfig } from '../rules'
import { analyzeLogTimeline } from '../parser'
import { inspectMessage } from '../inspect'

const sources = legacyExtractors().map(source => ({ ...source, enabled: true }))
const shared = { ceid: '21', desc: 'Shared', color: '#001122' }
const local = { ...shared, dictionaryId: 's6f3', desc: 'Local', color: '#334455' }
const log = '10:00:01 RECV S6F11 W\n<L,2 <U4 1> <U4 21>>\n10:00:02 RECV S6F3 W\n<L,2 <U4 1> <U4 21>>'
const config = { schemaVersion: 3, ceidExtractors: sources, ceidRules: [shared, local], sxfyRules: [] }

describe('per-source CEID dictionaries', () => {
  it('uses the same precedence for worker analysis, colors and previews regardless of dictionary order', () => {
    for (const rulesList of [[shared, local], [local, shared]]) {
      const lookup = indexDictionaries(rulesList)
      expect(lookup('21', 's6f3')?.color).toBe(local.color)
      expect(lookup('21', 's6f11')?.color).toBe(shared.color)
      expect(analyzeLogTimeline(log, rulesList, [], sources).map(e => [e.desc, e.dictionaryId]))
        .toEqual([['Shared', undefined], ['Local', 's6f3']])
      const sample = { rulesList, sxfyList: [], ceidExtractors: sources, logContent: 'S6F3 W\n<L,2 <U4 1> <U4 21>>' }
      expect(inspectMessage(sample).preview[0]?.reason).toContain('命中 Local')
    }
  })

  it('does not leak private entries and falls back only to enabled shared entries', () => {
    const disabled = { ...local, enabled: false }
    expect(analyzeLogTimeline(log, [local], [], sources).map(e => e.sxFy)).toEqual(['S6F3'])
    expect(analyzeLogTimeline(log, [disabled, shared], [], sources).map(e => e.desc)).toEqual(['Shared', 'Shared'])
    expect(analyzeLogTimeline(log, [disabled, { ...shared, enabled: false }], [], sources)).toHaveLength(0)
  })

  it('preserves all matching sources and uses the first private description, color and line', () => {
    const extra = { ...sources[0]!, id: 'other', keyPos: '[0][0]' }
    const last = { ...sources[0]!, id: 'last' }
    const events = analyzeLogTimeline(log.replace('<U4 1>', '<U4 21>'),
      [shared, { ...local, dictionaryId: extra.id }, { ...shared, dictionaryId: last.id }], [],
      [sources[0]!, extra, last])
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ desc: 'Local', dictionaryId: 'other', ceid: '21' })
    expect(events[0]?.sources?.map(row => row.id)).toEqual(['s6f11', 'other', 'last'])
  })

  it('round trips v3 and rejects orphan, duplicate, empty and mismatched entries without mutating input', () => {
    const normalized = readRuleConfig(config)
    expect(readRuleConfig(JSON.parse(JSON.stringify(normalized)))).toEqual(normalized)
    expect(shared).not.toHaveProperty('dictionaryId')
    expect(normalized.ceidRules[0]?.enabled).toBe(true)
    for (const invalid of [[local, local], [shared, shared], [{ ...shared, ceid: ' ' }],
      [{ ...local, dictionaryId: 'unknown' }], [{ ...local, dictionaryId: '' }]]) {
      expect(() => readRuleConfig({ ...config, ceidRules: invalid })).toThrow()
    }
    expect(() => readRuleConfig({ ...config, schemaVersion: 2 })).toThrow()
  })
})
