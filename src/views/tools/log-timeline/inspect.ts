import { getNodeAtPath, getNodeValueText, parseSmlTree, summarizeSmlDiagnostics, type SecsSmlNode } from '../secsSml'
import { parsePath } from './rules'
import type { LogTimelineWorkerRequest } from './types'

export function inspectMessage({ logContent, rulesList, sxfyList, ceidExtractors }: LogTimelineWorkerRequest) {
  const parsed = parseSmlTree(logContent)
  const usable = summarizeSmlDiagnostics(parsed).isUsable
  const sf = parsed.header.split(' ')[0]
  const rows: { path: string, text: string, depth: number, line: number }[] = []
  function collect(nodes: SecsSmlNode[], path: string, depth: number) {
    nodes.forEach((node, index) => {
      const key = path + '[' + index + ']'
      rows.push({ path: key, text: node.text, depth, line: node.sourceRange?.startLine ?? 1 })
      collect(node.children, key, depth + 1)
    })
  }
  collect(parsed.roots, '', 0)
  const preview: { name: string, reason: string, line: number }[] = []
  for (const rule of [...ceidExtractors, ...sxfyList]) {
    if (rule.enabled === false || sf !== 'S' + rule.s + 'F' + rule.f) continue
    const name = ('name' in rule ? rule.name : rule.desc || sf) + ' ' + (rule.keyPos || '')
    if (!rule.keyPos) {
      preview.push({ name, reason: '报文类型命中', line: 1 })
      continue
    }
    if (!usable) {
      preview.push({ name, reason: '解析失败', line: 1 })
      continue
    }
    const node = getNodeAtPath(parsed.roots, parsePath(rule.keyPos))
    if (!node) {
      preview.push({ name, reason: '路径缺失', line: 1 })
      continue
    }
    const value = getNodeValueText(node).replace(/^['"]|['"]$/g, '').trim()
    const match = rulesList.find(r => r.ceid === value && r.enabled !== false)
    const reason = 'name' in rule ? match && value ? '命中 ' + match.desc : '未命中启用的 CEID' : '提取成功'
    preview.push({ name, reason: reason + ' · ' + value, line: node.sourceRange?.startLine ?? 1 })
  }
  return { rows, preview, usable, diagnostics: parsed.diagnostics }
}
export type Inspection = ReturnType<typeof inspectMessage>
