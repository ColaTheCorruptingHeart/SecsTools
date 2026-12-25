import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'

type Side = 'left' | 'right'
type Edge = Side | 'bottom'
type Panel = Side | 'log'
const key = 'secs.timeline.layout.v3'
const defaults = { left: 300, right: 360, bottom: 0, hideLeft: false, hideRight: false, hideBottom: true }
const minimum = { left: 250, right: 300, bottom: 140 }
const gutter = 10
const rail = 32
const railGap = 4
const editor = 480
const editorHeight = 260

function readLayout() {
  try {
    // 只有 v2 的时间线在左侧，换边时保留各面板原有的尺寸和折叠状态。
    const saved = localStorage.getItem(key)
    const swapped = saved === null ? localStorage.getItem('secs.timeline.layout.v2') : null
    const data = JSON.parse(saved ?? swapped ?? localStorage.getItem('secs.timeline.layout.v1') ?? '{}')
    if (Number.isFinite(data.left) && Number.isFinite(data.right)) {
      return {
        left: swapped ? data.right : data.left,
        right: swapped ? data.left : data.right,
        hideLeft: (swapped ? data.hideRight : data.hideLeft) === true,
        hideRight: (swapped ? data.hideLeft : data.hideRight) === true,
        bottom: Number.isFinite(data.bottom) && data.bottom > 0 ? data.bottom : defaults.bottom,
        hideBottom: data.hideBottom !== false
      }
    }
  } catch { /* 浏览器可能禁止存储 */ }
  return { ...defaults }
}

export function useWorkspaceLayout(root: Ref<HTMLElement | undefined>) {
  const prefs = ref(readLayout())
  const width = ref(0)
  const height = ref(0)
  const bottomMax = computed(() => Math.max(minimum.bottom, height.value - editorHeight - gutter))
  const bottom = computed(() => {
    // 初次展开沿用原有比例，窗口变矮时只限制显示高度，保留用户设定。
    const requested = prefs.value.bottom || Math.min(320, Math.round(height.value * 0.32))
    return Math.max(minimum.bottom, Math.min(requested, bottomMax.value))
  })
  const expanded = computed({
    get: () => !prefs.value.hideBottom,
    set: (value: boolean) => { prefs.value.hideBottom = !value }
  })
  const narrow = computed(() => width.value < editor + minimum.right + gutter + rail + railGap)
  const singleSide = computed(() => width.value < editor + minimum.left + minimum.right + gutter * 2)
  const active = ref<Panel>('log')
  const preferred = ref<Side>('right')
  const leftVisible = computed(() => narrow.value ? active.value === 'left' :
    !prefs.value.hideLeft && (!singleSide.value || preferred.value === 'left' || prefs.value.hideRight))
  const rightVisible = computed(() => narrow.value ? active.value === 'right' :
    !prefs.value.hideRight && (!singleSide.value || preferred.value === 'right' || prefs.value.hideLeft))
  const logVisible = computed(() => !narrow.value || active.value === 'log')
  const available = computed(() => width.value - editor -
    (leftVisible.value ? gutter : railGap) - (rightVisible.value ? gutter : railGap))
  const sizes = computed(() => {
    if (narrow.value) return { left: leftVisible.value ? width.value : rail, right: rightVisible.value ? width.value : rail, bottom: bottom.value }
    const right = rightVisible.value
      ? Math.max(minimum.right, Math.min(prefs.value.right, available.value - (leftVisible.value ? minimum.left : rail)))
      : rail
    const left = leftVisible.value
      ? Math.max(minimum.left, Math.min(prefs.value.left, available.value - right))
      : rail
    return { left, right, bottom: bottom.value }
  })
  const max = computed(() => ({
    left: available.value - sizes.value.right,
    right: available.value - sizes.value.left,
    bottom: bottomMax.value
  }))
  function show(panel: Panel) {
    if (narrow.value) active.value = panel
    else if (panel !== 'log') {
      preferred.value = panel
      prefs.value[panel === 'left' ? 'hideLeft' : 'hideRight'] = false
    }
  }
  function collapse(side: Side) {
    if (narrow.value) active.value = 'log'
    else prefs.value[side === 'left' ? 'hideLeft' : 'hideRight'] = true
  }
  function reset() {
    prefs.value = { ...defaults }
    active.value = 'log'
    preferred.value = 'right'
  }
  function resize(side: Edge, size: number) {
    prefs.value[side] = Math.round(Math.max(minimum[side], Math.min(max.value[side], size)))
  }
  function coordinate(event: PointerEvent, side: Edge) {
    return side === 'bottom' ? event.clientY : event.clientX
  }
  let drag: { origin: number, size: number, id: number, side: Edge } | undefined
  function start(event: PointerEvent, side: Edge) {
    if (event.button || !event.isPrimary) return
    const handle = event.currentTarget as HTMLElement
    handle.setPointerCapture(event.pointerId)
    drag = { origin: coordinate(event, side), size: sizes.value[side], side, id: event.pointerId }
  }
  function move(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return
    const delta = coordinate(event, drag.side) - drag.origin
    resize(drag.side, drag.size + (drag.side === 'left' ? delta : -delta))
  }
  function adjust(event: KeyboardEvent, side: Edge) {
    const delta = (side === 'left' ? 1 : -1) * (event.shiftKey ? 40 : 10)
    const target = {
      [side === 'bottom' ? 'ArrowUp' : 'ArrowLeft']: sizes.value[side] - delta,
      [side === 'bottom' ? 'ArrowDown' : 'ArrowRight']: sizes.value[side] + delta,
      Home: minimum[side], End: max.value[side] }[event.key]
    if (target === undefined) return
    event.preventDefault()
    resize(side, target)
  }
  function persist() {
    try { localStorage.setItem(key, JSON.stringify(prefs.value)) } catch { /* 只在本次会话生效 */ }
  }
  function stop() {
    if (drag) persist()
    drag = undefined
  }
  let observer: ResizeObserver
  onMounted(() => {
    observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      width.value = Math.floor(entry.contentRect.width)
      height.value = Math.floor(entry.contentRect.height)
    })
    observer.observe(root.value!)
  })
  onUnmounted(() => observer.disconnect())
  watch(singleSide, () => { preferred.value = 'right' })
  watch(narrow, () => { active.value = 'log' })
  watch(prefs, () => { if (!drag) persist() }, { deep: true })
  return { narrow, leftVisible, rightVisible, logVisible, expanded, sizes, gutter, railGap, minimum, max, show, collapse, reset,
    start, move, stop, adjust }
}
