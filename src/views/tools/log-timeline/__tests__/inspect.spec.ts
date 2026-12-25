import { it, expect } from 'vitest'
import { inspectMessage } from '../inspect'
import { legacyExtractors } from '../rules'

it('explains missing paths, disabled dictionary entries, syntax errors and matches', () => {
  const check = (body: string) => inspectMessage({ logContent: 'S6F11 W\n' + body, rulesList: [{ ceid: '12', desc: 'ok', color: '' }],
    ceidExtractors: legacyExtractors(), sxfyList: [] }).preview[0]?.reason
  expect(check('<L,0>')).toBe('路径缺失')
  expect(check('<L,2 <U4 1> <U4 9>>')).toContain('未命中')
  expect(check('<L,2 <U4 1> <U4 12>>')).toContain('命中 ok')
  expect(check('<L,1')).toBe('解析失败')
})
