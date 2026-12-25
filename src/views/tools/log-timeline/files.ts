import { LOG_TIMELINE_LIMITS } from './config'
import { extractDateFromFileName } from './rangeExport'

export interface LogFileSource {
  name: string
  order: number
  startLine: number
  endLine: number
}

export async function readAndMergeLogFiles(files: Pick<File, 'name' | 'text' | 'size'>[]) {
  const sorted = files.map((file, i) => ({ file, order: i + 1 }))
    .sort((a, b) => a.file.name < b.file.name ? -1 : a.file.name > b.file.name ? 1 : 0)
  if (files.reduce((n, f) => n + f.size, 0) > LOG_TIMELINE_LIMITS.importMaxBytes) {
    const limit = LOG_TIMELINE_LIMITS.importMaxBytes / 1024 / 1024
    throw new Error('日志文件总大小超过限制（' + limit + ' MB），请拆分后再导入')
  }
  const sources: LogFileSource[] = []
  const parts: string[] = []
  let next = 1
  let lines = 0
  for (const { file, order } of sorted) {
    const text = (await file.text()).replace(/\r\n?/g, '\n')
    let breaks = 0
    for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) breaks++
    lines += text ? breaks + 1 : 0
    if (lines > LOG_TIMELINE_LIMITS.importMaxLines) {
      throw new Error('日志总行数超过限制（' + LOG_TIMELINE_LIMITS.importMaxLines.toLocaleString() + ' 行），请拆分后再导入')
    }
    const endLine = next + breaks - Number(!text || text.endsWith('\n'))
    sources.push({ name: file.name, order, startLine: next, endLine })
    next = endLine + 1
    if (!text) continue
    if (parts.length && !parts[parts.length - 1]!.endsWith('\n')) parts.push('\n')
    parts.push(text)
  }
  const name = sorted[0]?.file.name ?? ''
  return { mergedText: parts.join(''), sources, fileCount: files.length,
    firstFileName: name.lastIndexOf('.') > 0 ? name.slice(0, name.lastIndexOf('.')) : name,
    firstFileDate: extractDateFromFileName(name) ?? '' }
}

export function sourceAt(files: LogFileSource[], line: number) {
  return files.find(file => line >= file.startLine && line <= file.endLine)
}
