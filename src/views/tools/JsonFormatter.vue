<template>
  <div class="h-full flex flex-col gap-4">
    <ToolColumns tool="json" left-label="原数据输入">
      <template #actions>
        <el-button size="small" type="primary" class="!rounded-md shadow-sm" @click="formatJson">格式化 (2空格)</el-button>
        <el-button size="small" class="!rounded-md" @click="compressJson">压缩</el-button>
        <el-button size="small" class="!rounded-md" @click="convertQuotes">单引号转双引号</el-button>
        <el-button size="small" type="danger" plain class="!rounded-md" @click="clear">清空</el-button>
      </template>
      <template #input>
        <el-input
          v-model="sourceJson"
          type="textarea"
          placeholder="在此输入或粘贴 JSON 数据..."
          class="code-input flex-1 !border-0 flex"
          resize="none"
        />
      </template>

      <div class="bg-surface rounded-xl border border-border shadow-sm overflow-hidden flex flex-col h-full">
        <div class="bg-fill-light border-b border-border px-4 py-2 flex items-center justify-between shrink-0 flex-wrap gap-2">
          <span class="text-sm font-medium text-fg-regular">处理结果</span>
          <div class="flex items-center gap-2 flex-wrap">
            <el-button
              v-if="resultJson && !hasError"
              size="small"
              plain
              @click="copyResult"
              title="一键复制格式化后的代码"
            >
              <el-icon class="mr-1"><DocumentCopy /></el-icon> 复制
            </el-button>
            <div class="flex items-center gap-2" v-if="isValidObj && !isCompressed">
              <span class="text-xs text-fg-muted">展开层级:</span>
              <el-select v-model="deep" size="small" style="width: 80px" @change="handleDeepChange">
                <el-option label="1层" :value="1" />
                <el-option label="2层" :value="2" />
                <el-option label="3层" :value="3" />
                <el-option label="4层" :value="4" />
                <el-option label="全部" :value="999" />
              </el-select>
            </div>
          </div>
        </div>
        <div class="flex-1 bg-fill-light overflow-auto p-4 custom-scrollbar">
          <template v-if="hasError">
            <div class="text-danger font-mono whitespace-pre-wrap text-sm">{{ errorMsg }}</div>
          </template>
          <template v-else-if="resultObj !== null && !isCompressed">
            <vue-json-pretty
              :data="resultObj"
              :deep="deep"
              show-length
              show-icon
              show-line
              class="text-sm font-mono"
            />
          </template>
          <template v-else-if="resultJson">
            <div class="font-mono text-sm whitespace-pre-wrap break-all">{{ resultJson }}</div>
          </template>
          <template v-else>
            <div class="text-fg-placeholder text-sm">结果将在此显示...</div>
          </template>
        </div>
      </div>
    </ToolColumns>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import ToolColumns from '../../components/ToolColumns.vue'
import { DocumentCopy } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import VueJsonPretty from 'vue-json-pretty'
import 'vue-json-pretty/lib/styles.css'
import { convertJsonQuotes } from './jsonQuotes'

const sourceJson = ref('')
const resultJson = ref('')
const resultObj = ref<string | number | boolean | unknown[] | Record<string, unknown> | null>(null)
const errorMsg = ref('')
const isCompressed = ref(false)
const deep = ref(999)

const hasError = computed(() => !!errorMsg.value)
const isValidObj = computed(() => resultObj.value !== null)

const validateJson = () => {
  errorMsg.value = ''
  if (!sourceJson.value.trim()) {
    ElMessage.warning('请输入 JSON 数据')
    return null
  }
  try {
    const obj = JSON.parse(sourceJson.value)
    resultObj.value = obj
    return obj
  } catch (error: unknown) {
    if (error instanceof Error) {
      errorMsg.value = `JSON 解析错误:\n${error.message}`
    } else {
      errorMsg.value = 'JSON 解析错误: 未知错误'
    }
    resultObj.value = null
    ElMessage.error('非法的 JSON 格式')
    return null
  }
}

const formatJson = () => {
  isCompressed.value = false
  const obj = validateJson()
  if (obj) {
    resultJson.value = JSON.stringify(obj, null, 2)
    ElMessage.success('格式化完成')
  }
}

const convertQuotes = () => {
  if (!sourceJson.value.trim()) {
    ElMessage.warning('请输入 JSON 数据')
    return
  }
  const converted = convertJsonQuotes(sourceJson.value)
  if (converted === null) {
    ElMessage.warning('引号未闭合，已保留原文')
    return
  }
  if (converted === sourceJson.value) {
    ElMessage.info('没有需要转换的单引号')
    return
  }
  sourceJson.value = converted
  resetResult()
  ElMessage.success('已将单引号转换为双引号')
}

const compressJson = () => {
  isCompressed.value = true
  const obj = validateJson()
  if (obj) {
    resultJson.value = JSON.stringify(obj)
    ElMessage.success('压缩完成')
  }
}

const copyResult = async () => {
  if (!resultJson.value) return
  try {
    await navigator.clipboard.writeText(resultJson.value)
    ElMessage.success('已复制到剪贴板')
  } catch {
    ElMessage.error('复制失败，请尝试手动复制')
  }
}

const handleDeepChange = () => {
  // 触发重新渲染
}

const resetResult = () => {
  resultJson.value = ''
  resultObj.value = null
  errorMsg.value = ''
  isCompressed.value = false
}

const clear = () => {
  sourceJson.value = ''
  resetResult()
}
</script>

<style scoped>
.code-input :deep(.el-textarea) {
  height: 100%;
}
.code-input :deep(.el-textarea__inner) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
  height: 100% !important;
  border: none !important;
  box-shadow: none !important;
  padding: 1rem;
  font-size: 14px;
  line-height: 1.6;
  background-color: transparent !important;
}
.code-input :deep(.el-textarea__inner:focus) {
  box-shadow: none !important;
}

.custom-scrollbar::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}
.custom-scrollbar::-webkit-scrollbar-track {
  background: transparent;
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background-color: var(--el-border-color-darker);
  border-radius: 4px;
}
.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background-color: var(--el-text-color-placeholder);
}
</style>
