import { describe, expect, it } from 'vitest'
import { parseReleaseNotes } from '../releaseNotes'

const entry = (version: string) => `## ${version} - 2026-07-29

**版本标题**

本版摘要

### 事件筛选

- 选择来源
- 选择关键值

### 日志导出

- 导出报文
`

describe('release history', () => {
  it('skips unreleased notes and keeps same-day releases separate on Windows', () => {
    const source = ['# 更新日志', '## 未发布', '- 草稿', entry('0.2.10'), entry('0.2.9')].join('\n')
    const history = parseReleaseNotes(source.replaceAll('\n', '\r\n'))
    expect(history.map(r => r.version)).toEqual(['0.2.10', '0.2.9'])
    expect(history[0].sections).toEqual([
      { title: '事件筛选', items: ['选择来源', '选择关键值'] },
      { title: '日志导出', items: ['导出报文'] },
    ])
  })

  it('rejects missing, duplicate, out-of-order or incomplete releases', () => {
    expect(() => parseReleaseNotes('## 未发布')).toThrow('缺少已发布版本')
    expect(() => parseReleaseNotes(entry('0.2.1').repeat(2))).toThrow('不得重复')
    expect(() => parseReleaseNotes(entry('0.2.1') + entry('0.2.2'))).toThrow('从新到旧')
    expect(() => parseReleaseNotes(entry('0.2.1') + '### 空分类')).toThrow('缺少分类或更新条目')
  })
})
