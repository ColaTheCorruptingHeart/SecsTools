export interface SearchOptions {
  query: string
  matchCase: boolean
  wholeWord: boolean
  regex: boolean
}

export interface SearchRequest extends SearchOptions {
  text: string
  // Inclusive line numbers, indexed by messageId, including separate time headers.
  lines: Uint32Array
  scope?: Uint8Array
}

export interface SearchResult {
  chunks: Uint32Array[]
  count: number
  messages: Uint8Array
  messageCount: number
}

export const emptyResult = (): SearchResult => ({
  chunks: [], count: 0, messages: new Uint8Array(), messageCount: 0
})

const chunkSize = 16384

export function hitAt(result: SearchResult, index: number) {
  const chunk = result.chunks[Math.floor(index / chunkSize)]!
  const offset = (index % chunkSize) * 2
  return { from: chunk[offset]!, to: chunk[offset + 1]! }
}

export function firstVisibleHit(result: SearchResult, position: number) {
  let low = 0
  let high = result.count
  while (low < high) {
    const mid = (low + high) >>> 1
    if (hitAt(result, mid).to <= position) low = mid + 1
    else high = mid
  }
  return low
}

function compile(options: SearchOptions) {
  let pattern = options.regex ? options.query : options.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (options.wholeWord) {
    const word = '[\\p{L}\\p{N}_]'
    pattern = '(?<!' + word + ')(?:' + pattern + ')(?!' + word + ')'
  }
  return new RegExp(pattern, options.matchCase ? 'gmu' : 'gimu')
}

export function searchLog(request: SearchRequest): SearchResult {
  const result = emptyResult()
  if (!request.query) return result
  const pattern = compile(request)
  const text = request.text.replace(/\r\n?/g, '\n')
  const { lines, scope } = request
  result.messages = new Uint8Array(lines.length / 2)
  let line = 1
  let nextLine = text.indexOf('\n')
  let id = 0
  for (const match of text.matchAll(pattern)) {
    // matchAll advances even for zero-width Unicode matches.
    if (!match[0].length) continue
    const from = match.index
    const to = from + match[0].length
    while (nextLine !== -1 && nextLine < from) {
      nextLine = text.indexOf('\n', nextLine + 1)
      line++
    }
    while (id < result.messages.length && lines[id * 2 + 1]! < line) id++
    let inside = id < result.messages.length && lines[id * 2]! <= line
    if (inside && nextLine >= 0 && nextLine < to) {
      const breaks = match[0].split('\n').length - 1
      inside = line + breaks <= lines[id * 2 + 1]!
    }
    if (scope && (!inside || !scope[id])) continue
    if (inside && !result.messages[id]) {
      result.messages[id] = 1
      result.messageCount++
    }
    const offset = (result.count % chunkSize) * 2
    if (!offset) result.chunks.push(new Uint32Array(2 * chunkSize))
    const chunk = result.chunks[result.chunks.length - 1]!
    chunk[offset] = from
    chunk[offset + 1] = to
    result.count++
  }
  return result
}
