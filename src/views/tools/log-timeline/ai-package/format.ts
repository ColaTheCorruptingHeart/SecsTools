import { matchHeaderLine, matchStandaloneSfLine } from '../../secs-log/log-dialect'
import { getNodeValueText, parseSmlTree, summarizeSmlDiagnostics, type SecsSmlNode } from '../../secs-log/sml'
import type { TimelineItem } from '../types'
import type { RuleSnapshot } from './plan'

export function parseHeader(first: string, content: string) {
  first = first.trim()
  const header = matchHeaderLine(first, null)?.value
  const sxFy = header?.sfName ?? matchStandaloneSfLine(content.trim(), null)?.value ?? '?'
  const stamp = /^\[?((?:(\d{4})[-/.]?(\d\d)[-/.]?(\d\d)[ T]+)?(\d\d):(\d\d):(\d\d)(?:[.,](\d{1,6}))?)/.exec(first)
  const direction = /\b(SEND|RECV|SENT|RECEIVED|TX|RX|H(?:OST)?\s*->\s*E(?:QUIPMENT)?|E(?:QUIPMENT)?\s*->\s*H(?:OST)?)\b/i.exec(first)?.[1]?.toUpperCase().replace(/\s/g, '')
  const session = /\bSession(?:\s*ID)?\s*[=:]\s*([^\s\])},;]+)/i.exec(first)?.[1]
  const systemBytes = /\bSystem\s*Bytes\s*[=:]\s*([^\s\])},;]+)/i.exec(first)?.[1]
  const wait = /\bS\d+\s*F\s*\d+\s+W\b/i.test(content) || /\bS\d+\s*F\s*\d+\s+W\b/i.test(first)
  return { sxFy, time: stamp?.[1], direction, session, systemBytes, wait }
}

export function directionCode(direction?: string) {
  if (!direction) return '?'
  if (direction.includes('->')) return direction.startsWith('H') ? 'H>E' : 'E>H'
  return ['SEND', 'TX', 'SENT'].includes(direction) ? '>' : '<'
}

// 用整微秒做差，避免毫秒小数和跨日时间戳的浮点误差。
export class Clock {
  bases: { mid: number, time: string }[] = []
  private base = 0
  private last?: number
  private dated = false

  offset(mid: number, time?: string) {
    if (!time) return '?'
    const [h, m, s, fraction = ''] = time.split(/[T ]/).pop()!.split(/[:.,]/)
    const date = /^(\d{4})[-/.]?(\d\d)[-/.]?(\d\d)[ T]/.exec(time)
    const day = date ? Date.UTC(+date[1]!, +date[2]! - 1, +date[3]!) : 0
    if (Number(h) > 23 || Number(m) > 59 || Number(s) > 59) return '?'
    const now = day * 1000 + (Number(h) * 3600 + Number(m) * 60 + Number(s)) * 1e6 + Number(fraction.padEnd(6, '0'))
    if (this.last == null || this.dated !== !!date || now < this.last) {
      this.bases.push({ mid, time })
      this.base = now
    }
    this.last = now
    this.dated = !!date
    return String((now - this.base) / 1000)
  }
}

// 值内保留等号，读取时只在首个等号分割。无等号与空字符串有区别。
export function encodeValue(value: string) {
  return value.replace(/[%|\r\n]/g, c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))
}

export class Dictionary {
  private keys = new Map<string, string>()
  private descriptions = new Map<string, string>()
  private usedSources = new Map<string, string>()
  private rules
  private sources

  constructor(snapshot: RuleSnapshot) {
    this.rules = new Map(snapshot.sxfyRules.map(r => [r.id, r]))
    this.sources = new Map(snapshot.ceidExtractors.map(r => [r.id, r.name]))
  }

  code(item: TimelineItem) {
    const ids = item.sources?.map(s => s.id)
    const key = item.ceid ? JSON.stringify([ids, item.ceid, item.dictionaryId]) : 'sf/' + item.ruleId
    const known = this.keys.get(key)
    if (known) return known
    const rule = this.rules.get(item.ruleId ?? '')
    let code = item.ceid ? ids?.join('+') + ':' + item.ceid : item.ruleId ?? ''
    const ambiguous = item.ceid && (!ids?.length || [...ids, item.ceid].some(id => /[+:]/.test(id)))
    if (ambiguous || code.length > 24 || !/^[\w.+:-]+$/.test(code) || this.descriptions.has(code)) {
      code = '@' + this.keys.size
    }
    this.keys.set(key, code)
    for (const source of item.sources ?? []) {
      this.usedSources.set(source.id, JSON.stringify([source.id, this.sources.get(source.id), source.path]))
    }
    const entry = item.ceid
      ? ['C', item.desc, item.dictionaryId ?? null, ...(code.startsWith('@') ? [ids, item.ceid] : [])]
      : ['S', rule?.desc, item.keyPath ?? null, ...(code === item.ruleId ? [] : [item.ruleId])]
    this.descriptions.set(code, JSON.stringify(entry))
    return code
  }

  text() {
    return [
      ...Array.from(this.usedSources.values(), entry => '#source\t' + entry),
      ...Array.from(this.descriptions, ([k, v]) => k + '\t' + v)
    ].join('\n')
  }
}

export function describeSml(mid: number, text: string) {
  const parsed = parseSmlTree(text)
  const status = summarizeSmlDiagnostics(parsed)
  const fields: { path: string, type?: string, value: string, originalLength?: number }[] = []
  function walk(nodes: SecsSmlNode[], parent: string) {
    nodes.forEach((node, i) => {
      const path = parent + '[' + i + ']'
      if (node.kind === 'list') walk(node.children, path)
      else {
        const value = getNodeValueText(node)
        fields.push({ path, type: node.typeName, value: value.slice(0, 256),
          originalLength: value.length > 256 ? value.length : undefined })
      }
    })
  }
  if (status.isUsable) walk(parsed.roots, '')
  return { mid, ...status, diagnostics: [...new Set(parsed.diagnostics.map(d => d.code))], fields }
}
