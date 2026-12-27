/// <reference lib="webworker" />

import { sendBatches } from './log-timeline/workerBatches'
import { analyzeLogTimelineDetailed } from './log-timeline/parser'
import type { LogTimelineWorkerRequest, LogTimelineWorkerResponse } from './log-timeline/types'

const workerScope = self as DedicatedWorkerGlobalScope

workerScope.onmessage = (event: MessageEvent<LogTimelineWorkerRequest>) => {
  try {
    const result = analyzeLogTimelineDetailed(
      event.data.logContent,
      event.data.rulesList,
      event.data.sxfyList,
      event.data.ceidExtractors,
      undefined,
      event.data.files
    )

    sendBatches(result, batch => workerScope.postMessage(batch))
    workerScope.postMessage({ type: 'success' })
  } catch (error: unknown) {
    const response: LogTimelineWorkerResponse = {
      type: 'error',
      error: error instanceof Error ? error.message : '日志解析失败'
    }

    workerScope.postMessage(response)
  }
}
