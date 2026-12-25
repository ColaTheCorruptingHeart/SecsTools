import { expect, it } from 'vitest'
import { summarizeEvents } from '../statistics'
import type { TimelineItem } from '../types'

it('counts events separately, deduplicates elapsed times and stops relationships at file boundaries', () => {
  const event = (line: number, messageId: number): TimelineItem => ({ line, messageId, sxFy: 'S6F11', ceid: '', time: '', desc: '' })
  const tx = { system: '12', session: '1', state: '已配对' as const, elapsed: 19 }
  const stats = summarizeEvents([event(1, 0), event(2, 0), event(3, 1), event(6, 2)], [
    { name: 'a', order: 1, startLine: 1, endLine: 4 }, { name: 'b', order: 2, startLine: 5, endLine: 9 }
  ], { 0: { ...tx, peer: 1 }, 1: { ...tx, peer: 0 } })
  expect(stats.durations).toHaveLength(1)
  expect(stats.average).toBe(19)
  expect(stats.frequency[0]?.count).toBe(4)
  expect(stats.transitions[0]?.count).toBe(2)
})
