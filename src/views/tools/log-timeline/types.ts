import type { LogMessageBlock } from '../secs-log/types'

export type { LogMessageBlock } from '../secs-log/types'
import type { SmlDiagnosticCode } from '../secs-log/sml'

export type CeidMatchMode = 'S6F11' | 'S6F3' | 'CUSTOM'

export interface CeidMatchRule {
  s: number
  f: number
  keyPos: string
}

export interface CeidExtractor extends CeidMatchRule {
  id: string
  name: string
  enabled: boolean
}

export interface RuleItem {
  ceid: string
  desc: string
  color: string
  enabled?: boolean
  /** CEID 字典作用域。缺省值兼容旧配置并表示 Public。 */
  dictionaryId?: string
}

export interface SxFyRuleItem {
  id: string
  s: number
  f: number
  color: string
  enabled?: boolean
  keyPos?: string
  desc?: string
}

export type RangeMarkerKind = 'start' | 'end'

export type TimelineItemType = 'CEID' | 'SxFy' | 'RangeMarker'

export interface TimelineItem {
  time: string
  sxFy: string
  ceid: string
  /** Index in this import's ordered message blocks. Virtual markers have no index. */
  messageId?: number
  keyValue?: string
  keyPath?: string
  sources?: { id: string; line: number; path: string }[]
  dictionaryId?: string
  ruleId?: string
  desc: string
  line: number
  type?: TimelineItemType
  rangeMarkers?: RangeMarkerKind[]
}

export interface TimelineParseDiagnostic {
  blockStartLine: number
  line: number
  column: number
  sfName: string
  code: SmlDiagnosticCode
  severity: 'warning' | 'error'
  message: string
}

export interface LogTimelineAnalysisResult {
  transactions: Record<number, import('./transactions').Transaction>
  timeline: TimelineItem[]
  diagnostics: TimelineParseDiagnostic[]
  messageCount: number
  blocks: LogMessageBlock[]
}

export interface LogTimelineWorkerRequest {
  logContent: string
  files?: import('./files').LogFileSource[]
  rulesList: RuleItem[]
  sxfyList: SxFyRuleItem[]
  ceidExtractors: CeidExtractor[]
}

export type LogTimelineWorkerResponse =
  | ({ type: 'batch'; total: number } & Omit<LogTimelineAnalysisResult, 'messageCount'>)
  | { type: 'success' }
  | { type: 'error'; error: string }

export interface ExportedMatchedBlock {
  uniqueKey: number
  block: LogMessageBlock
  items: TimelineItem[]
  sxFy: string
  desc: string
  ceid: string
  text: string
}
