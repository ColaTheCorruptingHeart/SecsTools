// 只替换字符串定界符及必要的转义，保留空白、重复键和大整数原文。
export function convertJsonQuotes(source: string): string | null {
  let quote = ''
  let start = 0
  const parts: string[] = []

  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (quote && char === '\\') {
      if (quote === "'" && source[i + 1] === "'") {
        parts.push(source.slice(start, i), "'")
        start = i + 2
      }
      i++
      continue
    }
    if (char !== '"' && char !== "'") continue
    if (quote === '"' && char === "'") continue
    if (quote === "'" && char === '"') {
      parts.push(source.slice(start, i), '\\"')
      start = i + 1
      continue
    }
    if (char === "'") {
      parts.push(source.slice(start, i), '"')
      start = i + 1
    }
    quote = quote ? '' : char
  }

  if (quote) return null
  if (!parts.length) return source
  parts.push(source.slice(start))
  return parts.join('')
}
