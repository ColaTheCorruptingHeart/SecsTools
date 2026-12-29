<template>
  <div ref="root" class="tool-columns grid flex-1 min-h-0 min-w-0"
    :class="{ 'is-stacked': stacked, 'is-collapsed': collapsed }"
    :style="{ gridTemplateColumns: columns }">
    <template v-if="$slots.input">
      <button v-if="collapsed" ref="expandButton" type="button" class="source-rail"
        :title="'展开' + leftLabel" :aria-label="'展开' + leftLabel" @click="toggleSource">
        <el-icon><DArrowRight /></el-icon>
        <span>{{ leftLabel }}</span>
      </button>
      <div v-show="!collapsed" class="bg-surface rounded-xl border border-border shadow-sm flex flex-col h-full overflow-hidden">
        <div class="bg-fill-light border-b border-border px-4 py-2 flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div class="flex items-center gap-2">
            <span class="text-sm font-medium text-fg-regular">{{ leftLabel }}</span>
            <button ref="collapseButton" type="button" class="source-toggle"
              :title="'收起' + leftLabel" :aria-label="'收起' + leftLabel" @click="toggleSource">
              <el-icon><DArrowLeft /></el-icon>
            </button>
          </div>
          <div class="flex items-center gap-2 flex-wrap">
            <slot name="actions" />
          </div>
        </div>
        <slot name="input" />
      </div>
    </template>
    <slot />
    <div v-for="bar in bars" :key="bar.side"
      class="column-splitter" :style="{ gridColumn: bar.side === 'left' ? 2 : 4 }"
      role="separator" tabindex="0" aria-orientation="vertical"
      :aria-label="bar.label + '宽度'" :aria-valuenow="bar.size"
      :aria-valuemin="bar.min" :aria-valuemax="bar.max"
      title="拖动或按左右方向键调整栏宽，双击或按 Enter 恢复默认栏宽"
      @pointerdown="start($event, bar)" @pointermove="move($event, bar)"
      @lostpointercapture="stop" @keydown="adjust($event, bar)" @dblclick="reset" />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useSlots, watch } from 'vue'
import { DArrowLeft, DArrowRight } from '@element-plus/icons-vue'

const props = withDefaults(defineProps<{
  tool: string
  leftLabel: string
  minLeft?: number
  minCenter?: number
  right?: { label: string, min: number, initial: number }
}>(), { minLeft: 260, minCenter: 260 })

const slots = useSlots()
const collapsed = defineModel<boolean>('collapsed', { default: false })
const expandButton = ref<HTMLButtonElement>()
const collapseButton = ref<HTMLButtonElement>()
const key = `secs-tools:${props.tool}:columns`
const root = ref<HTMLElement>()
const width = ref(0)
const gutter = 10
const preferred = ref<{ left?: number, right?: number }>({})
let observer: ResizeObserver

onMounted(() => {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
    if (Number.isFinite(saved.left)) preferred.value.left = saved.left
    if (Number.isFinite(saved.right)) preferred.value.right = saved.right
    if (saved.collapsed === true && slots.input) collapsed.value = true
  } catch { /* 存储不可用时保留默认布局 */ }
  const element = root.value!
  const measure = () => { width.value = element.clientWidth }
  measure()
  observer = new ResizeObserver(measure)
  observer.observe(element)
})
onUnmounted(() => observer.disconnect())

function save() {
  try {
    localStorage.setItem(key, JSON.stringify({ ...preferred.value, collapsed: collapsed.value }))
  } catch { /* 仍可在当前页面调整布局 */ }
}
watch(collapsed, save)

async function toggleSource() {
  collapsed.value = !collapsed.value
  await nextTick()
  const button = collapsed.value ? expandButton.value : collapseButton.value
  button?.focus({ preventScroll: true })
}

function reset() {
  preferred.value = {}
  save()
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Math.round(value)))
}

// 中间栏占用剩余空间。窗口缩小时仅限制显示宽度，不覆盖用户保存的尺寸。
const available = computed(() => width.value - gutter * (props.right ? 2 : 1))
const stacked = computed(() => available.value < props.minLeft + props.minCenter + (props.right?.min ?? 0))
const sizes = computed(() => {
  const total = available.value
  const right = props.right
    ? clamp(preferred.value.right ?? props.right.initial, props.right.min, total - props.minLeft - props.minCenter)
    : 0
  const remaining = total - right
  // 三栏沿用构造器原先的 1fr / minmax(320px, 0.48fr) 默认比例。
  const initial = props.right ? Math.min(remaining / 1.48, remaining - 320) : remaining / 2
  const left = clamp(preferred.value.left ?? initial, props.minLeft, remaining - props.minCenter)
  return { left, right }
})
const columns = computed(() => {
  if (stacked.value) return 'minmax(0, 1fr)'
  if (collapsed.value) return '32px minmax(0, 1fr)'
  const { left, right } = sizes.value
  return `${left}px ${gutter}px minmax(0, 1fr)` + (props.right ? ` ${gutter}px ${right}px` : '')
})

interface Bar {
  side: 'left' | 'right'
  label: string
  size: number
  min: number
  max: number
}

const bars = computed<Bar[]>(() => {
  if (stacked.value || collapsed.value) return []
  const { left, right } = sizes.value
  const space = available.value - props.minCenter
  const result: Bar[] = [
    { side: 'left', label: props.leftLabel, size: left, min: props.minLeft, max: space - right }
  ]
  if (props.right) {
    result.push({ side: 'right', label: props.right.label, size: right, min: props.right.min, max: space - left })
  }
  return result
})

function resize(bar: Bar, size: number) {
  preferred.value = { ...sizes.value, [bar.side]: clamp(size, bar.min, bar.max) }
}

let drag: { id: number, x: number, size: number } | undefined
function start(event: PointerEvent, bar: Bar) {
  if (event.button !== 0 || !event.isPrimary) return
  event.preventDefault()
  const target = event.currentTarget as HTMLElement
  target.setPointerCapture(event.pointerId)
  drag = { id: event.pointerId, x: event.clientX, size: bar.size }
}
function move(event: PointerEvent, bar: Bar) {
  if (drag?.id !== event.pointerId) return
  const delta = event.clientX - drag.x
  resize(bar, drag.size + (bar.side === 'left' ? delta : -delta))
}
function stop(event: PointerEvent) {
  if (drag?.id !== event.pointerId) return
  drag = undefined
  save()
}
function adjust(event: KeyboardEvent, bar: Bar) {
  const step = (event.shiftKey ? 40 : 10) * (bar.side === 'left' ? 1 : -1)
  switch (event.key) {
    case 'ArrowLeft': resize(bar, bar.size - step); break
    case 'ArrowRight': resize(bar, bar.size + step); break
    case 'Home': resize(bar, bar.min); break
    case 'End': resize(bar, bar.max); break
    case 'Enter': reset(); break
    default: return
  }
  event.preventDefault()
  save()
}
</script>

<style scoped>
.tool-columns :deep(.el-button + .el-button) { margin-left: 0; }

.source-toggle,
.source-rail {
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  cursor: pointer;
  color: var(--el-text-color-regular);
}
.source-toggle { width: 24px; height: 24px; }
.source-rail {
  flex-direction: column;
  gap: 8px;
  background: var(--el-fill-color-light);
  border: 1px solid var(--el-border-color);
  font-size: 13px;
}
.source-rail span { writing-mode: vertical-rl; }
.is-stacked .source-rail { flex-direction: row; }
.is-stacked .source-rail span { writing-mode: horizontal-tb; }
.is-stacked .source-rail .el-icon, .is-stacked .source-toggle .el-icon { transform: rotate(90deg); }
.source-toggle:hover,
.source-rail:hover {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}

.tool-columns { grid-template-rows: minmax(0, 1fr); }
.is-stacked { grid-template-rows: none; grid-auto-rows: minmax(250px, 1fr); gap: 10px; overflow-y: auto; }
.is-collapsed { gap: 4px; }
.is-stacked.is-collapsed { grid-template-rows: 32px minmax(250px, 1fr); }
.column-splitter {
  grid-row: 1;
  display: grid;
  place-items: center;
  cursor: col-resize;
  touch-action: none;
  user-select: none;
}
.column-splitter::before {
  content: '';
  width: 3px;
  height: 36px;
  border-radius: 3px;
  background: var(--el-border-color);
}
.column-splitter:focus-visible { outline: 2px solid var(--el-color-primary-light-5); outline-offset: -2px; }
.column-splitter:is(:hover, :active, :focus-visible)::before {
  height: 100%;
  background: var(--el-color-primary);
}
</style>
