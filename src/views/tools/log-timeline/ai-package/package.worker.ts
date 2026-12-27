/// <reference lib="webworker" />
import { Archive, type Request } from './archive'
import type { RecordBlock } from './records'

export type Input = { init: Request } | { batch: RecordBlock[] } | { finish: true }
export type Output = { ready: true } | { progress: number } | { blob: Blob } | { error: string }

const worker = self as DedicatedWorkerGlobalScope
const send = (data: Output) => worker.postMessage(data)
let archive: Archive
worker.onmessage = async ({ data }: MessageEvent<Input>) => {
  try {
    if ('init' in data) archive = new Archive(data.init)
    else if ('batch' in data) {
      for (const block of data.batch) archive.add(block)
    } else {
      let previous = -1
      const blob = await archive.finish(progress => {
        if (progress === previous) return
        previous = progress
        send({ progress })
      })
      send({ blob })
      return
    }
    send({ ready: true })
  } catch (error) {
    send({ error: error instanceof Error ? error.message : String(error) })
  }
}
