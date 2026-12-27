import type { TimelineItem } from './types'
import { focusMatcher, type Focus } from './focus'

export const fields = ['sxFy', 'ceid', 'keyValue', 'source'] as const
export type Field = typeof fields[number]
export const labels = { sxFy: 'SxFy', ceid: 'CEID', keyValue: '关键值', source: '规则来源' }

export function emptyFilters() {
  const empty = () => ({ exclude: false, values: [] as string[] })
  return { sxFy: empty(), ceid: empty(), keyValue: empty(), source: empty(), focus: [] as Focus[], paused: false }
}
export type Filters = ReturnType<typeof emptyFilters>
export type FilterPreset = { name: string; filters: Filters }

export function cloneFilters(filters: Filters): Filters {
  return JSON.parse(JSON.stringify(filters))
}

export function filterSummary(filters: Filters) {
  const parts = fields.filter(key => filters[key].values.length).map(key =>
    (filters[key].exclude ? '排除 ' : '') + labels[key] + ' × ' + filters[key].values.length)
  if (filters.focus.length) parts.unshift((filters.paused ? '已暂停关注' : '关注') + ' × ' + filters.focus.length)
  return parts.join(' · ') || '全部事件'
}

function sourceKeys(item: TimelineItem) {
  if (item.sources) return item.sources.map(source => 'ceid/' + source.id)
  return item.ruleId ? ['sf/' + item.ruleId] : []
}

function values(item: TimelineItem, field: Field) {
  if (field === 'source') return sourceKeys(item)
  const value = item[field]
  return value ? [value] : []
}

export function filterEvents(items: TimelineItem[], filters: Filters, ignore?: Field) {
  const tests = fields.filter(field => field !== ignore && filters[field].values.length).map(field => {
    const selected = new Set(filters[field].values)
    const exclude = filters[field].exclude
    return (item: TimelineItem) => {
      const matched = field === 'source'
        ? sourceKeys(item).some(key => selected.has(key))
        : selected.has(item[field] ?? '')
      return matched !== exclude
    }
  })
  if (!filters.paused && filters.focus.length) tests.unshift(focusMatcher(filters.focus))
  if (!tests.length) return items
  return tests.length === 1 ? items.filter(tests[0]!) : items.filter(item => tests.every(test => test(item)))
}

const collator = new Intl.Collator('zh-CN', { numeric: true })
export function filterOptions(items: TimelineItem[], filters: Filters, field: Field, names: Map<string, string>) {
  const counts = new Map<string, number>()
  for (const item of filterEvents(items, filters, field)) {
    for (const key of values(item, field)) counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  for (const key of filters[field].values) {
    if (!counts.has(key)) counts.set(key, 0)
  }
  return Array.from(counts, ([value, count]) => ({
    value, count, label: field === 'source' ? names.get(value) ?? value : value
  })).sort((a, b) => collator.compare(a.label, b.label))
}
