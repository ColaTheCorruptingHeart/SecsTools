<template>
  <div class="flex-1 min-w-0 bg-surface rounded-xl border border-border shadow-sm flex flex-col overflow-hidden min-h-[420px] lg:min-h-0">
    <div class="bg-fill-light border-b border-border px-3 py-2 flex flex-wrap items-center justify-between gap-1">
      <div class="flex min-w-0 items-center gap-2 text-sm">
        <span class="shrink-0 font-medium text-fg-regular">日志内容</span>
        <span v-if="logFileName" class="truncate text-xs text-fg-placeholder" :title="logFileName">
          {{ logFileName }}
        </span>
      </div>
      <slot name="header-actions"></slot>
    </div>
    <slot name="search"></slot>
    <div class="flex-1 min-h-0 overflow-hidden relative group">
      <div
        v-if="logContent !== null && performanceHint"
        class="pointer-events-none absolute top-3 right-4 z-20 rounded bg-fill-dark px-2 py-1 text-[11px] text-fg shadow-sm"
      >
        {{ performanceHint }}
      </div>

      <Codemirror
        v-if="logContent !== null"
        v-model="logContentModel"
        :style="{ height: '100%' }"
        :extensions="extensions"
        @ready="emit('ready', $event)"
        @scroll="emit('scroll')"
      />
      <div v-else class="h-full flex items-center justify-center text-fg-placeholder text-sm">
        请点击上方按钮加载日志文件，支持多文件导入
      </div>

      <div
        v-if="logContent !== null && markerItems.length > 0 && hasView"
        class="absolute top-0 right-0 w-3.5 pointer-events-none z-10 opacity-100 transition-opacity"
        :style="{ bottom: bottomOffset + 'px' }"
      >
        <div
          v-for="(item, index) in markerItems"
          :key="'mark-' + index"
          class="absolute right-0.5 z-20 h-0.75 w-2.5 rounded-[1px] opacity-40 transition-all group-hover:opacity-60 hover:scale-110"
          :style="{ top: getScrollMarkerTop(item.line), backgroundColor: getMarkerColor(item.ceid, item.type, item.ruleId) }"
        ></div>
      </div>

      <slot name="body-actions"></slot>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Codemirror } from 'vue-codemirror'
import type { Extension } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import type { TimelineItem } from '../types'

const props = defineProps<{
  logContent: string | null
  logFileName: string
  extensions: Extension[]
  markerItems: TimelineItem[]
  bottomOffset: number
  hasView: boolean
  performanceHint: string
  getMarkerColor: (id: string, type?: TimelineItem['type'], ruleId?: string) => string
  getScrollMarkerTop: (line: number) => string
}>()

const emit = defineEmits<{
  'update:logContent': [value: string]
  ready: [payload: { view: EditorView }]
  scroll: []
}>()

const logContentModel = computed({
  get: () => props.logContent ?? '',
  set: (value: string) => {
    emit('update:logContent', value)
  }
})
</script>
