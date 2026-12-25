import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'

type Side = 'left' | 'right'
type Panel = Side | 'log'
const key = 'secs.timeline.layout.v1'
const defaults = { left: 300, right: 360, hideLeft: false, hideRight: false }
const minimum = { left: 250, right: 300 }
const gutter = 10
const editor = 480

function readLayout() {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '{}')
    if ([data.left, data.right].every(Number.isFinite)) {
      return { left: data.left, right: data.right, hideLeft: data.hideLeft === true, hideRight: data.hideRight === true }
    }
  } catch { /* 浏览器可能禁止存储 */ }
  return { ...defaults }
}

export function useWorkspaceLayout(root: Ref<HTMLElement | undefined>) {
  const prefs = ref(readLayout())
  const width = ref(0)
  const narrow = computed(() => width.value < editor + minimum.right + gutter)
  const singleSide = computed(() => width.value < editor + minimum.left + minimum.right + gutter * 2)
  const active = ref<Panel>('log')
  const preferred = ref<Side>('right')
  const leftVisible = computed(() => narrow.value ? active.value === 'left' :
    !prefs.value.hideLeft && (!singleSide.value || preferred.value === 'left' || prefs.value.hideRight))
  const rightVisible = computed(() => narrow.value ? active.value === 'right' :
    !prefs.value.hideRight && (!singleSide.value || preferred.value === 'right' || prefs.value.hideLeft))
  const logVisible = computed(() => !narrow.value || active.value === 'log')
  const sizes = computed(() => {
    const left = leftVisible.value, right = rightVisible.value
    if (narrow.value) return { left: width.value, right: width.value }
    const available = width.value - editor - gutter * (Number(left) + Number(right))
    const r = right ? Math.max(minimum.right, Math.min(prefs.value.right, available - (left ? minimum.left : 0))) : 0
    const l = left ? Math.max(minimum.left, Math.min(prefs.value.left, available - r)) : 0
    return { left: l, right: r }
  })
  const max = computed(() => ({
    left: width.value - editor - gutter - (rightVisible.value ? sizes.value.right + gutter : 0),
    right: width.value - editor - gutter - (leftVisible.value ? sizes.value.left + gutter : 0)
  }))
  function show(panel: Panel) {
    if (narrow.value) active.value = panel
    else if (panel !== 'log') {
      preferred.value = panel
      prefs.value[panel === 'left' ? 'hideLeft' : 'hideRight'] = false
    }
  }
  function toggle(side: Side) {
    const visible = side === 'left' ? leftVisible.value : rightVisible.value
    if (!visible || narrow.value) show(side)
    else prefs.value[side === 'left' ? 'hideLeft' : 'hideRight'] = true
  }
  function reset() {
    prefs.value = { ...defaults }
    active.value = 'log'
    preferred.value = 'right'
  }
  function resize(side: Side, size: number) {
    prefs.value[side] = Math.round(Math.max(minimum[side], Math.min(max.value[side], size)))
  }
  let drag: { x: number, size: number, id: number, side: Side } | undefined
  function start(event: PointerEvent, side: Side) {
    if (event.button || !event.isPrimary) return
    const handle = event.currentTarget as HTMLElement
    handle.setPointerCapture(event.pointerId)
    drag = { x: event.clientX, size: sizes.value[side], side, id: event.pointerId }
  }
  function move(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return
    resize(drag.side, drag.size + (event.clientX - drag.x) * (drag.side === 'left' ? 1 : -1))
  }
  function adjust(event: KeyboardEvent, side: Side) {
    const delta = (side === 'left' ? 1 : -1) * (event.shiftKey ? 40 : 10)
    const target = { ArrowLeft: sizes.value[side] - delta, ArrowRight: sizes.value[side] + delta,
      Home: minimum[side], End: max.value[side] }[event.key]
    if (target === undefined) return
    event.preventDefault()
    resize(side, target)
  }
  let observer: ResizeObserver
  onMounted(() => {
    observer = new ResizeObserver(([entry]) => {
      if (entry) width.value = Math.floor(entry.contentRect.width)
    })
    observer.observe(root.value!)
  })
  onUnmounted(() => observer.disconnect())
  watch(singleSide, () => { preferred.value = 'right' })
  watch(narrow, () => { active.value = 'log' })
  watch(prefs, (_, __, cleanup) => {
    const timer = window.setTimeout(() => {
      try { localStorage.setItem(key, JSON.stringify(prefs.value)) } catch { /* 只在本次会话生效 */ }
    }, 120)
    cleanup(() => clearTimeout(timer))
  }, { deep: true })
  return { narrow, leftVisible, rightVisible, logVisible, sizes, gutter, minimum, max, show, toggle, reset,
    start, move, stop: () => { drag = undefined }, adjust }
}
