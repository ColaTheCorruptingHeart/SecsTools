<template>
  <section class="dock flex flex-col min-w-0 text-xs bg-surface border border-border rounded-lg overflow-hidden"
    :class="{ 'h-full': expanded }" aria-label="分析面板">
    <div class="flex items-center shrink-0 bg-fill-light" :class="{ 'border-b border-border': expanded }">
      <div class="flex flex-wrap flex-1">
        <button v-for="label in tabs" :key="label" :aria-pressed="tab === label" @click="select(label)">{{ label }}</button>
      </div>
      <button v-if="expanded" :aria-label="maximized ? '还原面板' : '最大化面板'"
        :title="maximized ? '还原面板' : '最大化面板'" @click="maximized = !maximized">
        <el-icon><FullScreen /></el-icon>
      </button>
      <button type="button" :aria-expanded="expanded" :aria-label="toggleLabel" :title="toggleLabel" @click="toggle">
        <el-icon class="dock-arrow"><DArrowRight /></el-icon>
      </button>
    </div>
    <el-scrollbar v-show="tab === '场景与区间'" class="min-h-0 flex-1">
      <slot name="bookmarks" :jump="jump" />
    </el-scrollbar>
    <div v-if="tab && tab !== '场景与区间'" class="min-h-0 flex-1">
      <TimelineStatistics v-if="tab === '统计'" :events="visibleEvents" :files="files" :transactions="transactions" @jump="jump" />
      <template v-else-if="tab === '搜索结果'">
        <div v-if="!result.count" class="p-3">
          {{ search.busy.value ? '搜索中…' : search.error.value || (search.active.value ? '没有匹配的文本' : '请先按 Ctrl+F 搜索日志') }}
        </div>
        <VirtualRows v-else :count="result.count" :height="32" :current="current" :row-at="preview" v-slot="{ index, row }">
          <button class="result-row" :class="{ grouped: row.first }"
            :aria-current="index === current" @click="pick(index)">
            <span class="result-index" data-testid="result-index" :style="{ width: (String(result.count).length + 1) + 'ch' }">#{{ index + 1 }}</span>
            <span class="result-group text-fg-muted shrink-0">{{ row.label }}</span>
            <span class="font-mono shrink-0">L{{ row.line }}</span>
            <span class="truncate font-mono">{{ row.before }}<mark>{{ row.hit }}</mark>{{ row.after }}</span>
          </button>
        </VirtualRows>
      </template>
      <template v-else-if="tab === '诊断'">
        <p v-if="!diagnostics.length" class="p-3">本次规则分析未产生 SML 诊断</p>
        <VirtualRows v-else :count="diagnostics.length" :height="32" :row-at="i => diagnostics[i]!" v-slot="{ row: item }">
          <button class="result-row truncate" :title="item.message"
            @click="jump(item.line, item.column)">
            <span :class="item.severity === 'error' ? 'text-danger' : 'text-warning'">{{ item.severity === 'error' ? '错误' : '警告' }}</span>
            L{{ item.line }} C{{ item.column }} · {{ item.sfName }} · {{ item.message }}
          </button>
        </VirtualRows>
      </template>
      <MessageInspector v-else-if="tab === 'SML 树' || tab === '规则预览'" :preview="tab === '规则预览'"
        :doc="doc" :block="block" :events="events" :request="request" @jump="jump" />
      <el-scrollbar v-else-if="tab === '报文详情'" view-class="p-2">
        <p v-if="!block">请在原文或时间线选择报文</p>
        <template v-else>
          <p class="px-2 py-1 font-medium break-all">{{ file?.name }} · L{{ block.startLine }}–{{ block.endLine }} · 同报文 {{ related.length }} 个事件</p>
          <div class="flex flex-wrap items-center gap-1 px-2">
            <button v-if="blocks[blockIndex - 1]" @click="jump(blocks[blockIndex - 1]!.startLine)">上一条报文</button>
            <button v-if="blocks[blockIndex + 1]" @click="jump(blocks[blockIndex + 1]!.startLine)">下一条报文</button>
            <span>请求响应 · {{ transaction?.state ?? '未确定' }}</span>
            <span v-if="transaction">会话 {{ transaction.session }} · System Bytes {{ transaction.system }}</span>
            <button v-if="transaction?.peer != null" class="text-primary" @click="jump(blocks[transaction.peer]!.startLine)">
              {{ transaction.peer > blockIndex ? '响应' : '请求' }} L{{ blocks[transaction.peer]!.startLine }} ·
              {{ transaction.elapsed == null ? '耗时未确定' : transaction.elapsed + ' ms' }}
            </button>
          </div>
          <p v-if="!related.length" class="p-2 text-fg-muted">没有命中已启用的规则</p>
          <div v-for="(event, i) in related" :key="i" class="border-t border-border py-1">
            <button class="break-all text-left" @click="jump(event.line)">
              L{{ event.line }} · {{ event.sxFy }} · {{ event.desc }}
              {{ event.ceid ? ' · CEID ' + event.ceid : names.get('sf/' + event.ruleId) }}
              <span v-if="event.ceid"> · 字典 {{ event.dictionaryId ? names.get('ceid/' + event.dictionaryId) : 'Public' }}</span>
              {{ event.keyPath ? event.keyPath + ' = ' + event.keyValue : '' }}
            </button>
            <button v-for="source in event.sources" :key="source.id" class="block text-primary"
              @click="jump(source.line)">L{{ source.line }} · {{ names.get('ceid/' + source.id) || source.path }}</button>
          </div>
        </template>
      </el-scrollbar>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Text } from '@codemirror/state'
import { DArrowRight, FullScreen } from '@element-plus/icons-vue'
import type { LogSearch } from '../useLogSearch'
import TimelineStatistics from './TimelineStatistics.vue'
import MessageInspector from './MessageInspector.vue'
import type { TimelineItem, LogMessageBlock, TimelineParseDiagnostic, LogTimelineWorkerRequest } from '../types'
import type { LogFileSource } from '../files'
import { firstVisibleHit, hitAt } from '../search'
import VirtualRows from './VirtualRows.vue'

const props = defineProps<{
  transactions: Record<number, import('../transactions').Transaction>
  diagnostics: TimelineParseDiagnostic[]
  request: (text: string) => LogTimelineWorkerRequest
  doc?: Text
  search: LogSearch
  visibleEvents: TimelineItem[]
  files: LogFileSource[]
  file?: LogFileSource
  block: LogMessageBlock | null
  blocks: LogMessageBlock[]
  events: TimelineItem[]
  names: Map<string, string>
  findBlock: (line: number) => LogMessageBlock | null
}>()
const emit = defineEmits<{ jump: [line: number, column?: number], reveal: [] }>()
const tabs = ['搜索结果', '报文详情', '诊断', 'SML 树', '规则预览', '场景与区间', '统计']
const expanded = defineModel<boolean>('expanded', { required: true })
const maximized = defineModel<boolean>('maximized', { required: true })
const selected = ref('搜索结果')
const tab = computed(() => expanded.value ? selected.value : '')
const toggleLabel = computed(() => expanded.value ? '收起分析面板' : '展开分析面板')
const { result, current } = props.search
const blockIndex = computed(() => props.block ? props.blocks.indexOf(props.block) : -1)
const transaction = computed(() => props.transactions[blockIndex.value])
const related = computed(() => {
  if (!props.block) return []
  const id = blockIndex.value
  return props.events.filter(item => item.messageId === id)
})
function toggle() {
  maximized.value = false
  expanded.value = !expanded.value
}
function select(label: string) {
  if (label === tab.value) return toggle()
  selected.value = label
  expanded.value = true
}
watch(tab, label => {
  if (label === '搜索结果' && result.value.count) props.search.move(0)
}, { flush: 'post' })
function jump(line: number, column = 1) {
  maximized.value = false
  emit('jump', line, column)
}
function pick(index: number) {
  maximized.value = false
  emit('reveal')
  props.search.move(index - current.value)
}
function preview(index: number) {
  const doc = props.doc!
  const { from, to } = hitAt(result.value, index)
  const line = doc.lineAt(from)
  const block = props.findBlock(line.number)
  const inside = block && to <= doc.line(block.endLine).to
  const first = inside ? firstVisibleHit(result.value, doc.line(block.startLine).from) : index
  const last = inside ? firstVisibleHit(result.value, doc.line(block.endLine).to) : index
  return {
    label: inside ? '报文 L' + block.startLine + ' · ' + (index - first + 1) + '/' + (last - first) : '报文外',
    first: first === index, line: line.number,
    before: doc.sliceString(Math.max(from - 36, line.from), from),
    hit: doc.sliceString(from, Math.min(to, from + 80)),
    after: doc.sliceString(to, Math.max(to, Math.min(to + 90, line.to)))
  }
}
watch(() => props.doc, doc => {
  if (!doc) {
    selected.value = '搜索结果'
    expanded.value = maximized.value = false
  }
})
</script>

<style scoped>
.dock { container-type: inline-size; }
.dock-arrow { transform: rotate(-90deg); }
[aria-expanded=true] .dock-arrow { transform: rotate(90deg); }
button { flex-shrink: 0; padding: 6px 9px; cursor: pointer; }
button:hover, [aria-current=true], [aria-pressed=true] { background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
.result-row { display: flex; align-items: center; gap: 8px; width: 100%; height: 100%; text-align: left; }
.result-index { flex: none; text-align: right; color: var(--el-text-color-secondary); font-family: monospace; }
.result-row[aria-current=true] .result-index { color: var(--el-color-primary); }
.result-group { min-width: 9.5rem; }
.grouped { border-top: 1px solid var(--el-border-color-lighter); }
@container (max-width: 420px) {
  button { padding: 5px 6px; }
  .result-row { gap: 4px; }
  .result-group { min-width: 0; max-width: 40%; line-height: 13px; font-size: 10px; }
}
mark { background: #fde68a; color: #422006; }
</style>
