<template>
  <div class="filter-tools">
    <el-popover v-model:visible="open" trigger="click" placement="left-start" :width="448" @hide="review = false"
      :popper-style="{ padding: 0, maxWidth: 'calc(100vw - 20px)' }" :persistent="false">
      <template #reference>
        <button class="pick" :class="{ active: model.focus.length && !model.paused }" :aria-expanded="open">
          <el-icon><Star /></el-icon>关注事件<span v-if="model.focus.length">{{ model.focus.length }}</span>
        </button>
      </template>
      <FocusPicker v-if="open" v-model="model" :config="config" :events="events" :review="review" @close="open = false" />
    </el-popover>
    <button :aria-expanded="advanced" class="advanced" :class="{ mode: activeFields }" @click="advanced = !advanced">
      高级筛选{{ activeFields ? ' · ' + activeFields : '' }}<el-icon><ArrowUp v-if="advanced" /><ArrowDown v-else /></el-icon>
    </button>
    <el-popover v-model:visible="showPresets" trigger="click" placement="bottom-end" :width="288">
      <template #reference><button :aria-expanded="showPresets">预设</button></template>
      <section class="text-xs" aria-label="筛选预设" @keydown.esc="showPresets = false">
        <div class="flex gap-2 items-center">
          <el-input size="small" v-model="name" maxlength="60" aria-label="筛选预设名称" placeholder="输入预设名称" @keyup.enter="save" />
          <el-button type="primary" size="small" :disabled="!name.trim() || duplicate" @click="save">保存当前</el-button>
        </div>
        <p class="my-2 text-fg-muted">{{ duplicate ? '名称已使用，请换一个名称' : '含关注和高级筛选，可跨文件使用，刷新后清空。' }}</p>
        <el-scrollbar max-height="240px">
          <div v-for="preset in presets" :key="preset.name" class="flex gap-2 items-center border-t border-border py-1">
            <button class="text-left min-w-0 flex-1" :title="preset.name" @click="apply(preset)">
              <span class="block truncate">{{ preset.name }}</span>
              <span class="block truncate text-fg-muted">{{ filterSummary(preset.filters) }}</span>
            </button>
            <button :aria-label="'删除预设 ' + preset.name" @click="presets = presets.filter(p => p !== preset)">删除</button>
          </div>
        </el-scrollbar>
      </section>
    </el-popover>
    <button class="mode ml-auto" @click="model = emptyFilters()">重置筛选</button>
  </div>
  <div v-if="model.focus.length" class="focus-state">
    <span v-if="model.paused">关注已暂停</span>
    <template v-else>
      <button v-for="tag in focusTags" :key="tag.id" class="focus-tag" :title="tag.title" :aria-label="'移除关注 ' + tag.title"
        @click="model = { ...model, focus: changeFocus(model.focus, [tag.entry], 'remove') }">
        <span class="truncate">{{ tag.label }}</span><el-icon><Close /></el-icon>
      </button>
      <button v-if="model.focus.length > focusTags.length" class="mode" aria-label="查看其他关注项" @click="review = true; open = true">
        +{{ model.focus.length - focusTags.length }}
      </button>
    </template>
    <button class="mode ml-auto" @click="model = { ...model, paused: !model.paused }">
      {{ model.paused ? '恢复关注' : '暂停关注' }}
    </button>
  </div>
  <div v-show="advanced" class="grid grid-cols-2 gap-1.5 px-2 pb-2">
    <p class="col-span-2 text-xs text-fg-muted">在当前结果中同时满足以下条件</p>
    <div v-for="field in fields" :key="field" class="min-w-0" :data-testid="'facet-' + field">
      <el-select-v2 size="small" class="w-full" :class="{ excluded: model[field].exclude }"
        :model-value="model[field].values" :options="choices[field].value" :aria-label="labels[field]"
        :fit-input-width="246" :popper-class="'timeline-facet-' + field" multiple filterable collapse-tags clearable :reserve-keyword="false"
        :placeholder="(model[field].exclude ? '排除 ' : '') + labels[field]"
        no-data-text="暂无匹配事件" no-match-text="无匹配值"
        @update:model-value="setValues(field, $event)"
        @visible-change="onOpen(field, $event)">
        <template #tag>
          <span v-if="model[field].values.length" class="truncate text-xs font-mono max-w-[85%]"
            :class="model[field].exclude ? 'text-danger' : 'text-primary'">
            {{ model[field].exclude ? '排除 ' : '' }}{{ labels[field] }} · {{ model[field].values.length }}
          </span>
        </template>
        <template #header>
          <div class="flex items-center justify-between text-xs" @mousedown.prevent>
            <button class="mode" :aria-pressed="model[field].exclude" @click="toggleMode(field)">
              {{ model[field].exclude ? '排除' : '包含' }} ⇄
            </button>
            <button @click="bulk(field, false)">全选</button>
            <button @click="bulk(field, true)">反选</button>
            <button @click="setValues(field, [])">清空</button>
          </div>
        </template>
        <template #default="{ item }">
          <div class="flex items-center justify-between pr-4 gap-2">
            <span class="truncate" :title="item.label">{{ item.label }}</span>
            <span class="text-fg-muted font-mono text-xs">{{ item.count }}</span>
          </div>
        </template>
      </el-select-v2>
    </div>
    <el-scrollbar v-if="tags.length" max-height="56px" class="col-span-2" view-class="flex gap-1 flex-wrap">
      <el-tag v-for="tag in tags" :key="tag.field + tag.value" size="small" closable
        :type="model[tag.field].exclude ? 'danger' : 'primary'"
        @close="remove(tag.field, tag.value)">
        <span class="inline-block max-w-40 truncate align-middle" :title="tag.label">{{ model[tag.field].exclude ? '排除 ' : '' }}{{ tag.label }}</span>
      </el-tag>
    </el-scrollbar>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch, type ComputedRef } from 'vue'
import { ArrowDown, ArrowUp, Close, Star } from '@element-plus/icons-vue'
import { fields, labels, filterOptions, filterSummary, emptyFilters, cloneFilters, type Field, type Filters, type FilterPreset } from '../filters'
import { changeFocus, focusId, type FocusRules } from '../focus'
import FocusPicker from './FocusPicker.vue'
import type { TimelineItem } from '../types'

const model = defineModel<Filters>({ required: true })
const presets = defineModel<FilterPreset[]>('presets', { required: true })
const props = defineProps<{ events: TimelineItem[]; names: Map<string, string>; config: FocusRules }>()
const advanced = ref(false)
const open = ref(false)
const review = ref(false)
const showPresets = ref(false)
const name = ref('')
const duplicate = computed(() => presets.value.some(p => p.name === name.value.trim()))
const activeFields = computed(() => fields.filter(key => model.value[key].values.length).length)
watch(activeFields, (count, previous) => { if (count && !previous) advanced.value = true })
const focusTags = computed(() => model.value.focus.slice(0, 3).map(entry => {
  const id = focusId(entry)
  if ('ruleId' in entry) {
    const rule = props.config.rules.find(r => r.id === entry.ruleId)
    const code = rule ? 'S' + rule.s + 'F' + rule.f : entry.ruleId
    const values = entry.values.length > 1 ? ' · ' + entry.values.length + ' 个值'
      : entry.values.length ? ' · ' + (entry.values[0] || '（空值）') : ''
    return { id, entry, label: code + values, title: (props.names.get(id) ?? code) + ' ' + (rule?.keyPos ?? '') + values }
  }
  const name = props.config.sources.find(source => source.id === entry.sourceId)?.name ?? entry.sourceId
  const label = entry.ceid + ' · ' + name
  return { id, entry, label, title: 'CEID ' + entry.ceid + ' · ' + (props.names.get('ceid/' + entry.sourceId) ?? name) }
}))
function save() {
  if (!name.value.trim() || duplicate.value) return
  presets.value = [...presets.value, { name: name.value.trim(), filters: cloneFilters(model.value) }]
  name.value = ''
}
function apply(preset: FilterPreset) {
  model.value = cloneFilters(preset.filters)
  showPresets.value = false
}
const opened = ref<Field>()
const choices = Object.fromEntries(fields.map(field => [field, computed(() => {
  if (opened.value !== field) {
    return model.value[field].values.map(value => ({
      value, label: field === 'source' ? props.names.get(value) ?? value : value, count: 0
    }))
  }
  return filterOptions(props.events, model.value, field, props.names)
})])) as Record<Field, ComputedRef<ReturnType<typeof filterOptions>>>

const tags = computed(() => fields.flatMap(field => model.value[field].values.slice(0, 8).map(value => ({
  field, value, label: field === 'source' ? props.names.get(value) ?? value : value
}))))

function remove(field: Field, value: string) {
  setValues(field, model.value[field].values.filter(key => key !== value))
}

function onOpen(field: Field, open: boolean) {
  if (open) opened.value = field
  else if (opened.value === field) opened.value = undefined
}

function setValues(field: Field, values: string[]) {
  model.value = { ...model.value, [field]: { ...model.value[field], values } }
}

function toggleMode(field: Field) {
  const current = model.value[field]
  model.value = { ...model.value, [field]: { ...current, exclude: !current.exclude } }
}

function bulk(field: Field, invert: boolean) {
  const selected = new Set(model.value[field].values)
  setValues(field, choices[field].value.filter(row => row.count && !(invert && selected.has(row.value))).map(row => row.value))
}
</script>

<style scoped>
.filter-tools, .focus-state { display: flex; align-items: center; gap: 9px; padding: 0 8px 8px; font-size: 12px; flex-wrap: wrap; }
.filter-tools button { display: inline-flex; align-items: center; gap: 3px; height: 26px; }
.pick { padding: 0 7px; border-radius: 5px; border: 1px solid var(--el-color-primary-light-5); color: var(--el-color-primary); background: var(--el-bg-color); }
.pick.active, .pick:hover { background: var(--el-color-primary-light-9); border-color: var(--el-color-primary); }
.focus-state { justify-content: space-between; color: var(--el-text-color-regular); flex-wrap: nowrap; }
.focus-tag { display: flex; align-items: center; gap: 2px; min-width: 0; padding: 2px 4px; border-radius: 4px; font: 11px/16px Consolas, monospace; background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
.focus-tag:hover { background: var(--el-color-primary-light-8); }
button { cursor: pointer; white-space: nowrap; }
button:hover, .mode { color: var(--el-color-primary); }
.excluded :deep(.el-select__prefix), .mode[aria-pressed=true] { color: var(--el-color-danger); }
</style>
