import { inspectMessage } from './inspect'
import type { LogTimelineWorkerRequest } from './types'

self.onmessage = ({ data }: MessageEvent<LogTimelineWorkerRequest>) => {
  try {
    self.postMessage(inspectMessage(data))
  } catch (error) {
    self.postMessage({ error: String(error) })
  }
}
