<template>
  <el-scrollbar view-class="flex flex-col h-full min-h-0">
    <div v-if="preview" class="flex flex-wrap gap-2 items-center p-2">
      <label><input type="checkbox" v-model="sampleMode" /> 使用自填样本</label>
      <span>只验证当前启用的规则</span>
    </div>
    <el-scrollbar v-if="sampleMode && preview" max-height="90px" class="mx-2 !h-auto shrink-0">
      <el-input v-model="sample" type="textarea" :autosize="{ minRows: 2 }" resize="none" aria-label="验证样本"
        placeholder="粘贴含 SxFy 的单条报文" class="font-mono" />
    </el-scrollbar>
    <p v-if="error || !data" class="p-2">{{ error || '正在解析…' }}</p>
    <template v-else>
      <p v-if="!data.usable" class="p-2 text-danger">解析失败 · {{ data.diagnostics[0]?.message || '无可用节点' }}</p>
      <div v-if="preview">
        <p v-if="!data.preview.length" class="p-2 text-fg-muted">未命中已启用的报文类型</p>
        <button v-for="(row, i) in data.preview" :key="i" :disabled="sampleMode" @click="jump(row.line)">
          L{{ absolute(row.line) }} · {{ row.name }} · {{ row.reason }}
        </button>
      </div>
      <div v-else class="flex-1 min-h-0">
        <VirtualRows :count="data.rows.length" :height="28" :row-at="i => data!.rows[i]!" v-slot="{ row }">
          <button class="font-mono truncate"
            :style="{ paddingLeft: 8 + Math.min(row.depth, 12) * 12 + 'px' }"
            :title="row.path + ' ' + row.text" @click="jump(row.line)">
            <span class="text-primary">{{ row.path }}</span> {{ row.text }} · L{{ absolute(row.line) }}
          </button>
        </VirtualRows>
      </div>
    </template>
  </el-scrollbar>
</template>

<script setup lang="ts">
import { ref, shallowRef, watch, computed } from 'vue'
import type { LogMessageBlock, LogTimelineWorkerRequest } from '../types'
import type { Inspection } from '../inspect'
import type { Text } from '@codemirror/state'
import VirtualRows from './VirtualRows.vue'

const props = defineProps<{ preview: boolean, block: LogMessageBlock | null, doc?: Text,
  request: (text: string) => LogTimelineWorkerRequest, events: unknown[] }>()
const emit = defineEmits<{ jump: [line: number] }>()
const sample = ref('')
const sampleMode = ref(false)
const data = shallowRef<Inspection>()
const error = ref('')
const usingSample = computed(() => props.preview && sampleMode.value)
function absolute(line: number) { return usingSample.value ? line : (props.block?.startLine ?? 1) + line - 1 }
function jump(line: number) { emit('jump', absolute(line)) }
// 自填样本在没有打开日志时也需要随字典更新。
const sampleRules = computed(() => usingSample.value ? props.request('') : undefined)
watch([() => props.doc, () => props.block, () => props.events, sampleRules, sample], (_, __, cleanup) => {
  data.value = undefined
  error.value = ''
  const { doc, block } = props
  if (!usingSample.value && (!doc || !block)) {
    error.value = '请在原文或时间线选择报文'
    return
  }
  if (usingSample.value && !sample.value.trim()) {
    error.value = '请输入样本'
    return
  }
  let worker: Worker | undefined
  const timer = window.setTimeout(() => {
    const text = usingSample.value ? sample.value : doc!.sliceString(doc!.line(block!.startLine).from, doc!.line(block!.endLine).to)
    worker = new Worker(new URL('../inspect.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data: response }) => {
      if (response.error) error.value = response.error
      else data.value = response
      worker?.terminate()
    }
    worker.onerror = () => {
      error.value = '解析失败'
      worker?.terminate()
    }
    worker.postMessage(sampleRules.value ? { ...sampleRules.value, logContent: text } : props.request(text))
  }, 150)
  cleanup(() => { window.clearTimeout(timer); worker?.terminate() })
}, { immediate: true })
</script>

<style scoped>
button { display: block; width: 100%; padding: 4px 8px; text-align: left; cursor: pointer; }
button:hover { background: var(--el-color-primary-light-9); }
</style>
