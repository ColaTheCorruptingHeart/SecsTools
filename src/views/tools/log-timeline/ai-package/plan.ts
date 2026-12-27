import type { LogFileSource } from '../files'
import type { LogMessageBlock, LogTimelineWorkerRequest, TimelineItem } from '../types'

export function snapshotRules(request: LogTimelineWorkerRequest) {
  // createParseWorkerRequest 已为本次解析复制规则。快照不持有整份日志。
  return {
    schemaVersion: request.rulesList.some(rule => rule.dictionaryId) ? 3 : 2,
    ceidRules: request.rulesList,
    ceidExtractors: request.ceidExtractors,
    sxfyRules: request.sxfyList
  }
}

export type RuleSnapshot = ReturnType<typeof snapshotRules>
export type Scope = 'all' | 'visible' | 'checked' | 'marked'
export type Settings = {
  role: 'unknown' | 'golden' | 'target'
  mode: 'minimal' | 'standard' | 'deep'
  raw: boolean
  rules: boolean
  equipment: string
  version: string
  recipe: string
  note: string
}

export function defaults(): Settings {
  return { role: 'unknown', mode: 'standard', raw: true, rules: true,
    equipment: '', version: '', recipe: '', note: '' }
}

export interface Source {
  blocks: LogMessageBlock[]
  files: LogFileSource[]
  allEvents: TimelineItem[]
}

export interface Selection {
  scope: Scope
  context: number
  events: TimelineItem[]
  checked: TimelineItem[]
  start: LogMessageBlock | null
  end: LogMessageBlock | null
}

type Span = [number, number]

function append(ranges: Span[], first: number, last: number) {
  const prev = ranges[ranges.length - 1]
  if (prev && prev[1] + 1 >= first) prev[1] = Math.max(prev[1], last)
  else ranges.push([first, last])
}

// 导出区间从 1 开始，包含两端。筛选和勾选保留原事件的顺序与对象引用。
export function planExport({ blocks, files, allEvents }: Source, selection: Selection) {
  const { scope, start, end } = selection
  const seeds = scope === 'checked' ? selection.checked : scope === 'visible' ? selection.events : null
  const context = seeds ? selection.context : 0
  if (!Number.isSafeInteger(context) || context < 0) throw Error('请输入非负整数作为上下文条数')
  if (!blocks.length) throw Error('没有可导出的报文')
  const core: Span[] = []
  if (seeds) {
    for (const event of seeds) {
      if (event.type === 'RangeMarker') continue
      if (event.messageId == null || !blocks[event.messageId]) throw Error('事件已失效，请重新分析')
      append(core, event.messageId + 1, event.messageId + 1)
    }
    if (!core.length) throw Error('当前范围没有可导出的事件')
  } else if (scope === 'marked') {
    if (!start || !end) throw Error('请先标记起始和结束报文')
    const first = blocks.findIndex(b => b.startLine === start.startLine)
    const last = blocks.findIndex(b => b.startLine === end.startLine)
    if (first < 0 || last < 0) throw Error('标记已失效，请重新标记')
    if (first > last) throw Error('起始报文应在结束报文之前')
    core.push([first + 1, last + 1])
  } else core.push([1, blocks.length])

  const coverage: Span[] = []
  let next = 0
  let cursor = 0
  const sources = files.map(file => {
    const first = next + 1
    while (next < blocks.length && blocks[next]!.startLine <= file.endLine) next++
    // 同一核心区间也可能横跨多个文件。分别扩展后再合并。
    while (cursor < core.length && first <= next) {
      const [a, b] = core[cursor]!
      if (a > next) break
      append(coverage, Math.max(first, a - context), Math.min(next, b + context))
      if (b > next) break
      cursor++
    }
    return { ...file, first, last: next }
  })
  if (next !== blocks.length || !coverage.length) throw Error('报文与来源文件不一致，请重新导入')
  const gaps: Span[] = []
  let last = 0
  for (const [a, b] of coverage) {
    if (a > last + 1) gaps.push([last + 1, a - 1])
    last = b
  }
  if (last < blocks.length) gaps.push([last + 1, blocks.length])
  const size = (ranges: Span[]) => ranges.reduce((n, [a, b]) => n + b - a + 1, 0)
  const messages = size(coverage)
  const primary = size(core)
  let sourceHits = 0
  let hits = 0
  let events = 0
  let prev = 0
  let range = 0
  for (const item of allEvents) {
    const mid = item.messageId! + 1
    while (coverage[range] && coverage[range]![1] < mid) range++
    const included = coverage[range] && coverage[range]![0] <= mid
    if (included) events++
    if (mid !== prev) {
      sourceHits++
      if (included) hits++
      prev = mid
    }
  }
  const summary = {
    source: { messages: blocks.length, hits: sourceHits, events: allEvents.length },
    exported: { messages, hits, events, selected: seeds?.length ?? events, core: primary, context: messages - primary }
  }
  return { scope, context, core, coverage, gaps, sources, summary }
}

export type Plan = ReturnType<typeof planExport>
