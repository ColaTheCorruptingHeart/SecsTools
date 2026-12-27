import type { CeidExtractor, CeidMatchMode, CeidMatchRule, RuleItem, SxFyRuleItem } from './types'

// 仅用于字典列表，避免与任意字符串来源 ID（包括 "ALL"）和 Public 的空串相撞。
export const ALL_DICTIONARIES = -1
export type DictionaryView = string | typeof ALL_DICTIONARIES

export interface RuleConfig {
  schemaVersion: 2 | 3
  ceidExtractors: CeidExtractor[]
  ceidRules: RuleItem[]
  sxfyRules: SxFyRuleItem[]
}

// 来源 ID 必须非空。Public 用缺省 dictionaryId 表示，避免与用户导入的来源 ID 冲突。
export function indexDictionaries(rules: RuleItem[]) {
  const dictionaries = new Map<string, Map<string, RuleItem>>()
  for (const rule of rules) {
    if (rule.enabled === false) continue
    const id = rule.dictionaryId ?? ''
    let entries = dictionaries.get(id)
    if (!entries) {
      entries = new Map()
      dictionaries.set(id, entries)
    }
    entries.set(rule.ceid, rule)
  }
  const shared = dictionaries.get('')
  return (ceid: string, sourceId?: string) =>
    (sourceId ? dictionaries.get(sourceId)?.get(ceid) : undefined) ?? shared?.get(ceid)
}

export function legacyExtractors(mode: CeidMatchMode = 'S6F11', custom?: CeidMatchRule): CeidExtractor[] {
  const list: CeidExtractor[] = [11, 3].map(f => ({
    id: 's6f' + f, s: 6, f, name: 'S6F' + f, keyPos: '[0][1]', enabled: mode === 'S6F' + f
  }))
  if (custom) {
    list.push({ ...custom, id: 'custom', name: '自定义', enabled: mode === 'CUSTOM' })
  }
  return list
}

export function parsePath(path: string) {
  if (!/^(?:\[\d+\])+$/.test(path)) throw new Error('关键值位置应为 [0][1] 这样的完整路径')
  const indices = Array.from(path.matchAll(/\d+/g), m => Number(m[0]))
  if (!indices.every(Number.isSafeInteger)) throw new Error('路径中的下标过大')
  return indices
}

function validatePosition(rule: CeidMatchRule) {
  if (!Number.isInteger(rule.s) || rule.s < 1 || rule.s > 99 ||
      !Number.isInteger(rule.f) || rule.f < 0 || rule.f > 99) throw new Error('请检查 S 和 F 的取值')
  if (typeof rule.keyPos !== 'string') throw new Error('缺少关键值位置')
  parsePath(rule.keyPos)
}

export function validateExtractor(rule: CeidExtractor) {
  if (!rule || typeof rule.name !== 'string' || !rule.name.trim()) throw new Error('请输入来源名称')
  validatePosition(rule)
  if (typeof rule.enabled !== 'boolean') throw new Error('启用状态无效')
}

function validateList<T>(list: T[] | undefined, label: string, key: (row: T) => string) {
  if (!Array.isArray(list)) throw new Error(label + '应为数组')
  const ids = new Set<string>()
  return list.map((row, index) => {
    try {
      const id = key(row)
      if (typeof id !== 'string' || !id.trim() || ids.has(id)) throw new Error('标识为空或重复')
      ids.add(id)
      return row
    } catch (error) {
      throw new Error(label + ' 第 ' + (index + 1) + ' 项 · ' + (error as Error).message)
    }
  })
}

function checkDisplay(rule: RuleItem | SxFyRuleItem) {
  if (!rule || typeof rule.color !== 'string' || (rule.desc !== undefined && typeof rule.desc !== 'string') ||
    (rule.enabled !== undefined && typeof rule.enabled !== 'boolean')) throw new Error('颜色、描述或启用状态无效')
}

export function readRuleConfig(input: unknown): RuleConfig {
  if (!input || typeof input !== 'object') throw new Error('规则文件格式错误')
  const data = input as Partial<Omit<RuleConfig, 'schemaVersion'>> & {
    schemaVersion?: number; ceidMatchMode?: CeidMatchMode; customCeidRule?: CeidMatchRule
  }
  const legacy = data.schemaVersion == null || data.schemaVersion === 1
  if (!legacy && data.schemaVersion !== 2 && data.schemaVersion !== 3) throw new Error('不支持的规则版本')
  if (legacy) {
    if (data.ceidExtractors !== undefined || !['S6F11', 'S6F3', 'CUSTOM'].includes(data.ceidMatchMode ?? '')) {
      throw new Error('旧版 CEID 模式无效')
    }
    if (data.ceidMatchMode === 'CUSTOM' && !data.customCeidRule) throw new Error('缺少旧版自定义路径')
  }
  const extractors = legacy ? legacyExtractors(data.ceidMatchMode, data.customCeidRule) : data.ceidExtractors
  const ceidExtractors = validateList(extractors, 'CEID 来源', rule => {
    validateExtractor(rule)
    return rule.id
  })
  const sourceIds = new Set(ceidExtractors.map(source => source.id))
  const ceidRules = validateList(data.ceidRules, 'CEID 字典', rule => {
    checkDisplay(rule)
    if (typeof rule.desc !== 'string') throw new Error('缺少事件描述')
    if (typeof rule.ceid !== 'string' || !rule.ceid.trim()) throw new Error('CEID 不能为空')
    if (rule.dictionaryId !== undefined && (data.schemaVersion !== 3 || !sourceIds.has(rule.dictionaryId))) {
      throw new Error('专属字典需要版本 3 和有效的来源标识')
    }
    return JSON.stringify([rule.dictionaryId, rule.ceid])
  }).map(rule => ({ ...rule, enabled: rule.enabled !== false }))
  const sxfyRules = validateList(data.sxfyRules, 'SxFy 规则', rule => {
    checkDisplay(rule)
    validatePosition({ ...rule, keyPos: rule.keyPos === '' ? '[0]' : rule.keyPos ?? '[0]' })
    return rule.id
  })
  return { schemaVersion: data.schemaVersion === 3 ? 3 : 2, ceidExtractors, ceidRules, sxfyRules }
}
