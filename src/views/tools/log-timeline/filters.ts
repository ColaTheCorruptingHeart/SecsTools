import type { TimelineItem } from './types'

export const fields = ['sxFy', 'ceid', 'keyValue', 'source'] as const
export type Field = typeof fields[number]
export const labels = { sxFy: 'SxFy', ceid: 'CEID', keyValue: '关键值', source: '规则来源' }

export function emptyFilters() {
  const empty = () => ({ exclude: false, values: [] as string[] })
  return { sxFy: empty(), ceid: empty(), keyValue: empty(), source: empty() }
}
export type Filters = ReturnType<typeof emptyFilters>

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
  return tests.length ? items.filter(item => tests.every(test => test(item))) : items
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
