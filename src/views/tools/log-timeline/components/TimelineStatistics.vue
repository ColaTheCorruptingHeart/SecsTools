<template>
  <div class="flex flex-col h-full">
    <div class="flex flex-wrap gap-1 items-center px-2 py-1 text-fg-muted">
      <button v-for="label in modes" :key="label" :aria-pressed="mode === label" @click="mode = label">{{ label }}</button>
      <span>可见 {{ events.length }} 个事件</span>
      <span v-if="mode === '相邻关系'">同一文件内按时间线显示顺序统计，含同报文事件</span>
      <span v-if="mode === '事务耗时'">至少一端可见，已知耗时 {{ stats.durations.length }} 对
        <template v-if="stats.durations.length"> · 平均 {{ stats.average.toFixed(1) }} ms</template>
      </span>
    </div>
    <div class="flex-1 min-h-0">
      <p v-if="!rows.length" class="p-2 text-fg-muted">当前范围没有可统计的数据</p>
      <VirtualRows v-else :key="mode" :count="rows.length" :height="32" :row-at="i => rows[i]!" v-slot="{ row }">
        <div class="flex items-center h-full px-2 gap-2">
          <button class="flex items-center gap-2 min-w-0 flex-1 text-left" :title="row.label" @click="emit('jump', row.line)">
            <span class="truncate w-1/2">{{ row.label }}</span>
            <span class="flex-1 bg-fill-light rounded h-2">
              <span class="block rounded h-2 bg-primary" :style="{ width: magnitude(row) / maximum * 100 + '%' }" />
            </span>
            <strong class="tabular-nums">{{ magnitude(row) }} {{ 'ms' in row ? 'ms' : '次' }}</strong>
          </button>
          <button @click="emit('jump', row.line)">L{{ row.line }}</button>
          <button v-if="'nextLine' in row && row.nextLine" @click="emit('jump', row.nextLine)">→ L{{ row.nextLine }}</button>
        </div>
      </VirtualRows>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { summarizeEvents } from '../statistics'
import type { Transaction } from '../transactions'
import type { TimelineItem } from '../types'
import type { LogFileSource } from '../files'
import VirtualRows from './VirtualRows.vue'

const props = defineProps<{ events: TimelineItem[], files: LogFileSource[], transactions: Record<number, Transaction> }>()
const emit = defineEmits<{ jump: [line: number] }>()
const modes = ['事件频次', '相邻关系', '事务耗时'] as const
const mode = ref<typeof modes[number]>('事件频次')
const stats = computed(() => summarizeEvents(props.events, props.files, props.transactions))
const rows = computed(() => mode.value === '事务耗时' ? stats.value.durations :
  mode.value === '相邻关系' ? stats.value.transitions : stats.value.frequency)
function magnitude(row: typeof rows.value[number]) { return 'ms' in row ? row.ms : row.count }
const maximum = computed(() => rows.value.length ? magnitude(rows.value[0]!) || 1 : 1)
</script>

<style scoped>
button { padding: 4px 7px; cursor: pointer; border-radius: 4px; }
button:hover, [aria-pressed=true] { color: var(--el-color-primary); background: var(--el-color-primary-light-9); }
</style>
