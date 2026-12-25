import { it, expect } from 'vitest'
import { pairMessages } from '../transactions'

const request = '23:59:59.800 [Session=1] [System Bytes=0x55] SEND S2F41 W'
const response = '00:00:00.100 [Session=1] [System Bytes=0x55] RECV S2F42'
function pairs(lines: string[], starts?: number[]) {
  return pairMessages(lines, lines.map((_, i) => ({ startLine: i + 1, contentStartLine: i + 1, endLine: i + 1 })), starts)
}

it('pairs by explicit identity and computes dates across midnight only when known', () => {
  expect(pairs([request, response])[0]).toMatchObject({ peer: 1, elapsed: undefined })
  const dated = pairs(['2026-12-23 ' + request, '2026-12-24 ' + response])
  expect(dated[1]).toMatchObject({ peer: 0, elapsed: 300 })
})

it('does not pair ambiguous, reversed, cross-file or incomplete transactions', () => {
  expect(pairs([request, request, response])[0]?.state).toBe('未确定')
  expect(pairs([response, request])[0]?.state).toBe('未确定')
  expect(pairs([request, response], [1, 2])[0]?.state).toBe('未匹配')
  expect(pairs([request, response.replace('RECV', 'SEND')])[0]?.state).toBe('未匹配')
  expect(pairs([request + ' T3_TIMEOUT'])[0]?.state).toBe('超时')
  expect(pairs(['10:00:00 SEND S2F41 W', '10:00:01 RECV S2F42'])).toEqual({})
})
