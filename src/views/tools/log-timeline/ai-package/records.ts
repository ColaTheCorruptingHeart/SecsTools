import type { Text } from '@codemirror/state'
import type { TimelineItem } from '../types'
import type { Plan, Selection, Source } from './plan'

export interface RecordBlock {
  file: number
  start: number
  end: number
  text: string
  message?: {
    mid: number
    core: boolean
    content: string
    events: TimelineItem[]
    selected: boolean[]
  }
}

// 只复制当前批次，索引中的行号始终指向原始导入文档。
export function* records(doc: Text, source: Source, selection: Selection, plan: Plan, body = true) {
  const { blocks, allEvents } = source
  const { scope } = plan
  const seeds = scope === 'checked' ? selection.checked : scope === 'visible' ? selection.events : null
  let seed = 0
  let event = 0
  let core = 0
  let coverage = 0
  for (const file of plan.sources) {
    const part = (start: number, end: number): RecordBlock => ({
      file: file.order, start, end, text: body ? doc.sliceString(doc.line(start).from, doc.line(end).to) : doc.line(start).text
    })
    let line = file.startLine
    for (let mid = file.first; mid <= file.last; mid++) {
      const block = blocks[mid - 1]!
      const end = Math.min(block.endLine, file.endLine)
      if (line < block.startLine && scope === 'all') yield part(line, block.startLine - 1)
      line = end + 1
      while (plan.coverage[coverage] && plan.coverage[coverage]![1] < mid) coverage++
      if (!plan.coverage[coverage] || mid < plan.coverage[coverage]![0]) continue
      while (plan.core[core] && plan.core[core]![1] < mid) core++
      const primary = !!plan.core[core] && mid >= plan.core[core]![0]
      const events: TimelineItem[] = []
      const selected: boolean[] = []
      while (event < allEvents.length && allEvents[event]!.messageId! < mid) {
        const item = allEvents[event++]!
        if (item.messageId !== mid - 1) continue
        events.push(item)
        const match = !seeds || seeds[seed] === item
        selected.push(match)
        if (match && seeds) seed++
      }
      const record = part(block.startLine, end)
      record.message = { mid, core: primary, content: doc.line(block.contentStartLine).text, events, selected }
      yield record
    }
    if (line <= file.endLine && scope === 'all') yield part(line, file.endLine)
  }
  if (seeds && seed !== seeds.length) throw Error('所选事件与解析结果不匹配，请重新选择')
}
