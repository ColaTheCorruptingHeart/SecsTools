<template>
  <div class="flex flex-col overflow-hidden min-h-[380px] h-full">
    <div class="bg-fill-light border-b border-border font-medium text-sm flex flex-col text-fg-regular shrink-0">
      <div class="h-10 px-2 flex gap-1 justify-between items-center">
        <button type="button" title="收起时间线" aria-label="收起时间线" @click="emit('collapse')"
          class="flex items-center gap-1 cursor-pointer rounded p-1 text-xs hover:text-primary hover:bg-primary-soft">
          时间线<el-icon><DArrowRight /></el-icon>
        </button>
        <button class="text-xs text-primary cursor-pointer" :aria-pressed="compact" @click="compact = !compact">
          {{ compact ? '标准模式' : '紧凑模式' }}
        </button>
        <span class="font-mono text-xs tabular-nums ml-auto" data-testid="event-count">{{ visibleCount }} / {{ events.length }} 个事件</span>
      </div>
      <TimelineFilters v-model="filters" v-model:presets="presets" :events="events" :names="sourceNames" :config="focusRules" />
    </div>

    <el-scrollbar ref="timelineScroll" class="flex-1 min-h-0" @scroll="handleViewportScroll" view-class="min-h-full">
      <div
        ref="timelineList"
        class="timeline-viewport pl-4 pr-2"
        tabindex="0"
        role="listbox"
        aria-label="SECS 日志时间线"
        @keydown="handleTimelineKeydown"
        @contextmenu.prevent="openTimelineContextMenu(null, $event)"
      >
        <div v-if="items.length" class="relative overflow-hidden" :style="{ height: scroll.track + 'px' }">
          <div
            v-for="virtualItem in visibleItems"
            :key="getItemKey(virtualItem.item)"
            class="absolute left-0 right-0"
            :style="{ top: virtualItem.top + 'px', height: itemHeight + 'px' }"
          >
            <div
              data-testid="timeline-item"
              :data-range-markers="virtualItem.item.rangeMarkers?.join(',') || undefined"
              :data-timeline-item-type="virtualItem.item.type || 'CEID'"
              :aria-selected="getItemKey(virtualItem.item) === currentItemKey"
              role="option"
              class="h-17 cursor-pointer border-l-[3px] p-2 rounded-r transition-colors group flex flex-col gap-1 hover:bg-fill-light"
              :class="{
                'is-compact': compact,
                'timeline-item--current': getItemKey(virtualItem.item) === currentItemKey,
                'timeline-item--flashing': getItemKey(virtualItem.item) === flashingItemKey,
                'timeline-item--range-start': hasRangeMarker(virtualItem.item, 'start'),
                'timeline-item--range-end': hasRangeMarker(virtualItem.item, 'end'),
                'timeline-item--range-marker': isRangeMarker(virtualItem.item)
              }"
              :style="{ borderLeftColor: getItemMarkerColor(virtualItem.item) }"
              @click="handleItemClick(virtualItem.sequence - 1)"
              @dblclick="emit('flashMessageBlock', virtualItem.item.line)"
              @contextmenu.prevent.stop="openTimelineContextMenu(virtualItem.item, $event)"
            >
              <div class="flex justify-between items-center gap-2">
                <div class="flex items-center gap-1.5 min-w-0 font-mono tracking-tight shrink-0">
                  <span
                    data-testid="timeline-item-sequence"
                    class="text-[10px] text-fg-muted tabular-nums"
                    :title="`序号 ${virtualItem.sequence}`"
                  >#{{ virtualItem.sequence }}</span>
                  <span class="text-[11px] text-fg-regular tabular-nums">{{ virtualItem.item.time }}</span>
                </div>
                <div class="flex items-center gap-2 min-w-0">
                  <span
                    v-for="marker in virtualItem.item.rangeMarkers"
                    :key="marker"
                    class="timeline-range-badge"
                    :class="`timeline-range-badge--${marker}`"
                  >{{ marker === 'start' ? '起点' : '终点' }}</span>
                  <span
                    v-if="!isRangeMarker(virtualItem.item)"
                    class="text-[10px] px-1.5 py-0.5 rounded font-mono truncate border"
                    :style="{
                      color: getMarkerColor(virtualItem.item),
                      backgroundColor: getMarkerColor(virtualItem.item) + '20',
                      borderColor: getMarkerColor(virtualItem.item) + '40'
                    }"
                  >{{ virtualItem.item.sxFy }}{{ virtualItem.item.ceid ? ' · CEID ' + virtualItem.item.ceid : '' }}</span>
                  <el-checkbox
                    v-if="!isRangeMarker(virtualItem.item)"
                    :model-value="selectedItemKeySet.has(getItemKey(virtualItem.item))"
                    @click.stop="handleItemCheckboxClick(virtualItem.item, $event)"
                    @change="handleItemCheckedChange(virtualItem.item, Boolean($event))"
                  />
                </div>
              </div>
              <div :title="describeSources(virtualItem.item)"
                class="timeline-item-desc text-sm font-medium text-fg-regular group-hover:opacity-80 leading-tight">
                {{ virtualItem.item.desc }}
                <span v-if="isRangeMarker(virtualItem.item) && virtualItem.item.sxFy" class="ml-1 font-mono text-xs text-fg-muted">
                  {{ virtualItem.item.sxFy }}
                </span>
              </div>
            </div>
          </div>
        </div>
        <el-empty v-else :description="events.length ? '当前筛选无结果，请重置筛选或检查搜索范围' : '暂无符合规则的数据'" :image-size="60" />
      </div>
    </el-scrollbar>

    <div class="p-2 border-t border-border flex-none flex flex-col gap-2 bg-fill-light">
      <div class="flex items-center justify-between text-xs text-fg-muted">
        <span>已勾选 {{ selectedItemKeys.length }} · 可见 {{ visibleChecked }}</span>
        <span>导出 {{ exportCount }} 条报文</span>
      </div>
      <div class="flex items-center gap-4 flex-wrap">
        <el-checkbox v-model="exportKeepTimeLineModel" size="small">保留时间行</el-checkbox>
        <el-checkbox v-model="exportSelectedOnlyModel" size="small">只导出已勾选报文</el-checkbox>
      </div>
      <div class="flex gap-2">
        <el-button class="ml-0! flex-1" size="small" type="primary" :loading="exportLoading" :disabled="!canExport || exportLoading" @click="emit('exportLogs')">
          <el-icon class="mr-1"><Download /></el-icon>
          导出命中报文
        </el-button>
        <el-button class="ml-0! flex-1" size="small" plain :loading="exportLoading" :disabled="!canExport || exportLoading" @click="emit('exportCommandSet')">
          <el-icon class="mr-1"><Download /></el-icon>
          导出报文集
        </el-button>
      </div>
    </div>

    <div
      v-if="timelineContextMenu.visible"
      class="timeline-context-menu secs-context-menu"
      :style="{ left: timelineContextMenu.left + 'px', top: timelineContextMenu.top + 'px' }"
      role="menu"
      aria-label="时间线选择操作"
      @click.stop
      @contextmenu.prevent.stop
    >
      <template v-if="isSelectableContextItem">
        <button class="secs-context-menu__item" type="button" role="menuitem" @click="focusItem(false)">
          <el-icon><Star /></el-icon><span>加入关注</span>
        </button>
        <button class="secs-context-menu__item" type="button" role="menuitem" @click="focusItem(true)">
          <el-icon><Aim /></el-icon><span>仅看此项</span>
        </button>
        <div class="secs-context-menu__separator"></div>
      </template>
      <button class="timeline-context-menu__item secs-context-menu__item" type="button" role="menuitem" :disabled="!visibleCount" @click="handleContextMenuAction('selectAll')">
        <el-icon><CircleCheck /></el-icon><span>全选</span>
      </button>
      <button class="timeline-context-menu__item secs-context-menu__item" type="button" role="menuitem" :disabled="!visibleCount" @click="handleContextMenuAction('clearAll')">
        <el-icon><CircleClose /></el-icon><span>取消全选</span>
      </button>
      <button class="timeline-context-menu__item secs-context-menu__item" type="button" role="menuitem" :disabled="!isSelectableContextItem || !timelineContextMenu.item?.sxFy" @click="handleContextMenuAction('selectSameSxFy')">
        <el-icon><Connection /></el-icon><span>选择同SxFy</span>
      </button>
      <button class="timeline-context-menu__item secs-context-menu__item" type="button" role="menuitem" :disabled="!isSelectableContextItem || !timelineContextMenu.item?.ceid" @click="handleContextMenuAction('selectSameCeid')">
        <el-icon><PriceTag /></el-icon><span>选择同CEID</span>
      </button>
      <button v-for="field in quickFields" :key="field" class="timeline-context-menu__item secs-context-menu__item"
        type="button" role="menuitem" :disabled="!isSelectableContextItem || !timelineContextMenu.item?.[field]"
        @click="quickFilter(field)">
        <el-icon><PriceTag /></el-icon><span>仅看相同{{ labels[field] }}</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { ScrollbarInstance } from 'element-plus'
import { DArrowRight, CircleCheck, CircleClose, Connection, Download, PriceTag, Star, Aim } from '@element-plus/icons-vue'
import { emptyFilters, labels, type Filters, type FilterPreset } from '../filters'
import { changeFocus, eventFocus, type FocusRules } from '../focus'
import TimelineFilters from './TimelineFilters.vue'
import { virtualScroll } from '../virtualScroll'
import type { RangeMarkerKind, TimelineItem } from '../types'

const compact = ref(false)
const itemHeight = computed(() => compact.value ? 48 : 76)
const OVERSCAN_COUNT = 6

const props = defineProps<{
  items: TimelineItem[]
  visibleCount: number
  selectedItemKeys: string[]
  events: TimelineItem[]
  sourceNames: Map<string, string>
  focusRules: FocusRules
  visibleChecked: number
  exportCount: number
  exportKeepTimeLine: boolean
  exportSelectedOnly: boolean
  canExport: boolean
  exportLoading: boolean
  getMarkerColor: (item: TimelineItem) => string
  getItemKey: (item: TimelineItem) => string
}>()

const emit = defineEmits<{
  collapse: []
  jump: [lineNumber: number]
  flashMessageBlock: [lineNumber: number]
  toggleItemChecked: [payload: { key: string, checked: boolean, shiftKey: boolean }]
  timelineContextAction: [payload: { action: 'selectAll' | 'clearAll' | 'selectSameSxFy' | 'selectSameCeid', key?: string }]
  timelineContextMenuOpened: []
  exportLogs: []
  exportCommandSet: []
  'update:exportKeepTimeLine': [value: boolean]
  'update:exportSelectedOnly': [value: boolean]
}>()

const selectedItemKeySet = computed(() => {
  return new Set(props.selectedItemKeys)
})

const isSelectableContextItem = computed(() => {
  return Boolean(timelineContextMenu.value.item && timelineContextMenu.value.item.type !== 'RangeMarker')
})

const isRangeMarker = (item: TimelineItem) => item.type === 'RangeMarker'

const hasRangeMarker = (item: TimelineItem, marker: RangeMarkerKind) => {
  return item.rangeMarkers?.includes(marker) ?? false
}

function describeSources(item: TimelineItem) {
  return item.sources?.map(source => (props.sourceNames.get('ceid/' + source.id) ?? source.id) + ' · L' + source.line)
    .join('\n') || item.desc
}

const getItemMarkerColor = (item: TimelineItem) => {
  if (hasRangeMarker(item, 'start')) return '#10b981'
  if (hasRangeMarker(item, 'end')) return '#ef4444'
  return props.getMarkerColor(item)
}

const timelineScroll = ref<ScrollbarInstance>()
const timelineList = ref<HTMLDivElement>()
const timelineViewportRef = computed(() => timelineScroll.value?.wrapRef)
const viewportHeight = ref(0)
const scrollTop = ref(0)
const currentItemKey = ref('')
let currentIndex = -1
const timelineContextMenu = ref<{
  visible: boolean
  left: number
  top: number
  item: TimelineItem | null
}>({
  visible: false,
  left: 0,
  top: 0,
  item: null
})

let resizeObserver: ResizeObserver | null = null
const flashingItemKey = ref('')
let flashTimer: number | undefined

const listPadding = 16
const scroll = computed(() => virtualScroll(props.items.length * itemHeight.value + 2 * listPadding, viewportHeight.value))
const offset = computed(() => Math.round(scrollTop.value * (scroll.value.scale - 1)))
const visibleRange = computed(() => {
  if (!props.items.length) {
    return { start: 0, end: 0 }
  }

  const visibleCount = Math.max(1, Math.ceil((viewportHeight.value || itemHeight.value) / itemHeight.value))
  const start = Math.max(0, Math.floor((scrollTop.value + offset.value - listPadding) / itemHeight.value) - OVERSCAN_COUNT)
  const end = Math.min(props.items.length, start + visibleCount + OVERSCAN_COUNT * 2)

  return { start, end }
})

const visibleItems = computed(() => {
  const { start, end } = visibleRange.value
  return props.items.slice(start, end).map((item, index) => {
    const absoluteIndex = start + index
    return {
      item,
      sequence: absoluteIndex + 1,
      top: listPadding + absoluteIndex * itemHeight.value - offset.value
    }
  })
})

function scrollToPosition(y: number) {
  const viewport = timelineViewportRef.value
  if (!viewport) return
  viewport.scrollTop = Math.max(0, y / scroll.value.scale)
  scrollTop.value = viewport.scrollTop
}

const lastCheckboxClick = ref<{ key: string, shiftKey: boolean } | null>(null)

const handleItemCheckboxClick = (item: TimelineItem, event: MouseEvent) => {
  lastCheckboxClick.value = {
    key: props.getItemKey(item),
    shiftKey: event.shiftKey
  }
}

const handleItemCheckedChange = (item: TimelineItem, checked: boolean) => {
  const key = props.getItemKey(item)
  const shiftKey = lastCheckboxClick.value?.key === key ? lastCheckboxClick.value.shiftKey : false

  lastCheckboxClick.value = null
  emit('toggleItemChecked', { key, checked, shiftKey })
}

function focusItem(only: boolean) {
  const item = timelineContextMenu.value.item
  if (!item || isRangeMarker(item)) return
  const current = only ? emptyFilters() : filters.value
  filters.value = { ...current, focus: changeFocus(current.focus, eventFocus(item), 'add') }
  closeTimelineContextMenu()
}

const quickFields = ['sxFy', 'ceid', 'keyValue'] as const
function quickFilter(field: typeof quickFields[number]) {
  const value = timelineContextMenu.value.item?.[field]
  if (value) filters.value = { ...filters.value, [field]: { exclude: false, values: [value] } }
  closeTimelineContextMenu()
}

const getContextMenuPosition = (event: MouseEvent) => {
  const menuWidth = 216
  const menuHeight = 288
  const margin = 8

  return {
    left: Math.max(margin, Math.min(event.clientX, window.innerWidth - menuWidth - margin)),
    top: Math.max(margin, Math.min(event.clientY, window.innerHeight - menuHeight - margin))
  }
}

const openTimelineContextMenu = (item: TimelineItem | null, event: MouseEvent) => {
  const position = getContextMenuPosition(event)

  emit('timelineContextMenuOpened')
  timelineContextMenu.value = {
    visible: true,
    left: position.left,
    top: position.top,
    item
  }
}

const closeTimelineContextMenu = () => {
  if (!timelineContextMenu.value.visible) {
    return
  }

  timelineContextMenu.value = {
    visible: false,
    left: 0,
    top: 0,
    item: null
  }
}

const handleContextMenuAction = (action: 'selectAll' | 'clearAll' | 'selectSameSxFy' | 'selectSameCeid') => {
  const item = timelineContextMenu.value.item
  emit('timelineContextAction', {
    action,
    key: item ? props.getItemKey(item) : undefined
  })
  closeTimelineContextMenu()
}

const syncViewportMetrics = () => {
  if (!timelineViewportRef.value) {
    return
  }

  viewportHeight.value = timelineViewportRef.value.clientHeight
  scrollTop.value = timelineViewportRef.value.scrollTop
}

const handleViewportScroll = () => {
  if (!timelineViewportRef.value) {
    return
  }

  scrollTop.value = timelineViewportRef.value.scrollTop
  closeTimelineContextMenu()
}

const revealItem = (itemIndex: number) => {
  const viewport = timelineViewportRef.value
  if (!viewport || itemIndex < 0) {
    return
  }

  const itemTop = listPadding + itemIndex * itemHeight.value
  const itemBottom = itemTop + itemHeight.value
  const top = viewport.scrollTop * scroll.value.scale
  if (itemTop < top) scrollToPosition(itemTop - listPadding)
  else if (itemBottom > top + viewport.clientHeight) scrollToPosition(itemBottom + listPadding - viewport.clientHeight)
}

const selectItemAtIndex = (itemIndex: number) => {
  const item = props.items[itemIndex]
  if (!item) {
    return
  }

  currentIndex = itemIndex
  currentItemKey.value = props.getItemKey(item)
  revealItem(itemIndex)
  emit('jump', item.line)
}

const handleItemClick = (index: number) => {
  const item = props.items[index]!
  currentIndex = index
  currentItemKey.value = props.getItemKey(item)
  timelineList.value?.focus({ preventScroll: true })
  emit('jump', item.line)
}

const isSameNavigationGroup = (currentItem: TimelineItem, candidate: TimelineItem) => {
  const currentType = currentItem.type || 'CEID'
  const candidateType = candidate.type || 'CEID'

  if (currentType !== candidateType) {
    return false
  }

  if (currentType === 'CEID') {
    return candidate.ceid === currentItem.ceid
  }

  if (currentType === 'SxFy') {
    return candidate.sxFy === currentItem.sxFy
  }

  return false
}

const findDirectionalItemIndex = (startIndex: number, direction: -1 | 1, sameGroupOnly: boolean) => {
  if (!sameGroupOnly) {
    const nextIndex = startIndex + direction
    return nextIndex >= 0 && nextIndex < props.items.length ? nextIndex : -1
  }

  const currentItem = props.items[startIndex]
  if (!currentItem) {
    return -1
  }

  for (let index = startIndex + direction; index >= 0 && index < props.items.length; index += direction) {
    const candidate = props.items[index]
    if (candidate && isSameNavigationGroup(currentItem, candidate)) {
      return index
    }
  }

  return -1
}

const handleTimelineKeydown = (event: KeyboardEvent) => {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
    return
  }

  event.preventDefault()
  const direction: -1 | 1 = event.key === 'ArrowUp' ? -1 : 1

  if (currentIndex < 0) {
    selectItemAtIndex(direction === 1 ? 0 : props.items.length - 1)
    return
  }

  const targetIndex = findDirectionalItemIndex(currentIndex, direction, event.ctrlKey)
  if (targetIndex >= 0) {
    selectItemAtIndex(targetIndex)
  }
}

const centerAndFlashItem = (item: TimelineItem) => {
  const itemIndex = props.items.indexOf(item)
  if (itemIndex < 0 || !timelineViewportRef.value) return
  const key = props.getItemKey(item)
  currentIndex = itemIndex

  syncViewportMetrics()
  currentItemKey.value = key
  scrollToPosition(listPadding + (itemIndex + 0.5) * itemHeight.value - viewportHeight.value / 2)

  if (flashTimer !== undefined) {
    window.clearTimeout(flashTimer)
    flashTimer = undefined
  }

  flashingItemKey.value = ''
  window.requestAnimationFrame(() => {
    flashingItemKey.value = key
    flashTimer = window.setTimeout(() => {
      if (flashingItemKey.value === key) {
        flashingItemKey.value = ''
      }
      flashTimer = undefined
    }, 1800)
  })
}

watch(itemHeight, (height, old) => {
  const previous = virtualScroll(props.items.length * old + 2 * listPadding, viewportHeight.value)
  const atBottom = previous.track > viewportHeight.value && scrollTop.value + viewportHeight.value >= previous.track - 1
  const index = scrollTop.value * previous.scale / old
  scrollToPosition(atBottom ? scroll.value.track * scroll.value.scale : index * height)
}, { flush: 'post' })

watch(() => props.items, (items) => {
  currentIndex = currentItemKey.value ? items.findIndex(item => props.getItemKey(item) === currentItemKey.value) : -1
  if (currentIndex < 0) currentItemKey.value = ''
  syncViewportMetrics()
}, { flush: 'post' })

const handleDocumentClick = () => {
  closeTimelineContextMenu()
}

const handleWindowKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') {
    closeTimelineContextMenu()
  }
}

onMounted(() => {
  syncViewportMetrics()
  document.addEventListener('click', handleDocumentClick)
  window.addEventListener('keydown', handleWindowKeydown)

  if (!timelineViewportRef.value) {
    return
  }

  resizeObserver = new ResizeObserver(() => {
    syncViewportMetrics()
  })
  resizeObserver.observe(timelineViewportRef.value)
})

onUnmounted(() => {
  document.removeEventListener('click', handleDocumentClick)
  window.removeEventListener('keydown', handleWindowKeydown)
  if (flashTimer !== undefined) {
    window.clearTimeout(flashTimer)
  }
  resizeObserver?.disconnect()
  resizeObserver = null
})

defineExpose({
  centerAndFlashItem
})

const filters = defineModel<Filters>('filters', { required: true })
const presets = defineModel<FilterPreset[]>('presets', { required: true })

const exportKeepTimeLineModel = computed({
  get: () => props.exportKeepTimeLine,
  set: (value: boolean) => {
    emit('update:exportKeepTimeLine', value)
  }
})

const exportSelectedOnlyModel = computed({
  get: () => props.exportSelectedOnly,
  set: (value: boolean) => {
    emit('update:exportSelectedOnly', value)
  }
})
</script>

<style scoped>
.is-compact { height: 46px; padding: 1px 6px; gap: 0; }
.is-compact :deep(.el-checkbox) { height: 22px; }
.is-compact .timeline-item-desc { font-size: 12px; -webkit-line-clamp: 1; }
.timeline-item-desc {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.timeline-viewport {
  outline: none;
}

.timeline-viewport:focus-visible {
  box-shadow: inset 0 0 0 2px var(--el-color-primary-light-7);
}

.timeline-item--current {
  z-index: 1;
  outline: 2px solid var(--el-color-primary);
  outline-offset: -2px;
  background-color: var(--el-color-primary-light-9);
}

.timeline-item--flashing {
  animation: timeline-item-flash 0.55s ease-in-out 3;
}

.timeline-item--range-start {
  background-color: rgba(16, 185, 129, 0.08);
}

.timeline-item--range-end {
  background-color: rgba(239, 68, 68, 0.08);
}

.timeline-item--range-start.timeline-item--range-end {
  border-left-color: #10b981 !important;
  box-shadow: inset 3px 0 0 #ef4444;
}

.timeline-item--range-marker {
  cursor: pointer;
  border-top: 1px dashed var(--el-border-color-darker);
  border-bottom: 1px dashed var(--el-border-color-darker);
}

.timeline-range-badge {
  flex: none;
  padding: 2px 6px;
  border: 1px solid currentColor;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  line-height: 14px;
}

.timeline-range-badge--start {
  color: #047857;
  background: #ecfdf5;
}

.timeline-range-badge--end {
  color: #b91c1c;
  background: #fef2f2;
}

:global(.dark) .timeline-item--range-start {
  background-color: rgba(16, 185, 129, 0.12);
}

:global(.dark) .timeline-item--range-end {
  background-color: rgba(239, 68, 68, 0.12);
}

:global(.dark) .timeline-item--range-marker {
  border-top-color: #475569;
  border-bottom-color: #475569;
}

:global(.dark) .timeline-range-badge--start {
  color: #6ee7b7;
  background: rgba(6, 78, 59, 0.55);
}

:global(.dark) .timeline-range-badge--end {
  color: #fca5a5;
  background: rgba(127, 29, 29, 0.5);
}

@keyframes timeline-item-flash {
  0%,
  100% {
    background-color: transparent;
  }

  50% {
    background-color: var(--el-color-primary-light-8);
  }
}

</style>
