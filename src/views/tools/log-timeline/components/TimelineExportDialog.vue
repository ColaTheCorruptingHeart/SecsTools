<template>
  <ExportFileNameDialog
    v-model="open" title="导出时间线与报文"
    :machine-options="machineOptions" :log-date="logDate" :extension="isAi ? 'zip' : format" :expanded="isAi"
    :fallback-segment="option.segment" :content-hash="isAi ? 'AI-' + settings.role + '-' + timestamp : prepared?.hash ?? ''"
    :confirm-label="option.confirm" :progress="progress" :preview-status="previewStatus" :saving="saving"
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

      <AiPackageOptions v-if="isAi" v-model="settings" v-model:context="context" v-model:scope="aiScope"
        :visible="events.length" :checked="checked.length" :marked="!!start && !!end" :plan="preview.plan" />
      <template v-else>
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
      </template>
    </div>
  </ExportFileNameDialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import type { Text } from '@codemirror/state'
import { Right } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import ExportFileNameDialog from './ExportFileNameDialog.vue'
import { countMessages, prepareTimelineExport, type TimelineFormat } from '../exporters'
import { createExportTimestamp, createRangeExportContentHash } from '../rangeExport'
import AiPackageOptions from './AiPackageOptions.vue'
import { defaults, planExport, type RuleSnapshot, type Scope } from '../ai-package/plan'
import { records } from '../ai-package/records'
import { createPackage } from '../ai-package/download'
import type { LogFileSource } from '../files'
import type { LogMessageBlock, TimelineItem } from '../types'

const formats = {
  log: { label: '合并日志', help: '按日志顺序合并完整报文，同一条报文只保留一次。', segment: 'timeline-hits', confirm: '导出日志' },
  zip: { label: '报文集', help: '每条报文单独保存为 TXT，按 SxFy、描述和 CEID 命名后打包。', segment: 'timeline-command-set', confirm: '导出压缩包' },
  csv: { label: '时间线', help: '每个事件一行，包含时间、规则来源、关键值、文件名和行号。', segment: 'timeline-events', confirm: '导出表格' },
  ai: { label: '分析包', help: '生成供 AI 分析的 ZIP，包含紧凑日志、事件字典和回查索引。', segment: 'analysis', confirm: '导出分析包' }
}
const props = defineProps<{
  doc: Text
  blocks: LogMessageBlock[]
  files: LogFileSource[]
  sourceNames: Map<string, string>
  allEvents: TimelineItem[]
  rules?: RuleSnapshot
  start: LogMessageBlock | null
  end: LogMessageBlock | null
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
const format = ref<TimelineFormat | 'ai'>('log')
const isAi = computed(() => format.value === 'ai')
const aiScope = ref<Scope>('visible')
const settings = ref(defaults())
const context = ref(20)
const timestamp = ref('')
const progress = ref('')
let active: AbortController | undefined

const selection = computed(() => ({
  scope: aiScope.value, context: context.value, events: props.events,
  checked: props.checked, start: props.start, end: props.end
}))
const preview = computed(() => {
  if (!isAi.value || !open.value) return {}
  try {
    return { plan: planExport(props, selection.value) }
  } catch (err) {
    return { error: err instanceof Error ? err.message : '无法计算导出范围' }
  }
})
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
const previewStatus = computed(() => {
  if (!isAi.value) return error.value || (prepared.value ? '' : '正在生成文件名…')
  if (!props.rules) return '请等待日志解析完成'
  if (!preview.value.plan) return preview.value.error || '请选择导出范围'
  if (settings.value.mode === 'minimal' && !preview.value.plan.summary.exported.events) {
    return '范围内没有事件，请选择标准或深度模式'
  }
  return ''
})

function cancelPackage() {
  if (!active) return
  active.abort()
  active = undefined
  saving.value = false
  progress.value = ''
}

watch(open, visible => {
  if (!visible) return cancelPackage()
  settings.value = defaults()
  timestamp.value = createExportTimestamp()
  context.value = 20
  scope.value = props.checked.length ? 'checked' : 'visible'
  aiScope.value = props.events.length ? scope.value : 'all'
  if (!props.events.length) format.value = 'ai'
})
watch([selection, format, () => props.blocks], () => {
  cancelPackage()
  if (settings.value.role === 'golden') settings.value.role = 'unknown'
})
onBeforeUnmount(cancelPackage)

async function downloadPackage(fileName: string, machineId: string, batchId: string) {
  const plan = preview.value.plan
  if (!plan || !props.rules || previewStatus.value || saving.value) return
  const controller = new AbortController()
  active = controller
  saving.value = true
  progress.value = '正在准备分析包…'
  try {
    const request = { plan, rules: props.rules, settings: { ...settings.value, machineId, batchId } }
    const items = records(props.doc, props, selection.value, plan,
      settings.value.raw || settings.value.mode === 'deep')
    const blob = await createPackage(request, items, controller.signal, text => { progress.value = text })
    if (active !== controller || !open.value) return
    emit('download', blob, fileName, machineId)
    open.value = false
    ElMessage.success('已导出 AI 分析包')
  } catch (cause) {
    if (active === controller) ElMessage.error('导出失败，' + String(cause))
  } finally {
    if (active === controller) cancelPackage()
  }
}

// 只在弹窗内准备内容。切换选项或关闭时，过期的任务不能更新预览或触发下载。
watch(() => open.value && format.value !== 'ai' ? {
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

async function download({ fileName, machineId, batchId }: { fileName: string, machineId: string, batchId: string }) {
  if (isAi.value) return downloadPackage(fileName, machineId, batchId)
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
