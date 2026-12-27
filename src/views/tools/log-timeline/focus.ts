import type { CeidExtractor, RuleItem, SxFyRuleItem, TimelineItem } from './types'
import { indexDictionaries } from './rules'

export type Focus = { ruleId: string; values: string[] } | { sourceId: string; ceid: string }
export interface FocusRules {
  sources: CeidExtractor[]
  dictionary: RuleItem[]
  rules: SxFyRuleItem[]
}

export function focusId(entry: Focus) {
  return 'ruleId' in entry ? 'sf/' + entry.ruleId : JSON.stringify([entry.sourceId, entry.ceid])
}

export function eventFocus(item: TimelineItem): Focus[] {
  if (item.ruleId) return [{ ruleId: item.ruleId, values: [] }]
  return item.sources?.map(source => ({ sourceId: source.id, ceid: item.ceid })) ?? []
}

export function changeFocus(current: Focus[], entries: Focus[], action: 'add' | 'remove' | 'invert') {
  const byId = new Map(current.map(entry => [focusId(entry), entry]))
  for (const entry of entries) {
    const id = focusId(entry)
    if (action === 'remove' || (action === 'invert' && byId.has(id))) byId.delete(id)
    else if (!byId.has(id)) byId.set(id, entry)
  }
  return [...byId.values()]
}

// 只为勾选项建索引。每个事件至多输出一次，即便同一 CEID 命中了多个来源。
export function focusMatcher(entries: Focus[]) {
  const rules = new Map<string, Set<string>>()
  const sources = new Map<string, Set<string>>()
  for (const entry of entries) {
    if ('ruleId' in entry) rules.set(entry.ruleId, new Set(entry.values))
    else {
      const ids = sources.get(entry.ceid) ?? new Set<string>()
      ids.add(entry.sourceId)
      sources.set(entry.ceid, ids)
    }
  }
  return (item: TimelineItem) => {
    if (item.ruleId) {
      const values = rules.get(item.ruleId)
      return !!values && (!values.size || values.has(item.keyValue ?? ''))
    }
    const ids = sources.get(item.ceid)
    return !!ids && !!item.sources?.some(source => ids.has(source.id))
  }
}

export interface Choice {
  entry: Focus
  code: string
  desc: string
  source: string
  color: string
  count: number
  path?: string
}

// 选项始终基于完整解析结果。只在打开关注面板时统计，搜索和勾选复用这些计数。
export function countFocusEvents(events: TimelineItem[]) {
  const rules = new Map<string, number>()
  const sources = new Map<string, Map<string, number>>()
  const totals = new Map<string, number>()
  for (const item of events) {
    if (item.ruleId) rules.set(item.ruleId, (rules.get(item.ruleId) ?? 0) + 1)
    if (!item.sources) continue
    totals.set(item.ceid, (totals.get(item.ceid) ?? 0) + 1)
    for (const source of item.sources) {
      let counts = sources.get(source.id)
      if (!counts) {
        counts = new Map()
        sources.set(source.id, counts)
      }
      counts.set(item.ceid, (counts.get(item.ceid) ?? 0) + 1)
    }
  }
  return { rules, sources, totals }
}

const compare = new Intl.Collator('zh-CN', { numeric: true }).compare
export function focusChoices(config: FocusRules, counts: ReturnType<typeof countFocusEvents>, hitsOnly: boolean) {
  const result: Choice[] = []
  for (const rule of config.rules) {
    const count = counts.rules.get(rule.id) ?? 0
    if (rule.enabled === false || (hitsOnly && !count)) continue
    result.push({ entry: { ruleId: rule.id, values: [] }, code: 'S' + rule.s + 'F' + rule.f,
      desc: rule.desc || '报文', source: '', path: rule.keyPos, color: rule.color, count })
  }
  const lookup = indexDictionaries(config.dictionary)
  const shared = new Set<string>()
  const specific = new Map<string, Set<string>>()
  if (!hitsOnly) {
    for (const rule of config.dictionary) {
      if (rule.enabled === false) continue
      if (!rule.dictionaryId) shared.add(rule.ceid)
      else {
        const ids = specific.get(rule.dictionaryId) ?? new Set<string>()
        ids.add(rule.ceid)
        specific.set(rule.dictionaryId, ids)
      }
    }
  }
  for (const source of config.sources) {
    if (!source.enabled) continue
    const hits = counts.sources.get(source.id)
    const ids = hitsOnly ? hits?.keys() ?? [] : new Set([...shared, ...(specific.get(source.id) ?? [])])
    const sf = 'S' + source.s + 'F' + source.f
    const name = (source.name === sf ? sf : source.name + ' · ' + sf) + ' ' + source.keyPos
    for (const ceid of ids) {
      const rule = lookup(ceid, source.id)
      if (!rule) continue
      result.push({ entry: { sourceId: source.id, ceid }, code: ceid, desc: rule.desc, color: rule.color,
        source: name, count: hits?.get(ceid) ?? 0 })
    }
  }
  return result.sort((a, b) => compare(a.code, b.code))
}

export function keyOptions(events: TimelineItem[], ruleId: string) {
  const counts = new Map<string, number>()
  for (const event of events) {
    if (event.ruleId !== ruleId || event.keyValue == null) continue
    counts.set(event.keyValue, (counts.get(event.keyValue) ?? 0) + 1)
  }
  return counts
}
