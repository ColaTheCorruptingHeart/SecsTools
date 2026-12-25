import { Text } from '@codemirror/state'

// 输入已经统一为 LF。按整行构造只读文档，避免同步分割几百万行并一次性建树。
export async function buildLogDocument(content: string, cancelled: () => boolean) {
  let doc = Text.empty
  let start = 0
  let deadline = performance.now() + 12
  while (start < content.length) {
    let end = start
    for (let i = 0; i < 16384; i++) {
      const next = content.indexOf('\n', end)
      if (next < 0) {
        end = content.length
        break
      }
      end = next + 1
    }
    doc = doc.append(Text.of(content.slice(start, end).split('\n')))
    start = end
    if (start < content.length && performance.now() >= deadline) {
      await new Promise(resolve => setTimeout(resolve, 0))
      if (cancelled()) return null
      deadline = performance.now() + 12
    }
  }
  return doc
}
