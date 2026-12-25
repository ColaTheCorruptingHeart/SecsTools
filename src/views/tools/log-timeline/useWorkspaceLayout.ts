import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'

type Side = 'left' | 'right'
type Edge = Side | 'bottom'
type Panel = Side | 'log'
const key = 'secs.timeline.layout.v2'
const defaults = { left: 360, right: 300, bottom: 0, hideLeft: false, hideRight: false, hideBottom: true }
const minimum = { left: 300, right: 250, bottom: 140 }
const gutter = 10
const rail = 32
const railGap = 4
const editor = 480
const editorHeight = 260

function readLayout() {
  try {
    // 旧布局的时间线在右边，保存的宽度和折叠状态跟随各自面板。
    const saved = localStorage.getItem(key)
    const data = JSON.parse(saved ?? localStorage.getItem('secs.timeline.layout.v1') ?? '{}')
    if (Number.isFinite(data.left) && Number.isFinite(data.right)) {
      if (!saved) return { ...defaults, left: data.right, right: data.left,
        hideLeft: data.hideRight === true, hideRight: data.hideLeft === true }
      return {
        left: data.left, right: data.right, hideLeft: data.hideLeft === true, hideRight: data.hideRight === true,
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
  const narrow = computed(() => width.value < editor + minimum.left + gutter + rail + railGap)
  const singleSide = computed(() => width.value < editor + minimum.left + minimum.right + gutter * 2)
  const active = ref<Panel>('log')
  const preferred = ref<Side>('left')
  const leftVisible = computed(() => narrow.value ? active.value === 'left' :
    !prefs.value.hideLeft && (!singleSide.value || preferred.value === 'left' || prefs.value.hideRight))
  const rightVisible = computed(() => narrow.value ? active.value === 'right' :
    !prefs.value.hideRight && (!singleSide.value || preferred.value === 'right' || prefs.value.hideLeft))
  const logVisible = computed(() => !narrow.value || active.value === 'log')
  const available = computed(() => width.value - editor -
    (leftVisible.value ? gutter : railGap) - (rightVisible.value ? gutter : railGap))
  const sizes = computed(() => {
    if (narrow.value) return { left: leftVisible.value ? width.value : rail, right: rightVisible.value ? width.value : rail, bottom: bottom.value }
    const left = leftVisible.value
      ? Math.max(minimum.left, Math.min(prefs.value.left, available.value - (rightVisible.value ? minimum.right : rail)))
      : rail
    const right = rightVisible.value
      ? Math.max(minimum.right, Math.min(prefs.value.right, available.value - left))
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
    preferred.value = 'left'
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
  watch(singleSide, () => { preferred.value = 'left' })
  watch(narrow, () => { active.value = 'log' })
  watch(prefs, () => { if (!drag) persist() }, { deep: true })
  return { narrow, leftVisible, rightVisible, logVisible, expanded, sizes, gutter, railGap, minimum, max, show, collapse, reset,
    start, move, stop, adjust }
}
