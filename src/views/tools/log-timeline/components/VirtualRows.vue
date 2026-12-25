<template>
  <div ref="viewport" class="h-full overflow-auto" @scroll="measure">
    <div class="relative" :style="{ height: count * height + 'px' }">
      <div v-for="i in indices" :key="i" class="absolute inset-x-0" :style="{ top: i * height + 'px', height: height + 'px' }">
        <slot :index="i" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
const props = defineProps<{ count: number, height: number, current?: number }>()
const viewport = ref<HTMLDivElement>()
const top = ref(0)
const size = ref(0)
const indices = computed(() => {
  const first = Math.max(0, Math.floor(top.value / props.height) - 4)
  const last = Math.min(props.count, Math.ceil((top.value + size.value) / props.height) + 4)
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
  if (y < el.scrollTop || y + props.height > el.scrollTop + el.clientHeight) {
    el.scrollTop = Math.max(0, y - el.clientHeight / 2)
  }
  measure()
}
const observer = new ResizeObserver(measure)
onMounted(() => {
  observer.observe(viewport.value!)
  measure()
  reveal()
})
onUnmounted(() => observer.disconnect())
watch(() => [props.current, props.count], reveal, { flush: 'post' })
</script>
