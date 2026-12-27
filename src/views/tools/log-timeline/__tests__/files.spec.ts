import { expect, it } from 'vitest'
import { readAndMergeLogFiles, sourceAt } from '../files'
import { analyzeLogTimelineDetailed } from '../parser'

it('keeps selection order and original lines without crossing file boundaries', async () => {
  const file = (name: string, text: string) => ({ name, text: async () => text, size: text.length })
  const { mergedText, sources } = await readAndMergeLogFiles([
    file('b', 'preamble\n09:00:00 SEND S7F20\n'), file('a', '10:00:00 SEND S7F20\r\n<L>'),
    file('c', ''), file('d', 'S2F41 W')
  ])
  expect(sources.map(f => [f.order, f.startLine, f.endLine])).toEqual([[2, 1, 2], [1, 3, 4], [3, 5, 4], [4, 5, 5]])
  expect(sourceAt(sources, 5)?.name).toBe('d')
  const { blocks } = analyzeLogTimelineDetailed(mergedText, [], [], [], undefined, sources)
  expect(blocks.map(b => [b.startLine, b.endLine])).toEqual([[1, 2], [4, 4], [5, 5]])
})
