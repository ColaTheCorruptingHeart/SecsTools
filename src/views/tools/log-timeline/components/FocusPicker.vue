<template>
  <section class="picker" role="dialog" aria-label="关注事件" @keydown.esc.stop="back">
    <header>
      <button v-if="detail" class="action" @click="back"><el-icon><ArrowLeft /></el-icon> 返回</button>
      <strong>{{ detail ? detail.code + ' · 关键值' : '关注事件' }}</strong>
      <span class="hint truncate">{{ detail ? '仅限制本规则，留空不限' : '匹配任一项，未勾选时不限' }}</span>
      <button class="close" aria-label="关闭关注事件" @click="emit('close')"><el-icon><Close /></el-icon></button>
    </header>
    <div v-if="detail" class="tools">
      <el-input v-model="keyQuery" :prefix-icon="Search" size="small" clearable placeholder="搜索关键值" aria-label="搜索关键值" />
      <button class="action" @click="setKeys([])">不限关键值</button>
    </div>
    <div v-else class="tools">
      <el-input v-model="query" :prefix-icon="Search" size="small" clearable aria-label="搜索关注事件" placeholder="编号、名称、来源或路径" />
      <div class="switch">
        <button :aria-pressed="!bySource" @click="bySource = false">按 CEID</button>
        <button :aria-pressed="bySource" @click="bySource = true">按来源</button>
      </div>
    </div>
    <div v-if="!detail" class="tools">
      <el-checkbox v-model="onlySelected" size="small">仅看已选</el-checkbox>
      <el-checkbox v-model="hitsOnly" size="small">仅看有命中</el-checkbox>
      <button class="action ml-auto" :disabled="!shown.length" @click="bulk(shown, 'add')">全选</button>
      <button class="action" :disabled="!shown.length" @click="bulk(shown, 'invert')">反选</button>
    </div>
    <div class="body">
      <template v-if="detail">
        <VirtualRows v-if="keys.length" :count="keys.length" :height="34" :row-at="i => keys[i]!" v-slot="{ row: key }">
          <div class="row">
            <el-checkbox class="choice" size="small" :model-value="selectedKeys.has(key)" @change="toggleKey(key)">
              <code class="truncate" :title="key">{{ key || '（空值）' }}</code>
            </el-checkbox>
            <span class="count">{{ keyCounts.get(key) ?? 0 }}</span>
          </div>
        </VirtualRows>
        <p v-else class="empty">没有匹配的关键值</p>
      </template>
      <VirtualRows v-else-if="rows.length" :key="listKey" :count="rows.length" :height="36"
        :row-at="i => rows[i]!" v-slot="{ row }">
        <div v-if="row.kind === 'section'" class="row section">
          <strong>{{ row.title }}</strong><span class="hint">{{ row.items.length }} 项</span>
          <button class="action ml-auto" @click="bulk(row.items, 'add')">全选</button>
          <button class="action" @click="bulk(row.items, 'invert')">反选</button>
        </div>
        <div v-else-if="row.kind === 'group'" class="row group">
          <button :aria-label="(collapsed.has(row.id) ? '展开 ' : '收起 ') + row.title"
            :aria-expanded="!collapsed.has(row.id)" @click="toggleGroup(row.id)">
            <el-icon><ArrowRight v-if="collapsed.has(row.id)" /><ArrowDown v-else /></el-icon>
          </button>
          <el-checkbox class="choice" size="small" :model-value="row.all" :indeterminate="row.partial"
            @change="bulk(row.items, row.all ? 'remove' : 'add')">
            <span class="truncate" :title="row.title">{{ row.title }}</span>
          </el-checkbox>
          <span class="hint">{{ row.items.length }} {{ bySource ? '项' : '来源' }}</span>
          <span v-if="row.count != null" class="count">{{ row.count }}</span>
        </div>
        <div v-else class="row" :class="{ child: row.child, checked: selected.has(row.id) }">
          <el-checkbox class="choice" size="small" :title="row.title" :aria-label="row.title"
            :model-value="selected.has(row.id)" @change="bulk([row.choice], 'invert')">
            <i class="swatch" :style="{ backgroundColor: row.choice.color }"></i>
            <code v-if="!row.child || bySource">{{ row.choice.code }}</code>
            <span class="truncate">{{ row.label }}</span>
          </el-checkbox>
          <button v-if="row.choice.path" class="key-btn" :class="{ restricted: row.keys }"
            :aria-label="'限定关键值 ' + row.title" @click="editKeys(row.choice)">
            {{ row.keys ? '关键值 · ' + row.keys : '关键值' }} ›
          </button>
          <span class="count">{{ row.choice.count }}</span>
        </div>
      </VirtualRows>
      <p v-else class="empty">{{ onlySelected && !model.focus.length ? '尚未关注事件' : hitsOnly ? '没有匹配项，试试清空搜索或取消“仅看有命中”' : '没有匹配的选项，请检查搜索条件或已启用的规则' }}</p>
    </div>
    <footer>
      <span v-if="detail">{{ selectedKeys.size ? '已选 ' + selectedKeys.size + ' 个关键值' : '全部关键值' }}</span>
      <template v-else>
        <span aria-live="polite">已选 {{ model.focus.length }} 项{{ model.paused ? ' · 已暂停' : '' }}</span>
        <button class="action" :disabled="!model.focus.length" @click="update([])">清空关注</button>
        <span class="hint ml-auto" title="基于完整日志统计，不受其他筛选条件影响">右侧为原始命中数</span>
      </template>
      <el-button size="small" type="primary" @click="back">完成</el-button>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { ArrowLeft, ArrowRight, ArrowDown, Search, Close } from '@element-plus/icons-vue'
import type { Filters } from '../filters'
import type { TimelineItem } from '../types'
import { changeFocus, countFocusEvents, focusChoices, focusId, keyOptions, type Focus, type FocusRules, type Choice } from '../focus'
import VirtualRows from './VirtualRows.vue'

const model = defineModel<Filters>({ required: true })
const props = defineProps<{ events: TimelineItem[]; config: FocusRules; review: boolean }>()
const emit = defineEmits<{ close: [] }>()
const bySource = ref(false)
const onlySelected = ref(props.review)
const hitsOnly = ref(!props.review && !!props.events.length)
const query = ref('')
const collapsed = ref(new Set<string>())
const listKey = computed(() => JSON.stringify([bySource.value, query.value, onlySelected.value, hitsOnly.value]))
const selected = computed(() => new Map(model.value.focus.map(entry => [focusId(entry), entry])))
const counts = computed(() => countFocusEvents(props.events))
const choices = computed(() => focusChoices(props.config, counts.value, hitsOnly.value))
const shown = computed(() => {
  const term = query.value.trim().toLowerCase()
  const options = choices.value.filter(item => !onlySelected.value || selected.value.has(focusId(item.entry)))
  // 换规则后，预设中的旧项仍可单独移除。
  if (onlySelected.value && !hitsOnly.value) {
    const existing = new Set(options.map(item => focusId(item.entry)))
    for (const entry of model.value.focus) {
      if (!existing.has(focusId(entry))) options.push({
        entry, code: 'ruleId' in entry ? entry.ruleId : entry.ceid,
        desc: '规则未启用或已移除', source: 'ruleId' in entry ? '' : entry.sourceId, color: '', count: 0
      })
    }
  }
  return options.filter(item => !term || [item.code, item.desc, item.source, item.path].join(' ').toLowerCase().includes(term))
})

type Row =
  | { kind: 'section'; title: string; items: Choice[] }
  | { kind: 'group'; id: string; title: string; items: Choice[]; all: boolean; partial: boolean; count?: number }
  | { kind: 'item'; id: string; title: string; choice: Choice; label: string; child: boolean; keys: number }

const rows = computed(() => {
  const result: Row[] = []
  const rules: Choice[] = []
  const ceids: Choice[] = []
  const groups = new Map<string, Choice[]>()
  for (const choice of shown.value) {
    if ('ruleId' in choice.entry) rules.push(choice)
    else {
      ceids.push(choice)
      const id = bySource.value ? 'src/' + choice.entry.sourceId : 'id/' + choice.code
      const group = groups.get(id) ?? []
      group.push(choice)
      groups.set(id, group)
    }
  }
  function add(choice: Choice, child: boolean) {
    const id = focusId(choice.entry)
    const entry = selected.value.get(id)
    const info = [choice.desc, choice.path, child && bySource.value ? '' : choice.source].filter(Boolean).join(' · ')
    result.push({ kind: 'item', choice, id, child, title: [choice.code, choice.desc, choice.path, choice.source].filter(Boolean).join(' '),
      label: child && !bySource.value ? [choice.source, choice.desc].filter(Boolean).join(' · ') : info,
      keys: entry && 'ruleId' in entry ? entry.values.length : 0 })
  }
  if (rules.length) result.push({ kind: 'section', title: 'SxFy 规则', items: rules })
  for (const choice of rules) add(choice, false)
  if (ceids.length) result.push({ kind: 'section', title: 'CEID 事件', items: ceids })
  for (const [id, items] of groups) {
    const first = items[0]!
    if (!bySource.value && items.length === 1) { add(first, false); continue }
    const checked = items.filter(item => selected.value.has(focusId(item.entry))).length
    const desc = items.every(item => item.desc === first.desc) ? first.desc : ''
    const title = bySource.value ? first.source : [first.code, desc].filter(Boolean).join(' · ')
    const count = bySource.value ? items.reduce((n, item) => n + item.count, 0)
      : query.value.trim() || onlySelected.value ? undefined : counts.value.totals.get(first.code) ?? 0
    result.push({ kind: 'group', id, title, items, count, all: checked === items.length, partial: checked > 0 && checked < items.length })
    if (!collapsed.value.has(id)) for (const choice of items) add(choice, true)
  }
  return result
})
function toggleGroup(id: string) {
  if (!collapsed.value.delete(id)) collapsed.value.add(id)
}
function update(focus: Focus[]) {
  model.value = { ...model.value, focus, paused: false }
}
function bulk(items: Choice[], action: 'add' | 'remove' | 'invert') {
  update(changeFocus(model.value.focus, items.map(item => item.entry), action))
}
const detail = shallowRef<Choice>()
const keyQuery = ref('')
const ruleId = computed(() => detail.value && 'ruleId' in detail.value.entry ? detail.value.entry.ruleId : '')
const keyCounts = computed(() => keyOptions(props.events, ruleId.value))
const selectedKeys = computed(() => {
  const entry = detail.value && selected.value.get(focusId(detail.value.entry))
  return new Set(entry && 'ruleId' in entry ? entry.values : [])
})
const keys = computed(() => {
  const term = keyQuery.value.trim().toLowerCase()
  const values = [...keyCounts.value.keys()]
  for (const key of selectedKeys.value) if (!keyCounts.value.has(key)) values.push(key)
  return values.filter(key => key.toLowerCase().includes(term))
})
function editKeys(choice: Choice) {
  if (!selected.value.has(focusId(choice.entry))) bulk([choice], 'add')
  keyQuery.value = ''
  detail.value = choice
}
function toggleKey(key: string) {
  const next = new Set(selectedKeys.value)
  if (!next.delete(key)) next.add(key)
  setKeys([...next])
}
function setKeys(values: string[]) {
  update(model.value.focus.map(entry => 'ruleId' in entry && entry.ruleId === ruleId.value ? { ...entry, values } : entry))
}
function back() {
  if (detail.value) detail.value = undefined
  else emit('close')
}
</script>

<style scoped>
.picker { color: var(--el-text-color-regular); font-size: 12px; display: flex; flex-direction: column; max-height: calc(100vh - 32px); }
header, footer, .tools, .row, button { display: flex; align-items: center; gap: 8px; }
header, footer, .tools { padding: 10px 14px; flex-wrap: wrap; }
header { padding-bottom: 0; }
strong { color: var(--el-text-color-primary); font-weight: 600; }
header strong { font-size: 14px; }
.hint { color: var(--el-text-color-secondary); white-space: nowrap; }
button { cursor: pointer; }
button { flex: none; gap: 3px; white-space: nowrap; }
button:hover, .action, .key-btn { color: var(--el-color-primary); }
button:disabled { color: var(--el-text-color-disabled); cursor: default; }
.close { margin-left: auto; font-size: 16px; padding: 4px; }
.tools + .tools { padding-top: 0; gap: 12px; }
.tools :deep(.el-input) { flex: 1; min-width: 135px; }
.switch { display: flex; background: var(--el-fill-color); border-radius: 5px; padding: 2px; }
.switch button { padding: 2px 8px; border-radius: 4px; }
.switch [aria-pressed=true] { color: var(--el-color-primary); background: var(--el-bg-color); box-shadow: var(--el-box-shadow-lighter); }
.picker .el-checkbox { margin-right: 0; }
.row .choice { min-width: 0; flex: 1; height: 100%; }
.choice :deep(.el-checkbox__label) { display: flex; align-items: center; gap: 8px; min-width: 0; }
.body { height: min(360px, 46vh); min-height: 60px; border-block: 1px solid var(--el-border-color-light); }
.row { height: 100%; padding: 0 14px; }
.section { background: var(--el-fill-color-light); }
.group { font-weight: 500; }
.child { padding-left: 50px; }
.checked { background: color-mix(in srgb, var(--el-color-primary) 6%, transparent); }
.row:not(.section):hover { background: var(--el-color-primary-light-9); }
.swatch { width: 4px; height: 15px; flex: none; border-radius: 2px; }
code, .count { font: 12px Consolas, monospace; }
.swatch + code { flex: none; max-width: 44%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.count { color: var(--el-text-color-secondary); margin-left: auto; min-width: 3ch; text-align: right; }
.key-btn { font-size: 12px; padding: 2px 5px; }
.restricted { color: var(--el-color-primary); background: var(--el-bg-color); border: 1px solid var(--el-color-primary-light-5); border-radius: 4px; }
.empty { padding: 36px 15px; text-align: center; color: var(--el-text-color-secondary); }
footer :deep(.el-button) { margin-left: auto; }
</style>
