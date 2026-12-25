import type { LogMessageBlock } from './types'

export interface Transaction {
  state: '已配对' | '未匹配' | '超时' | '未确定'
  peer?: number
  elapsed?: number
  system: string
  session: string
}

function timestamp(header: string) {
  const match = header.match(/^\[?(?:(\d{4})[-/.]?(\d{2})[-/.]?(\d{2})[ T]+)?(\d{2}):(\d{2}):(\d{2})(?:[.,](\d{1,6}))?/)
  if (!match) return
  const [, year, month, day, h, m, s, frac = ''] = match
  if (Number(h) > 23 || Number(m) > 59 || Number(s) > 59) return
  const date = new Date(Date.UTC(Number(year ?? 2000), Number(month ?? 1) - 1, Number(day ?? 1)))
  if (year && (date.getUTCMonth() + 1 !== Number(month) || date.getUTCDate() !== Number(day))) return
  return { dated: !!year, ms: date.getTime() + ((Number(h) * 60 + Number(m)) * 60 + Number(s)) * 1000 + Number(frac.padEnd(3, '0').slice(0, 3)) }
}

function identify(header: string) {
  const session = header.match(/\bSession(?:[ _-]?ID)?\s*[:=]\s*(0x[\da-f]+|\d+)\b/i)?.[1]
  const system = header.match(/\b(?:System[ _-]?Bytes|SysBytes)\s*[:=]\s*(0x[\da-f]+|[\da-f]+)\b/i)?.[1]
  const type = header.match(/\bS(\d+)\s*F\s*(\d+)\b(\s+W\b)?/i)
  const dir = header.match(/\b(SEND|SENT|TX|RECV|RECEIVED|RX|H\s*->\s*E|E\s*->\s*H|HOST\s*->\s*EQUIPMENT|EQUIPMENT\s*->\s*HOST)\b/i)?.[1]
  if (!session || !system || !type || !dir) return
  const f = Number(type[2])
  const request = f % 2 === 1
  if (!f || request !== !!type[3]) return
  const outbound = /^(SEND|SENT|TX|H)/i.test(dir)
  const key = [session, system, type[1], request ? f : f - 1, dir.includes('->'), request === outbound].join('/')
  return { session, system, key, request, time: timestamp(header), timeout: /\b(?:T3[_ -]?)?TIMEOUT\b/i.test(header) }
}

// 仅在同一文件内处理唯一且方向相反的请求和应答。标识复用时保留不确定状态。
export function pairMessages(lines: string[], blocks: LogMessageBlock[], fileStarts: number[] = []) {
  const pairs: Record<number, Transaction> = {}
  const groups = new Map<string, { id: number, info: NonNullable<ReturnType<typeof identify>> }[]>()
  let file = 0
  blocks.forEach((block, id) => {
    while (file < fileStarts.length && fileStarts[file]! <= block.startLine) file++
    const start = lines[block.startLine - 1]!.trim()
    const header = block.startLine === block.contentStartLine ? start : start + ' ' + lines[block.contentStartLine - 1]!.trim()
    if (!/Bytes/i.test(header)) return
    const info = identify(header)
    if (!info) return
    const key = file + '/' + info.key
    const list = groups.get(key) ?? []
    list.push({ id, info })
    groups.set(key, list)
    pairs[id] = { state: '未确定', system: info.system, session: info.session }
  })
  for (const list of groups.values()) {
    const first = list[0]!
    const last = list[1]
    if (!last) {
      pairs[first.id]!.state = first.info.timeout ? '超时' : '未匹配'
      continue
    }
    if (list.length !== 2 || !first.info.request || last.info.request || first.info.timeout || last.info.timeout) continue
    const a = first.info.time, b = last.info.time
    const elapsed = a && b && a.dated === b.dated && b.ms >= a.ms ? b.ms - a.ms : undefined
    for (const { id } of list) {
      const pair = pairs[id]!
      pair.state = '已配对'
      pair.peer = id === first.id ? last.id : first.id
      pair.elapsed = elapsed
    }
  }
  return pairs
}
