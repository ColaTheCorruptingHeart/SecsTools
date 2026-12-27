import type { LogTimelineAnalysisResult, LogTimelineWorkerResponse } from './types'

type Batch = Extract<LogTimelineWorkerResponse, { type: 'batch' }>

// 在 Worker 内拆分，避免主线程在一次消息回调中反序列化整个结果。
export function sendBatches(result: LogTimelineAnalysisResult, send: (batch: Batch) => void) {
  const { blocks, timeline } = result
  const total = Math.max(blocks.length, timeline.length)
  const size = 4096
  for (let i = 0; i < total; i += size) {
    const end = i + size
    send({ type: 'batch', total, blocks: blocks.slice(i, end), timeline: timeline.slice(i, end) })
  }
}

export function collectBatch(result: LogTimelineAnalysisResult, batch: Batch) {
  result.blocks.push(...batch.blocks)
  result.timeline.push(...batch.timeline)
}
