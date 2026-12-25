import type { CeidMatchMode, RuleItem, SxFyRuleItem, TimelineItem } from './types'
import type { SecsLogDialect as LogDialect } from '../secs-log/types'
import type { CeidExtractor, CeidMatchRule } from './types'
import { pairMessages } from './transactions'
import { indexDictionaries, legacyExtractors, parsePath } from './rules'
import {
  matchHeaderLine,
  matchStandaloneSfLine,
  matchTimePrefixLine
} from '../secs-log/log-dialect'
import {
  buildLogMessageBlocks,
  findBlockByLine,
  splitLogLines
} from '../secs-log/log-message-blocks'
import { getNodeAtPath, getNodeValueText, parseSmlTree, summarizeSmlDiagnostics } from '../secs-log/sml'

export { buildLogMessageBlocks, findBlockByLine, splitLogLines }

export function analyzeLogTimelineDetailed(
  logContent: string,
  rulesList: RuleItem[],
  sxfyList: SxFyRuleItem[],
  ceidMatchMode: CeidMatchMode | CeidExtractor[] = 'S6F11',
  customCeidRule?: CeidMatchRule,
  files?: import('./files').LogFileSource[]
): import('./types').LogTimelineAnalysisResult {
  const lookup = indexDictionaries(rulesList)

  const sxfyRuleMap = new Map<string, SxFyRuleItem[]>()
  sxfyList.forEach(rule => {
    if (rule.enabled === false) {
      return
    }

    const key = `S${rule.s}F${rule.f}`
    const rules = sxfyRuleMap.get(key)
    if (rules) {
      rules.push(rule)
      return
    }

    sxfyRuleMap.set(key, [rule])
  })

  const timeline: TimelineItem[] = []
  const extractors = Array.isArray(ceidMatchMode)
    ? ceidMatchMode
    : legacyExtractors(ceidMatchMode, customCeidRule)
  const sources = new Map<string, { rule: CeidExtractor; path: number[] }[]>()
  for (const rule of extractors) {
    if (!rule.enabled) continue
    const name = 'S' + rule.s + 'F' + rule.f
    const group = sources.get(name) ?? []
    group.push({ rule, path: parsePath(rule.keyPos) })
    sources.set(name, group)
  }
  const paths = new Map(sxfyList.filter(rule => rule.enabled !== false && rule.keyPos)
    .map(rule => [rule.id, parsePath(rule.keyPos!)]))
  const diagnostics: import('./types').TimelineParseDiagnostic[] = []
  const lines = splitLogLines(logContent)
  // 文件边界断开未结束的报文和独立时间头，保留合并后的全局索引。
  const blocks = files && files.length > 1 ? files.flatMap(file => {
    const offset = file.startLine - 1
    return buildLogMessageBlocks(lines.slice(offset, file.endLine)).map(block => ({
      startLine: block.startLine + offset,
      contentStartLine: block.contentStartLine + offset,
      endLine: block.endLine + offset
    }))
  }) : buildLogMessageBlocks(lines)
  let preferredDialect: LogDialect | null = null

  blocks.forEach((block, messageId) => {
    let time = ''
    let sfName = ''
    let pendingTime = ''
    for (let line = block.startLine; line <= block.endLine; line++) {
      const lineTrim = lines[line - 1]!.trim()
      const headerMatch = matchHeaderLine(lineTrim, preferredDialect)
      if (headerMatch) {
        preferredDialect = headerMatch.dialect
        time = headerMatch.value.time
        sfName = headerMatch.value.sfName
        break
      }
      const timePrefixMatch = matchTimePrefixLine(lineTrim, preferredDialect)
      if (timePrefixMatch) {
        preferredDialect = timePrefixMatch.dialect
        pendingTime = timePrefixMatch.value
        continue
      }
      const sfMatch = matchStandaloneSfLine(lineTrim, preferredDialect)
      if (sfMatch) {
        preferredDialect = sfMatch.dialect
        sfName = sfMatch.value
        time = pendingTime
        break
      }
    }
    if (!sfName) return
    const activeSxFyRules = sxfyRuleMap.get(sfName) || []
    const valueSxFyRules = activeSxFyRules.filter(
      (rule): rule is SxFyRuleItem & { keyPos: string } => Boolean(rule.keyPos)
    )
    activeSxFyRules.forEach(rule => {
      if (!rule.keyPos) {
        timeline.push({ messageId, time, sxFy: sfName, ceid: '', ruleId: rule.id, type: 'SxFy', desc: rule.desc || `匹配到 ${sfName} 消息`, line: block.contentStartLine })
      }
    })
    const activeSources = sources.get(sfName)
    if (!valueSxFyRules.length && !activeSources) return
    const parsed = parseSmlTree(lines.slice(block.startLine - 1, block.endLine).join('\n'))
    parsed.diagnostics.forEach(diagnostic => {
      diagnostics.push({
        blockStartLine: block.startLine,
        line: block.startLine + diagnostic.line - 1,
        column: diagnostic.column,
        sfName,
        code: diagnostic.code,
        severity: diagnostic.severity,
        message: diagnostic.message
      })
    })
    if (!summarizeSmlDiagnostics(parsed).isUsable) return
    if (activeSources) {
      const seen = new Map<string, TimelineItem>()
      for (const { rule, path } of activeSources) {
        const node = getNodeAtPath(parsed.roots, path)
        if (!node) continue
        const ceid = getNodeValueText(node).replace(/^['"]|['"]$/g, '').trim()
        const entry = lookup(ceid, rule.id)
        if (!ceid || !entry) continue
        const line = block.startLine + (node.sourceRange?.startLine ?? 1) - 1
        const source = { id: rule.id, path: rule.keyPos, line }
        const existing = seen.get(ceid)
        if (existing) {
          existing.sources?.push(source)
          // 同报文同 CEID 仍合并。专属条目覆盖公共条目，同级按来源顺序取第一条。
          if (!existing.dictionaryId && entry.dictionaryId) {
            existing.dictionaryId = entry.dictionaryId
            existing.desc = entry.desc
            existing.line = line
          }
          continue
        }
        const item: TimelineItem = { messageId, time, sxFy: sfName, ceid, type: 'CEID',
          desc: entry.desc, dictionaryId: entry.dictionaryId, line, sources: [source] }
        timeline.push(item)
        seen.set(ceid, item)
      }
    }
    valueSxFyRules.forEach(rule => {
      const node = getNodeAtPath(parsed.roots, paths.get(rule.id)!)
      if (!node) return
      const value = getNodeValueText(node).replace(/^['"]|['"]$/g, '').trim()
      timeline.push({ messageId, time, sxFy: sfName, ceid: '', keyValue: value, keyPath: rule.keyPos, ruleId: rule.id, type: 'SxFy', desc: rule.desc ? `${rule.desc}: ${value}` : `值: ${value}`, line: block.startLine + (node.sourceRange?.startLine || 1) - 1 })
    })
  })

  const transactions = pairMessages(lines, blocks, files?.map(file => file.startLine))
  return { timeline, diagnostics, blocks, messageCount: blocks.length, transactions }
}

export function analyzeLogTimeline(
  logContent: string,
  rulesList: RuleItem[],
  sxfyList: SxFyRuleItem[],
  ceidMatchMode: CeidMatchMode | CeidExtractor[] = 'S6F11',
  customCeidRule?: CeidMatchRule
) {
  return analyzeLogTimelineDetailed(logContent, rulesList, sxfyList, ceidMatchMode, customCeidRule).timeline
}
