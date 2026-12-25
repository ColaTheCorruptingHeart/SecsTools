import { expect, it } from 'vitest'
import { LOG_TIMELINE_LIMITS } from '../config'
import { readAndMergeLogFiles } from '../files'
import { buildLogDocument } from '../logDocument'
import { collectBatch, sendBatches } from '../workerBatches'
import { virtualScroll } from '../virtualScroll'
import type { LogTimelineAnalysisResult } from '../types'

it('preserves all line offsets when a document spans several slices', async () => {
  const text = '中文\n'.repeat(16383) + '\n末行\n' + '\n'.repeat(16383)
  const doc = await buildLogDocument(text, () => false)
  expect(doc?.toString()).toBe(text)
  expect(doc?.line(16385).text).toBe('末行')
  expect(doc?.lines).toBe(32769)
})

it('decodes UTF-8 and normalizes line breaks across byte chunk boundaries', async () => {
  const size = 4 * 1024 * 1024
  const raw = 'a'.repeat(size - 1) + '\r\n' + 'b'.repeat(size - 2) + '中\r尾'
  const input = new File([raw], 'a.log')
  const result = await readAndMergeLogFiles([input])
  expect(result.mergedText === raw.replace(/\r\n?/g, '\n')).toBe(true)
  expect(result.sources[0]?.endLine).toBe(3)
})

it('checks bytes before reading and includes separator lines in the combined line limit', async () => {
  const oversized = { name: 'a', size: LOG_TIMELINE_LIMITS.importMaxBytes + 1, text: async () => { throw Error('read') } }
  await expect(readAndMergeLogFiles([oversized])).rejects.toThrow('250 MiB')
  const input = new File(['\n'.repeat(LOG_TIMELINE_LIMITS.importMaxLines - 1)], 'a')
  const last = new File(['end'], 'b')
  const result = await readAndMergeLogFiles([input, last])
  expect(result.sources[1]?.endLine).toBe(2_000_000)
  await expect(readAndMergeLogFiles([input, last, new File(['more'], 'c')])).rejects.toThrow('日志总行数超过限制')
})

it('maps the physical thumb to both ends without scaling short lists', () => {
  expect(virtualScroll(300, 600)).toEqual({ track: 300, scale: 1 })
  for (const total of [500000 * 76 + 32, 500000 * 48 + 32, 3992000 * 32]) {
    const { track, scale } = virtualScroll(total, 653)
    expect(track).toBeLessThan(33554432)
    expect(Math.round((track - 653) * scale)).toBe(total - 653)
  }
})

it('reassembles unequal batch lengths and transactions whose peers are in different batches', () => {
  const tx = { session: '1', system: '2', state: '已配对' as const }
  const result: LogTimelineAnalysisResult = {
    blocks: Array.from({ length: 5000 }, (_, i) => ({ startLine: i + 1, endLine: i + 1, contentStartLine: i + 1 })),
    timeline: Array.from({ length: 10000 }, (_, i) => ({
      messageId: i >> 1, line: 1 + (i >> 1), time: '', sxFy: 'S6F11', ceid: String(i), desc: 'event'
    })),
    transactions: { 0: { ...tx, peer: 4999 }, 4999: { ...tx, peer: 0 } },
    messageCount: 5000, diagnostics: []
  }
  const output: LogTimelineAnalysisResult = { blocks: [], timeline: [], diagnostics: [], transactions: {}, messageCount: 0 }
  let batches = 0
  sendBatches(result, batch => {
    batches++
    collectBatch(output, structuredClone(batch))
  })
  expect(batches).toBeGreaterThan(1)
  expect(output).toEqual(result)
})
