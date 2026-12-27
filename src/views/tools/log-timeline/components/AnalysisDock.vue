<template>
  <section class="dock flex flex-col min-w-0 text-xs bg-surface border border-border rounded-lg overflow-hidden"
    :class="{ 'h-full': expanded }" aria-label="分析面板">
    <div class="flex items-center shrink-0 bg-fill-light" :class="{ 'border-b border-border': expanded }">
      <button type="button" class="mr-auto" :aria-pressed="expanded" @click="toggle">搜索结果</button>
      <button v-if="expanded" :aria-label="maximized ? '还原面板' : '最大化面板'"
        :title="maximized ? '还原面板' : '最大化面板'" @click="maximized = !maximized">
        <el-icon><FullScreen /></el-icon>
      </button>
      <button type="button" :aria-expanded="expanded" :aria-label="toggleLabel" :title="toggleLabel" @click="toggle">
        <el-icon class="dock-arrow"><DArrowRight /></el-icon>
      </button>
    </div>
    <div v-if="expanded" class="min-h-0 flex-1">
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
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import type { Text } from '@codemirror/state'
import { DArrowRight, FullScreen } from '@element-plus/icons-vue'
import type { LogSearch } from '../useLogSearch'
import type { LogMessageBlock } from '../types'
import { firstVisibleHit, hitAt } from '../search'
import VirtualRows from './VirtualRows.vue'

const props = defineProps<{
  doc?: Text
  search: LogSearch
  findBlock: (line: number) => LogMessageBlock | null
}>()
const emit = defineEmits<{ reveal: [] }>()
const expanded = defineModel<boolean>('expanded', { required: true })
const maximized = defineModel<boolean>('maximized', { required: true })
const toggleLabel = computed(() => expanded.value ? '收起分析面板' : '展开分析面板')
const { result, current } = props.search
function toggle() {
  maximized.value = false
  expanded.value = !expanded.value
}
watch(expanded, open => {
  if (open && result.value.count) props.search.move(0)
}, { flush: 'post' })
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
