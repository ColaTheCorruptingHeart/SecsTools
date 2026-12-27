import type { Plan, RuleSnapshot, Settings } from './plan'
import { Clock, describeSml, Dictionary, directionCode, encodeValue, parseHeader } from './format'
import type { RecordBlock } from './records'

export type RawLocation = { path: string, lines: [number, number] }
export class Encoder {
  readonly dictionary: Dictionary
  readonly clocks = new Map<number, Clock>()
  private offsets = new Map<number, number>()
  private lastFile?: number
  private previous = 0

  constructor(plan: Plan, rules: RuleSnapshot, private mode: Settings['mode']) {
    this.dictionary = new Dictionary(rules)
    for (const file of plan.sources) {
      this.offsets.set(file.order, file.startLine - 1)
      this.clocks.set(file.order, new Clock())
    }
  }

  encode({ file, start, end, text, message }: RecordBlock, raw?: RawLocation) {
    const offset = this.offsets.get(file)!
    const location = { file, lines: [start - offset, end - offset], merged: [start, end], raw }
    if (!message) return { index: { mid: null, ...location } }
    const { mid, core, content, events, selected } = message
    const newline = text.indexOf('\n')
    const header = parseHeader(newline < 0 ? text : text.slice(0, newline), content)
    const clock = this.clocks.get(file)!
    const ms = clock.offset(mid, header.time)
    let marker = ''
    if (this.previous + 1 < mid) marker += '#gap ' + (this.previous + 1) + '-' + (mid - 1) + '\n'
    if (file !== this.lastFile) marker += '#file ' + file + '\n'
    if (clock.bases[clock.bases.length - 1]?.mid === mid) marker += '#base ' + header.time + '\n'
    this.previous = mid
    this.lastFile = file
    const fields = [String(mid), ms, directionCode(header.direction) + header.sxFy]
    const matches = events.map((event, i) => {
      const code = this.dictionary.code(event)
      fields.push(event.keyValue == null ? code : code + '=' + encodeValue(event.keyValue))
      return { code, selected: selected[i], line: event.line - offset,
        sourceLines: event.sources?.map(s => s.line - offset) }
    })
    const row = this.mode === 'minimal' && !events.length ? '' : fields.join('|') + '\n'
    return {
      index: { mid, ...location, core, ...header, events: matches },
      compact: marker + row,
      details: this.mode === 'deep' ? describeSml(mid, text) : undefined
    }
  }
}
