import { Decoration } from '@codemirror/view'
import type { Text } from '@codemirror/state'
import type { LogFileSource } from './files'

// 只标注每个后续非空文件的首行，保持文档、行高和滚动标记的位置不变。
export function fileBoundaries(doc: Text, files: LogFileSource[]) {
  const ranges = []
  let previous: LogFileSource | undefined
  for (const file of files) {
    if (file.endLine < file.startLine) continue
    if (previous) {
      const label = '文件分界 · ' + previous.name + ' → ' + file.name
      ranges.push(Decoration.line({
        class: 'cm-file-boundary', attributes: { 'data-boundary': label, title: label }
      }).range(doc.line(file.startLine).from))
    }
    previous = file
  }
  return Decoration.set(ranges)
}
