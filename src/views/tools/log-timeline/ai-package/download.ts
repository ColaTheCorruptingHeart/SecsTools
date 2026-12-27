import type { Request } from './archive'
import type { Input, Output } from './package.worker'
import type { RecordBlock } from './records'

// Worker 处理完一批再取下一批。终止 Worker 同时中断 JSZip 的压缩工作。
export function createPackage(request: Request, records: IterableIterator<RecordBlock>,
  signal: AbortSignal, progress: (text: string) => void) {
  const worker = new Worker(new URL('./package.worker.ts', import.meta.url), { type: 'module' })
  const send = (data: Input) => worker.postMessage(data)
  let done = 0
  let abort: () => void
  return new Promise<Blob>((resolve, reject) => {
    abort = () => reject(new Error('已取消'))
    signal.addEventListener('abort', abort)
    worker.onerror = event => reject(new Error(event.message || '创建分析包失败'))
    worker.onmessageerror = () => reject(new Error('读取分析包失败'))
    worker.onmessage = ({ data }: MessageEvent<Output>) => {
      try {
        if ('error' in data) return reject(new Error(data.error))
        if ('blob' in data) return resolve(data.blob)
        if ('progress' in data) return progress('正在压缩 ' + data.progress + '%')
        const batch: RecordBlock[] = []
        let size = 0
        const deadline = performance.now() + 10
        do {
          const result = records.next()
          if (result.done) break
          batch.push(result.value)
          size += result.value.text.length
          if (result.value.message) done++
        } while (batch.length < 1024 && size < 1024 * 1024 && performance.now() < deadline)
        progress('正在整理报文 ' + done + ' / ' + request.plan.summary.exported.messages)
        send(batch.length ? { batch } : { finish: true })
      } catch (error) {
        reject(error)
      }
    }
    send({ init: request })
  }).finally(() => {
    signal.removeEventListener('abort', abort)
    worker.terminate()
  })
}
