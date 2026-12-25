<template>
  <div class="p-2 text-xs">
    <div class="flex flex-wrap items-center gap-2">
      <input class="w-36 rounded border border-border bg-surface p-1" aria-label="保存名称" placeholder="输入名称" v-model.trim="name" maxlength="60" />
      <button :disabled="!available" @click="save('筛选')">保存筛选</button>
      <button :disabled="!available" @click="save('场景')">保存场景</button>
      <button :disabled="!available || !validRange" @click="save('区间')">保存区间</button>
    </div>
    <p class="p-1 text-fg-muted">{{ name && !available ? '名称已使用，请换一个名称。' : '' }}场景包含筛选和搜索设置。先标记起点和终点再保存区间。换文件清空区间，刷新清空全部。</p>
    <div v-for="(item, i) in entries" :key="item.name" class="flex flex-wrap gap-2 border-t border-border items-center">
      <span class="text-fg-muted">{{ item.kind }}</span>
      <strong class="truncate max-w-48">{{ item.name }}</strong>
      <template v-if="item.kind === '区间'">
        <button @click="emit('jump', item.start.startLine)">起点 L{{ item.start.startLine }}</button>
        <button @click="emit('jump', item.end.startLine)">终点 L{{ item.end.startLine }}</button>
      </template>
      <span v-else class="truncate max-w-60">{{ summary(item) }}</span>
      <button class="ml-auto" @click="apply(item)">应用</button>
      <button @click="entries.splice(i, 1)">删除</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { LogMessageBlock } from '../types'
import type { LogSearch } from '../useLogSearch'
import type { SearchOptions } from '../search'
import { fields, labels, type Filters } from '../filters'

type Entry = { name: string } & (
  | { kind: '区间', start: LogMessageBlock, end: LogMessageBlock }
  | { kind: '筛选', filters: Filters }
  | { kind: '场景', filters: Filters, options: SearchOptions, open: boolean, limited: boolean, linked: boolean }
)
const props = defineProps<{ search: LogSearch, start: LogMessageBlock | null, end: LogMessageBlock | null, content: string | null }>()
const emit = defineEmits<{ range: [start: LogMessageBlock, end: LogMessageBlock], jump: [line: number] }>()
const filters = defineModel<Filters>('filters', { required: true })
const entries = ref<Entry[]>([])
const name = ref('')
const available = computed(() => !!name.value && !entries.value.some(item => item.name === name.value))
const validRange = computed(() => props.start && props.end && props.start.startLine <= props.end.startLine)
function summary(item: Exclude<Entry, { kind: '区间' }>) {
  const text = fields.filter(key => item.filters[key].values.length).map(key =>
    (item.filters[key].exclude ? '排除 ' : '') + labels[key] + ' × ' + item.filters[key].values.length)
  if (item.kind === '场景' && item.open) text.push(item.options.query)
  return text.join(' · ') || '全部事件'
}
function clone(value: Filters): Filters {
  return JSON.parse(JSON.stringify(value))
}
function save(kind: Entry['kind']) {
  if (!available.value) return
  const title = name.value
  const { search, start, end } = props
  if (kind === '区间') {
    if (!validRange.value || !start || !end) return
    entries.value.push({ kind, name: title, start, end })
  } else if (kind === '筛选') {
    entries.value.push({ kind, name: title, filters: clone(filters.value) })
  } else {
    entries.value.push({ kind, name: title, filters: clone(filters.value), options: { ...search.options },
      open: search.open.value, limited: search.limited.value, linked: search.linked.value })
  }
  name.value = ''
}
function apply(item: Entry) {
  if (item.kind === '区间') {
    emit('range', item.start, item.end)
    emit('jump', item.start.startLine)
    return
  }
  filters.value = clone(item.filters)
  if (item.kind === '场景') {
    const { search } = props
    Object.assign(search.options, item.options)
    search.limited.value = item.limited
    search.open.value = item.open
    search.linked.value = item.linked
  }
}
watch(() => props.content, () => {
  entries.value = entries.value.filter(item => item.kind !== '区间')
  name.value = ''
})
</script>

<style scoped>
button { padding: 5px 8px; color: var(--el-color-primary); cursor: pointer; border-radius: 4px; }
button:hover { background: var(--el-color-primary-light-9); }
button:disabled { color: var(--el-text-color-placeholder); cursor: default; }
</style>
