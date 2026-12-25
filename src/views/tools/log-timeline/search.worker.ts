/// <reference lib="webworker" />
import { searchLog, type SearchRequest } from './search'

const worker = self as DedicatedWorkerGlobalScope
worker.onmessage = ({ data }: MessageEvent<SearchRequest>) => {
  try {
    const result = searchLog(data)
    worker.postMessage(result, [...result.chunks.map(chunk => chunk.buffer), result.messages.buffer])
  } catch (error) {
    worker.postMessage({ error: (error as Error).message })
  }
}
