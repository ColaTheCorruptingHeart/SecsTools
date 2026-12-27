<template>
  <div class="flex flex-col flex-1 min-h-0">
    <template v-for="(section, i) in sections" :key="section.id">
      <div class="flex items-center gap-1 h-9 shrink-0 bg-fill-light border-b border-border px-2">
        <button type="button" class="flex items-center gap-1 flex-1 min-w-0 cursor-pointer text-sm font-medium"
          :aria-expanded="section.open" :aria-label="(section.open ? '收起' : '展开') + section.label"
          @click="section.open = !section.open">
          <el-icon :class="{ 'rotate-90': section.open }"><ArrowRight /></el-icon>
          <span class="truncate">{{ section.label }}</span>
          <span class="text-xs text-fg-muted">{{ counts[section.id] }}</span>
        </button>
        <slot v-if="section.open" :name="section.id + 'Action'" />
      </div>
      <div v-show="section.open" :ref="el => { panels[i] = el as HTMLElement }" class="min-h-0 flex flex-col"
        :style="{ flex: section.weight + ' 0 ' + section.min + 'px' }">
        <slot :name="section.id" />
      </div>
      <div v-if="section.open && nextOpen(i) !== -1" class="divider" role="separator" tabindex="0"
        aria-orientation="horizontal" :aria-label="section.label + '高度'"
        :aria-valuenow="Math.round(section.weight / (section.weight + sections[nextOpen(i)]!.weight) * 100)"
        @pointerdown="start($event, i)" @pointermove="move" @lostpointercapture="stop"
        @keydown="adjust($event, i)" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { reactive } from 'vue'
import { ArrowRight } from '@element-plus/icons-vue'

type SectionId = 'sources' | 'dictionary' | 'sxfy'
interface Section { id: SectionId, label: string, min: number, weight: number, open: boolean }

defineProps<{ counts: Record<SectionId, number> }>()
const sections = reactive<Section[]>([
  { id: 'sources', label: 'CEID 来源', min: 48, weight: 100, open: true },
  { id: 'dictionary', label: 'CEID 事件字典', min: 96, weight: 500, open: true },
  { id: 'sxfy', label: 'SxFy匹配规则', min: 52, weight: 400, open: true }
])
const panels: HTMLElement[] = []
function nextOpen(index: number) {
  return sections.findIndex((item, i) => i > index && item.open)
}

// 仅分配相邻两个已展开区域的剩余高度，折叠、还原或窗口缩放时保留比例。
function pair(index: number) {
  const next = nextOpen(index)
  const upper = sections[index]!
  const lower = sections[next]!
  const height = panels[index]!.getBoundingClientRect().height - upper.min
  const space = height + panels[next]!.getBoundingClientRect().height - lower.min
  return { upper, lower, height, space, weight: upper.weight + lower.weight }
}
function resize(group: ReturnType<typeof pair>, delta: number) {
  if (group.space <= 0) return
  const ratio = Math.max(0, Math.min(1, (group.height + delta) / group.space))
  group.upper.weight = Math.max(1, Math.min(group.weight - 1, group.weight * ratio))
  group.lower.weight = group.weight - group.upper.weight
}
let drag: { group: ReturnType<typeof pair>, y: number, id: number } | undefined
function start(event: PointerEvent, index: number) {
  if (event.button || !event.isPrimary) return
  const handle = event.currentTarget as HTMLElement
  handle.setPointerCapture(event.pointerId)
  drag = { group: pair(index), y: event.clientY, id: event.pointerId }
}
function move(event: PointerEvent) {
  if (drag?.id === event.pointerId) resize(drag.group, event.clientY - drag.y)
}
function stop() {
  drag = undefined
}
function adjust(event: KeyboardEvent, index: number) {
  const step = event.shiftKey ? 40 : 10
  const delta = { ArrowUp: -step, ArrowDown: step, Home: -Infinity, End: Infinity }[event.key]
  if (delta === undefined) return
  event.preventDefault()
  resize(pair(index), delta)
}
</script>

<style scoped>
.divider { display: grid; place-items: center; height: 8px; flex: none; cursor: row-resize; touch-action: none; user-select: none; }
.divider::before { content: ''; width: 36px; height: 3px; border-radius: 3px; background: var(--el-border-color); }
.divider:is(:hover,:active,:focus-visible)::before { width: 100%; background: var(--el-color-primary); }
</style>
