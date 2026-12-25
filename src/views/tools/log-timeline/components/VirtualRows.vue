<template>
  <el-scrollbar ref="scrollbar" @scroll="measure">
    <div class="relative overflow-hidden" :style="{ height: track + 'px' }">
      <div v-for="i in indices" :key="i" class="absolute inset-x-0" :style="{ top: i * height - offset + 'px', height: height + 'px' }">
        <slot :index="i" :row="rowAt(i)" />
      </div>
    </div>
  </el-scrollbar>
</template>

<script setup lang="ts" generic="T">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
import type { ScrollbarInstance } from 'element-plus'
const props = defineProps<{ count: number, height: number, current?: number, rowAt: (index: number) => T }>()
const scrollbar = ref<ScrollbarInstance>()
const viewport = computed(() => scrollbar.value?.wrapRef)
const top = ref(0)
const size = ref(0)
// 每行可能命中多次。限制物理滚动高度，避免浏览器截断超长结果集。
const total = computed(() => props.height * props.count)
const track = computed(() => Math.min(total.value, 16_000_000))
const scale = computed(() => total.value <= track.value ? 1 :
  (total.value - size.value) / Math.max(1, track.value - size.value))
const offset = computed(() => Math.round(top.value * (scale.value - 1)))
const indices = computed(() => {
  const start = top.value + offset.value
  const first = Math.max(0, Math.floor(start / props.height) - 4)
  const last = Math.min(props.count, Math.ceil((start + size.value) / props.height) + 4)
  return Array.from({ length: Math.max(0, last - first) }, (_, i) => i + first)
})
function measure() {
  if (!viewport.value) return
  top.value = viewport.value.scrollTop
  size.value = viewport.value.clientHeight
}
function reveal() {
  const el = viewport.value
  if (!el || props.current == null) return
  const y = props.current * props.height
  const start = el.scrollTop * scale.value
  if (y < start || y + props.height > start + el.clientHeight) {
    el.scrollTop = Math.max(0, (y - (el.clientHeight - props.height) / 2) / scale.value)
  }
  measure()
}
const observer = new ResizeObserver(() => {
  // 缩放面板时保留可见的当前行，用户已滚到其他位置时不拉回。
  const start = top.value + offset.value
  const y = (props.current ?? -1) * props.height
  const follow = y >= start && y + props.height <= start + size.value
  measure()
  if (follow) reveal()
})
onMounted(() => {
  observer.observe(viewport.value!)
  measure()
  reveal()
})
onUnmounted(() => observer.disconnect())
watch(() => [props.current, props.count], reveal, { flush: 'post' })
</script>
