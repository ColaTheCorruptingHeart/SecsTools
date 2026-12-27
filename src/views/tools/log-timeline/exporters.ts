import { buildLogMessageBlocks, findBlockByLine, splitLogLines } from './parser'
import { matchHeaderLine, matchStandaloneSfLine } from '../secs-log/log-dialect'
import type { Text } from '@codemirror/state'
import type { LogFileSource } from './files'
import type { ExportedMatchedBlock, LogMessageBlock, TimelineItem } from './types'

export function normalizeExportIndentation(line: string) {
  const trimmedRight = line.replace(/\s+$/, '')
  const trimmed = trimmedRight.trimStart()

  if (!trimmed || (trimmed[0] !== '<' && trimmed[0] !== '>')) {
    return trimmedRight
  }

  const leadingWhitespace = trimmedRight.slice(0, trimmedRight.length - trimmed.length)
  const visualIndentWidth = leadingWhitespace.replace(/\t/g, '    ').length
  const indentLevel = visualIndentWidth > 0 ? Math.max(1, Math.round(visualIndentWidth / 4)) : 0

  return `${'  '.repeat(indentLevel)}${trimmed}`
}

function removeLogHeader(lines: string[]) {
  const first = lines[0]?.trim()
  if (!first) return
  const header = matchHeaderLine(first, null)?.value
  if (!header) return
  const wait = /S\d+\s*F\s*\d+\s+W\b/i.test(first)
  // 部分日志在时间头后会重写一行独立的 SxFy。
  const next = lines[1]?.trim()
  if (next && matchStandaloneSfLine(next, null)?.value === header.sfName) {
    lines.shift()
    if (wait && !/\sW\b/i.test(next)) lines[0] = next.replace(/([.;]?)$/, ' W$1')
    return
  }
  lines[0] = header.sfName + (wait ? ' W' : '')
}

function extractSxFyName(item: TimelineItem) {
  if (item.sxFy) {
    return item.sxFy
  }

  const match = item.ceid.match(/S\d+F\d+/)
  return match?.[0] || 'UnknownSxFy'
}

function normalizeFileNameSegment(value: string, fallback: string) {
  const normalized = value
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .trim()

  return normalized || fallback
}

export function buildExportedMatchedBlocks(logContent: string | Text, timelineItems: TimelineItem[], includeTimeLine: boolean, index?: LogMessageBlock[]) {
  const lines = typeof logContent === 'string' ? splitLogLines(logContent) : undefined
  const blocks = index ?? buildLogMessageBlocks(lines ?? splitLogLines(logContent.toString()))
  const blockMap = new Map<number, { block: LogMessageBlock, items: TimelineItem[] }>()

  timelineItems.forEach(item => {
    const block = item.messageId == null ? findBlockByLine(blocks, item.line) : blocks[item.messageId]
    if (!block) {
      return
    }

    const uniqueKey = block.contentStartLine
    const existing = blockMap.get(uniqueKey)
    if (existing) {
      existing.items.push(item)
      return
    }

    blockMap.set(uniqueKey, {
      block,
      items: [item]
    })
  })

  const exportedBlocks: ExportedMatchedBlock[] = []

  blockMap.forEach(({ block, items }, uniqueKey) => {
    const namingItem = items.find(item => item.type === 'CEID') || items[0]
    if (!namingItem) {
      return
    }

    const exportStartLine = includeTimeLine ? block.startLine : block.contentStartLine
    const exportLines = typeof logContent === 'string'
      ? lines!.slice(exportStartLine - 1, block.endLine)
      : logContent.sliceString(logContent.line(exportStartLine).from, logContent.line(block.endLine).to).split('\n')

    if (!includeTimeLine) removeLogHeader(exportLines)

    const text = exportLines
      .map(normalizeExportIndentation)
      .join('\n')
      .trimEnd()

    if (!text) {
      return
    }

    const ceidItem = items.find(item => item.type === 'CEID')
    exportedBlocks.push({
      uniqueKey,
      block,
      items,
      sxFy: extractSxFyName(namingItem),
      desc: namingItem.desc,
      ceid: ceidItem?.ceid || '',
      text
    })
  })

  return exportedBlocks
}

export function buildCommandFileBaseName(block: ExportedMatchedBlock) {
  const segments = [
    normalizeFileNameSegment(block.sxFy, 'UnknownSxFy'),
    normalizeFileNameSegment(block.desc, '未命名')
  ]

  if (block.ceid) {
    segments.push(normalizeFileNameSegment(block.ceid, 'CEID'))
  }

  return segments.join('_')
}

export function buildUniqueFileName(baseName: string, nameCounter: Map<string, number>) {
  let count = nameCounter.get(baseName) ?? 0
  let candidate = baseName
  while (nameCounter.has(candidate)) {
    candidate = baseName + '_' + String(++count).padStart(3, '0')
  }
  nameCounter.set(baseName, count)
  nameCounter.set(candidate, 0)
  return candidate + '.txt'
}

// 筛选保留报文顺序，同一报文的事件始终相邻。
export function countMessages(items: TimelineItem[]) {
  let count = 0
  let previous: number | undefined
  for (const item of items) {
    if (item.messageId !== previous) count++
    previous = item.messageId
  }
  return count
}

export type TimelineFormat = 'log' | 'zip' | 'csv'

interface ExportRequest {
  doc: Text
  blocks: LogMessageBlock[]
  files: LogFileSource[]
  sourceNames: Map<string, string>
  events: TimelineItem[]
  format: TimelineFormat
  keepTime: boolean
}

function csvField(value: string | number) {
  const text = String(value)
  // 日志与规则都可能包含表格软件会作为公式执行的文本。
  const prefix = /^\s*[=+\-@]/.test(text) ? "'" : ''
  return '"' + prefix + text.replace(/"/g, '""') + '"'
}

function csvRow(item: TimelineItem, file: LogFileSource | undefined, names: Map<string, string>) {
  const source = item.sources?.map(row => names.get('ceid/' + row.id) ?? row.id).join(' / ')
    ?? names.get('sf/' + item.ruleId) ?? ''
  return [item.time, item.sxFy, item.type ?? '', item.ceid, item.keyValue ?? '', item.desc, source,
    item.keyPath ?? item.sources?.map(row => row.path).join(' / ') ?? '',
    file?.name ?? '', file ? item.line - file.startLine + 1 : '', item.line].map(csvField).join(',')
}

export async function prepareTimelineExport(request: ExportRequest, cancelled: () => boolean) {
  const { events, files, doc, blocks, keepTime, sourceNames, format } = request
  const csv = format === 'csv'
  const chunks: string[] = []
  const commands: { name: string, text: string }[] = []
  const names = new Map<string, number>()
  let file = 0
  let count = 0
  let deadline = performance.now() + 12
  if (csv) chunks.push('\uFEFF时间,SxFy,事件类型,CEID,关键值,描述,规则来源,路径,文件,原行号,合并行号')
  for (let start = 0; start < events.length;) {
    let end = Math.min(start + 2048, events.length)
    // 不在一条报文中间分批，避免重复导出同一报文。
    while (end < events.length && events[end]!.messageId === events[end - 1]!.messageId) end++
    const batch = events.slice(start, end)
    if (csv) {
      chunks.push(batch.map(item => {
        while (file < files.length && files[file]!.endLine < item.line) file++
        return csvRow(item, files[file], sourceNames)
      }).join('\r\n'))
      count += batch.length
    } else {
      const messages = buildExportedMatchedBlocks(doc, batch, keepTime, blocks)
      if (messages.length) chunks.push(messages.map(row => row.text).join('\n\n'))
      count += messages.length
      if (format === 'zip') {
        for (const row of messages) {
          commands.push({ name: buildUniqueFileName(buildCommandFileBaseName(row), names), text: row.text })
        }
      }
    }
    start = end
    if (performance.now() >= deadline) {
      await new Promise(resolve => setTimeout(resolve, 0))
      if (cancelled()) return null
      deadline = performance.now() + 12
    }
  }
  const text = csv ? chunks.join('\r\n') + '\r\n' : chunks.join('\n\n') + '\n'
  return { text, commands, count }
}
