import { LOG_TIMELINE_LIMITS } from './config'
import { extractDateFromFileName } from './rangeExport'

export interface LogFileSource {
  name: string
  order: number
  startLine: number
  endLine: number
}

type InputFile = Pick<File, 'name' | 'size' | 'text'> & Partial<Pick<File, 'slice'>>

// 避免一次解码整个大文件。保留跨块 UTF-8 字符和 CRLF，文件之间不共享解码状态。
async function* readChunks(file: InputFile) {
  const size = 4 * 1024 * 1024
  if (!file.slice || file.size <= size) {
    yield await file.text()
    return
  }
  const decoder = new TextDecoder()
  let pending = ''
  for (let offset = 0; offset < file.size; offset += size) {
    const bytes = await file.slice(offset, offset + size).arrayBuffer()
    const stream = offset + size < file.size
    const chunk = pending + decoder.decode(bytes, { stream })
    pending = stream && chunk.endsWith('\r') ? '\r' : ''
    yield pending ? chunk.slice(0, -1) : chunk
  }
}

export async function readAndMergeLogFiles(files: InputFile[]) {
  const sorted = files.map((file, i) => ({ file, order: i + 1 }))
    .sort((a, b) => a.file.name < b.file.name ? -1 : a.file.name > b.file.name ? 1 : 0)
  if (files.reduce((n, f) => n + f.size, 0) > LOG_TIMELINE_LIMITS.importMaxBytes) {
    const limit = LOG_TIMELINE_LIMITS.importMaxBytes / 1024 / 1024
    throw new Error('日志文件总大小超过限制（' + limit + ' MiB），请拆分后再导入')
  }
  const sources: LogFileSource[] = []
  const parts: string[] = []
  let next = 1
  for (const { file, order } of sorted) {
    let breaks = 0
    let empty = true
    for await (const chunk of readChunks(file)) {
      if (!chunk) continue
      const text = chunk.replace(/\r\n?/g, '\n')
      // 按合并后实际行数计数，前一文件末尾的换行不会单独多占一行。
      for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) {
        breaks++
        if (next + breaks > LOG_TIMELINE_LIMITS.importMaxLines) break
      }
      if (next + breaks > LOG_TIMELINE_LIMITS.importMaxLines) {
        throw new Error('日志总行数超过限制（' + LOG_TIMELINE_LIMITS.importMaxLines.toLocaleString() + ' 行），请拆分后再导入')
      }
      if (empty && parts.length && !parts[parts.length - 1]!.endsWith('\n')) parts.push('\n')
      empty = false
      parts.push(text)
    }
    const endLine = next + breaks - Number(empty || parts[parts.length - 1]!.endsWith('\n'))
    sources.push({ name: file.name, order, startLine: next, endLine })
    next = endLine + 1
  }
  const name = sorted[0]?.file.name ?? ''
  return { mergedText: parts.join(''), sources, fileCount: files.length,
    firstFileName: name.lastIndexOf('.') > 0 ? name.slice(0, name.lastIndexOf('.')) : name,
    firstFileDate: extractDateFromFileName(name) ?? '' }
}

export function sourceAt(files: LogFileSource[], line: number) {
  return files.find(file => line >= file.startLine && line <= file.endLine)
}
