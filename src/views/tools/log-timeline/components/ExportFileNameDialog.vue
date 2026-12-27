<template>
  <el-dialog
    v-model="visibleModel"
    :title="title"
    :width="expanded ? 'min(620px, calc(100vw - 32px))' : 'min(520px, calc(100vw - 32px))'"
    :align-center="!!$slots.default"
    destroy-on-close
  >
    <el-form label-position="top" class="export-file-name-form" :class="{ expanded }" :disabled="saving" @submit.prevent="confirmExport">
      <slot />
      <div :class="{ 'grid gap-x-3 sm:grid-cols-2': $slots.default }">
        <el-form-item :label="machineLabel">
          <el-select
            v-model="machineId"
            class="w-full"
            clearable
            filterable
            allow-create
            default-first-option
            :placeholder="machinePlaceholder"
          >
            <el-option v-for="option in machineOptions" :key="option" :label="option" :value="option">
              <div class="flex min-w-0 items-center justify-between gap-2">
                <span class="truncate">{{ option }}</span>
                <button
                  type="button"
                  class="flex h-6 w-6 shrink-0 items-center justify-center text-fg-placeholder transition-colors hover:text-danger"
                  :title="`删除${machineLabel} ${option}`"
                  :aria-label="`删除${machineLabel} ${option}`"
                  @mousedown.prevent.stop
                  @click.prevent.stop="removeMachineOption(option)"
                >
                  <el-icon><Delete /></el-icon>
                </button>
              </div>
            </el-option>
          </el-select>
        </el-form-item>

        <el-form-item v-if="!machineOnly" label="批次号">
          <el-input v-model="batchId" clearable :placeholder="`可选，留空时使用 ${fallbackSegment}`" />
        </el-form-item>
      </div>

      <div v-if="!$slots.default" class="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
        <el-form-item :label="dateLabel">
          <el-input :model-value="logDate || 'unknown-date'" readonly />
        </el-form-item>

        <el-form-item label="内容哈希">
          <el-input :model-value="contentHash" readonly />
        </el-form-item>
      </div>

      <el-form-item label="导出文件名" class="mb-0!">
        <div
          class="w-full overflow-hidden rounded border border-border bg-fill-light px-3 py-2 font-mono text-xs leading-5 text-fg-regular"
          :title="fileNamePreview"
        >
          <span class="block break-all" aria-live="polite">{{ previewStatus || fileNamePreview }}</span>
        </div>
      </el-form-item>
    </el-form>

    <template #footer>
      <span v-if="progress" class="export-progress" role="status">{{ progress }}</span>
      <el-button @click="visibleModel = false">取消</el-button>
      <el-button type="primary" :loading="saving" :disabled="!!previewStatus" @click="confirmExport">{{ confirmLabel }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Delete } from '@element-plus/icons-vue'
import { buildStructuredExportFileName } from '../rangeExport'

const props = withDefaults(defineProps<{
  modelValue: boolean
  title: string
  machineOptions: string[]
  fallbackSegment: string
  logDate: string
  contentHash: string
  extension: string
  confirmLabel?: string
  previewStatus?: string
  progress?: string
  saving?: boolean
  expanded?: boolean
  machineOnly?: boolean
  machineLabel?: string
  machinePlaceholder?: string
  dateLabel?: string
}>(), {
  confirmLabel: '导出',
  machineOnly: false,
  machineLabel: '机台号',
  machinePlaceholder: '可选，可输入新机台号',
  dateLabel: '日志日期'
})

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  confirm: [value: { machineId: string, batchId: string, fileName: string }]
  deleteMachineOption: [machineId: string]
}>()

const machineId = ref('')
const batchId = ref('')

const visibleModel = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value)
})

const fileNamePreview = computed(() => buildStructuredExportFileName({
  machineId: machineId.value,
  batchId: props.machineOnly ? '' : batchId.value,
  fallbackSegment: props.fallbackSegment,
  logDate: props.logDate,
  contentHash: props.contentHash,
  extension: props.extension
}))

watch(
  () => props.modelValue,
  (visible) => {
    if (visible) {
      machineId.value = ''
      batchId.value = ''
    }
  }
)

const removeMachineOption = (option: string) => {
  if (machineId.value === option) {
    machineId.value = ''
  }

  emit('deleteMachineOption', option)
}

const confirmExport = () => {
  if (props.previewStatus || props.saving) return
  emit('confirm', {
    fileName: fileNamePreview.value,
    machineId: machineId.value.trim(),
    batchId: props.machineOnly ? '' : batchId.value.trim()
  })
}
</script>

<style scoped>
.export-progress {
  float: left;
  max-width: calc(100% - 202px);
  color: var(--el-color-primary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  line-height: 32px;
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
}
.expanded { max-height: calc(100dvh - 160px); overflow-y: auto; padding: 0 6px 0 2px; }
.export-file-name-form :deep(.el-form-item__label) {
  color: var(--el-text-color-regular);
  font-size: 13px;
  line-height: 20px;
  margin-bottom: 5px;
}
</style>
