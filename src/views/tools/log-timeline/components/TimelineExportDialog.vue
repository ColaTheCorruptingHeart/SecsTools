<template>
  <ExportFileNameDialog
    v-model="open" title="导出时间线与报文"
    :machine-options="machineOptions" :log-date="logDate" :extension="format"
    :fallback-segment="option.segment" :content-hash="prepared?.hash ?? ''"
    :confirm-label="option.confirm" :preview-status="previewStatus" :saving="saving"
    @delete-machine-option="emit('deleteMachineOption', $event)" @confirm="download"
  >
    <div class="options">
      <div class="label">导出格式</div>
      <el-radio-group v-model="format" aria-label="导出格式" class="formats">
        <el-radio-button v-for="(item, key) in formats" :key="key" :value="key">
          <strong>{{ key.toUpperCase() }}</strong>{{ item.label }}
        </el-radio-button>
      </el-radio-group>
      <p class="hint">{{ option.help }}</p>

      <div class="label">导出范围</div>
      <el-radio-group v-model="scope" aria-label="导出范围">
        <el-radio value="visible">当前筛选结果</el-radio>
        <el-radio value="checked" :disabled="!checked.length">仅已勾选（{{ checked.length }}）</el-radio>
      </el-radio-group>
      <p v-if="selectedCount > checked.length" class="hint">
        有 {{ selectedCount - checked.length }} 个勾选事件被筛选隐藏，本次不导出。
      </p>
      <div v-if="format !== 'csv'">
        <el-checkbox v-model="keepTime">保留时间行</el-checkbox>
      </div>
      <div class="summary" aria-live="polite" data-testid="export-summary">
        <span>{{ items.length.toLocaleString() }} 个事件</span>
        <el-icon><Right /></el-icon>
        <strong v-if="format === 'csv'">{{ items.length.toLocaleString() }} 行数据</strong>
        <strong v-else>{{ messageCount.toLocaleString() }} 条报文</strong>
        <span class="ml-auto">{{ outputLabel }}</span>
      </div>
    </div>
  </ExportFileNameDialog>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import type { Text } from '@codemirror/state'
import { Right } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import ExportFileNameDialog from './ExportFileNameDialog.vue'
import { countMessages, prepareTimelineExport, type TimelineFormat } from '../exporters'
import { createRangeExportContentHash } from '../rangeExport'
import type { LogFileSource } from '../files'
import type { LogMessageBlock, TimelineItem } from '../types'

const formats = {
  log: { label: '合并日志', help: '按日志顺序合并完整报文，同一条报文只保留一次。', segment: 'timeline-hits', confirm: '导出日志' },
  zip: { label: '报文集', help: '每条报文单独保存为 TXT，按 SxFy、描述和 CEID 命名后打包。', segment: 'timeline-command-set', confirm: '导出压缩包' },
  csv: { label: '时间线', help: '每个事件一行，包含时间、规则来源、关键值、文件名和行号。', segment: 'timeline-events', confirm: '导出表格' }
}
const props = defineProps<{
  doc: Text
  blocks: LogMessageBlock[]
  files: LogFileSource[]
  sourceNames: Map<string, string>
  events: TimelineItem[]
  checked: TimelineItem[]
  selectedCount: number
  machineOptions: string[]
  logDate: string
}>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{
  download: [blob: Blob, fileName: string, machineId: string]
  deleteMachineOption: [machineId: string]
}>()
const format = ref<TimelineFormat>('log')
const option = computed(() => formats[format.value])
const scope = ref<'visible' | 'checked'>('visible')
const keepTime = ref(true)
const items = computed(() => scope.value === 'checked' ? props.checked : props.events)
const messageCount = computed(() => countMessages(items.value))
const outputLabel = computed(() => format.value === 'zip' ? messageCount.value.toLocaleString() + ' 个 TXT' :
  format.value === 'csv' ? '1 个 CSV' : '1 个 LOG')
const prepared = shallowRef<{ hash: string, text: string, commands: { name: string, text: string }[] }>()
const error = ref('')
const saving = ref(false)
const previewStatus = computed(() => error.value || (prepared.value ? '' : '正在生成文件名…'))

watch(open, visible => {
  if (visible) scope.value = props.checked.length ? 'checked' : 'visible'
})

// 只在弹窗内准备内容。切换选项或关闭时，过期的任务不能更新预览或触发下载。
watch(() => open.value ? {
  doc: props.doc, files: props.files, blocks: props.blocks, sourceNames: props.sourceNames,
  events: items.value, format: format.value, keepTime: keepTime.value
} : null, (request, _, cleanup) => {
  prepared.value = undefined
  saving.value = false
  error.value = ''
  if (!request) return
  if (!request.events.length) {
    error.value = '当前范围没有可导出的事件'
    return
  }
  const expected = request.format === 'csv' ? request.events.length : messageCount.value
  // JSZip 写入的是普通 ZIP，目录项数受 16 位字段限制。
  if (request.format === 'zip' && expected > 65535) {
    error.value = '报文集最多包含 65,535 条报文，请缩小范围或选择合并日志'
    return
  }
  let cancelled = false
  const timer = window.setTimeout(async () => {
    try {
      const result = await prepareTimelineExport(request, () => cancelled)
      if (!result || cancelled) return
      if (result.count !== expected) throw new Error('部分报文定位失败，请重新分析日志')
      const hash = await createRangeExportContentHash(result.text)
      if (!cancelled) prepared.value = { hash, text: request.format === 'zip' ? '' : result.text, commands: result.commands }
    } catch (cause) {
      if (!cancelled) error.value = '准备导出失败，' + String(cause)
    }
  }, 80)
  cleanup(() => {
    cancelled = true
    prepared.value = undefined
    window.clearTimeout(timer)
  })
})

async function download({ fileName, machineId }: { fileName: string, machineId: string }) {
  const data = prepared.value
  if (!data || saving.value) return
  saving.value = true
  try {
    let blob: Blob
    if (format.value === 'zip') {
      const { default: JSZip } = await import('jszip')
      if (prepared.value !== data) return
      const zip = new JSZip()
      for (const command of data.commands) zip.file(command.name, command.text + '\n')
      blob = await zip.generateAsync({ type: 'blob' })
    } else {
      blob = new Blob([data.text], { type: format.value === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8' })
    }
    if (prepared.value !== data) return
    emit('download', blob, fileName, machineId)
    open.value = false
    ElMessage.success('已导出 ' + outputLabel.value)
  } catch (cause) {
    if (prepared.value === data) ElMessage.error('导出失败，' + String(cause))
  } finally {
    if (prepared.value === data) saving.value = false
  }
}
</script>

<style scoped>
.options { margin-bottom: 16px; }
.label { font-size: 13px; margin-bottom: 5px; color: var(--el-text-color-regular); }
.formats { display: flex; flex-wrap: nowrap; padding-top: 3px; }
.formats :deep(.el-radio-button) { flex: 1; min-width: 0; }
.formats :deep(.el-radio-button__inner) { width: 100%; font-size: 13px; padding: 10px 2px; }
.formats strong { display: block; font: 600 15px/1.3 monospace; margin-bottom: 4px; letter-spacing: 1px; }
.hint { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; margin: 6px 0 14px; }
.summary {
  display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 10px 12px; margin-top: 8px;
  font-size: 13px; font-variant-numeric: tabular-nums; border-radius: 5px;
  color: var(--el-color-primary); background: var(--el-color-primary-light-9);
}
.summary .ml-auto { font: 12px monospace; }
</style>
