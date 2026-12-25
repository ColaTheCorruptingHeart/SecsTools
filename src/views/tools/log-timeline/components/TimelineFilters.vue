<template>
  <div class="grid grid-cols-2 gap-1.5 px-2 pb-2">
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
import { computed, ref, type ComputedRef } from 'vue'
import { fields, labels, filterOptions, type Field, type Filters } from '../filters'
import type { TimelineItem } from '../types'

const model = defineModel<Filters>({ required: true })
const props = defineProps<{ events: TimelineItem[]; names: Map<string, string> }>()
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
button { cursor: pointer; white-space: nowrap; }
button:hover, .mode { color: var(--el-color-primary); }
.excluded :deep(.el-select__prefix), .mode[aria-pressed=true] { color: var(--el-color-danger); }
</style>
