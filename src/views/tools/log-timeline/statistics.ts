import type { TimelineItem } from './types'
import type { Transaction } from './transactions'
import type { LogFileSource } from './files'

interface Frequency {
  label: string
  count: number
  line: number
  nextLine?: number
}

export function summarizeEvents(events: TimelineItem[], files: LogFileSource[], transactions: Record<number, Transaction>) {
  const frequency = new Map<string, Frequency>()
  const transitions = new Map<string, Frequency>()
  const durations: { line: number, ms: number, label: string }[] = []
  const seen = new Set<number>()
  let previous: { label: string, line: number, file: number } | undefined
  let file = 0
  let total = 0
  function add(map: Map<string, Frequency>, label: string, line: number, nextLine?: number) {
    const row = map.get(label)
    if (row) row.count++
    else map.set(label, { label, count: 1, line, nextLine })
  }
  for (const item of events) {
    if (item.messageId == null || item.type === 'RangeMarker') continue
    while (file < files.length && files[file]!.endLine < item.line) file++
    const label = item.ceid ? item.sxFy + ' · CEID ' + item.ceid : item.sxFy
    add(frequency, label, item.line)
    if (previous?.file === file) add(transitions, previous.label + ' → ' + label, previous.line, item.line)
    previous = { file, line: item.line, label }
    const pair = transactions[item.messageId]
    if (pair?.elapsed == null || pair.peer == null || seen.has(item.messageId)) continue
    seen.add(item.messageId)
    seen.add(pair.peer)
    durations.push({ line: item.line, ms: pair.elapsed, label: '会话 ' + pair.session + ' · ' + pair.system })
    total += pair.elapsed
  }
  const byCount = (map: Map<string, Frequency>) => Array.from(map.values()).sort((a, b) => b.count - a.count)
  return { frequency: byCount(frequency), transitions: byCount(transitions),
    durations: durations.sort((a, b) => b.ms - a.ms), average: durations.length ? total / durations.length : 0 }
}
