<template>
  <div class="min-w-0 bg-surface rounded-xl border border-border shadow-sm flex flex-col overflow-hidden min-h-[260px] h-full">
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
        v-if="doc && performanceHint"
        class="pointer-events-none absolute top-3 right-4 z-20 rounded bg-fill-dark px-2 py-1 text-[11px] text-fg shadow-sm"
      >
        {{ performanceHint }}
      </div>

      <div v-if="doc" ref="host" class="h-full" @wheel.passive="emit('wheel')" />
      <div v-else class="h-full flex items-center justify-center text-fg-placeholder text-sm">
        <div class="text-center">点击上方按钮或拖入日志文件<br />合计最多 {{ maxLines }} 行、{{ maxMiB }} MiB</div>
      </div>

      <div
        v-if="doc && markerItems.length > 0 && hasView"
        class="absolute top-0 right-0 w-3.5 pointer-events-none z-10 opacity-100 transition-opacity"
        :style="{ bottom: bottomOffset + 'px' }"
      >
        <div
          v-for="(item, index) in markerItems"
          :key="'mark-' + index"
          class="absolute right-0.5 z-20 h-0.75 w-2.5 rounded-[1px] opacity-40 transition-all group-hover:opacity-60 hover:scale-110"
          :style="{ top: getScrollMarkerTop(item.line), backgroundColor: getMarkerColor(item) }"
        ></div>
      </div>

      <slot name="body-actions"></slot>
    </div>
    <footer class="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-border bg-fill-light px-3 py-1.5 text-xs text-fg-muted tabular-nums"
      data-testid="status-bar">
      <slot name="status" />
    </footer>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { DEFAULT_CONFIG } from 'vue-codemirror'
import { EditorState, type Extension, type Text } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import type { TimelineItem } from '../types'
import { LOG_TIMELINE_LIMITS } from '../config'

const maxLines = LOG_TIMELINE_LIMITS.importMaxLines.toLocaleString()
const maxMiB = LOG_TIMELINE_LIMITS.importMaxBytes / 1024 / 1024

const props = defineProps<{
  doc: Text | null
  logFileName: string
  extensions: Extension[]
  markerItems: TimelineItem[]
  bottomOffset: number
  hasView: boolean
  performanceHint: string
  getMarkerColor: (item: TimelineItem) => string
  getScrollMarkerTop: (line: number) => string
}>()

const emit = defineEmits<{
  dispose: []
  ready: [payload: { view: EditorView }]
  wheel: []
}>()

const host = ref<HTMLElement>()
// 直接使用构建好的 Text，避免字符串 v-model 再次拆行。保留原有默认快捷键和选区行为。
watch([host, () => props.doc], ([parent, doc], _, cleanup) => {
  if (!parent || !doc) return
  const view = new EditorView({
    parent, doc,
    extensions: [
      DEFAULT_CONFIG.extensions ?? [], props.extensions, EditorState.tabSize.of(2),
      EditorView.theme({ '&': { height: '100%' } })
    ]
  })
  emit('ready', { view })
  cleanup(() => {
    view.destroy()
    emit('dispose')
  })
}, { flush: 'post' })
</script>
