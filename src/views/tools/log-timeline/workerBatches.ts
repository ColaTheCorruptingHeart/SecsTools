import type { LogTimelineAnalysisResult, LogTimelineWorkerResponse } from './types'

type Batch = Extract<LogTimelineWorkerResponse, { type: 'batch' }>

// 在 Worker 内拆分，避免主线程在一次消息回调中反序列化整个结果。
// 事务按报文编号分配，配对可能跨批次，所有下标均保留全局值。
export function sendBatches(result: LogTimelineAnalysisResult, send: (batch: Batch) => void) {
  const { blocks, timeline, diagnostics, transactions } = result
  const total = Math.max(blocks.length, timeline.length, diagnostics.length)
  const size = 4096
  for (let i = 0; i < total; i += size) {
    const end = i + size
    const pairs: typeof transactions = {}
    for (let id = i; id < end && id < blocks.length; id++) {
      const pair = transactions[id]
      if (pair) pairs[id] = pair
    }
    send({ type: 'batch', total, blocks: blocks.slice(i, end), timeline: timeline.slice(i, end),
      diagnostics: diagnostics.slice(i, end), transactions: pairs })
  }
}

export function collectBatch(result: LogTimelineAnalysisResult, batch: Batch) {
  result.blocks.push(...batch.blocks)
  result.timeline.push(...batch.timeline)
  result.diagnostics.push(...batch.diagnostics)
  Object.assign(result.transactions, batch.transactions)
  result.messageCount = result.blocks.length
}
