<template>
  <el-dialog v-model="visible" title="管理 CEID 来源" width="min(650px, 94vw)" destroy-on-close>
    <p class="text-xs text-fg-muted mb-3">勾选的来源共用事件字典。同一报文中的相同 CEID 只显示一次。</p>
    <div class="max-h-[52vh] overflow-auto">
      <div v-for="(row, i) in rows" :key="row.id" class="flex flex-wrap items-center gap-2 py-2 border-b border-border">
        <el-checkbox v-model="row.enabled" :aria-label="'启用 ' + row.name" />
        <el-input v-model="row.name" placeholder="来源名称" aria-label="来源名称" class="!w-28" />
        <span>S</span>
        <el-input-number v-model="row.s" :controls="false" :min="1" :max="99" :precision="0" aria-label="Stream" class="!w-12" />
        <span>F</span>
        <el-input-number v-model="row.f" :controls="false" :min="0" :max="99" :precision="0" aria-label="Function" class="!w-12" />
        <el-input v-model="row.keyPos" placeholder="[0][1]" aria-label="关键值位置" class="!w-28 font-mono" />
        <div class="flex gap-1">
          <el-button link type="primary" @click="append(row)">复制</el-button>
          <el-button link type="danger" @click="rows.splice(i, 1)">删除</el-button>
        </div>
      </div>
    </div>
    <el-button class="mt-3" type="primary" plain size="small" @click="append()">添加来源</el-button>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" @click="apply">应用来源</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import type { CeidExtractor } from '../types'
import { validateExtractor } from '../rules'

const visible = defineModel<boolean>({ required: true })
const props = defineProps<{ sources: CeidExtractor[] }>()
const emit = defineEmits<{ save: [value: CeidExtractor[]] }>()
const rows = ref<CeidExtractor[]>([])
watch(visible, open => {
  if (open) rows.value = props.sources.map(source => ({ ...source }))
})

function append(base?: CeidExtractor) {
  const id = 'source-' + Date.now()
  let suffix = 0
  while (rows.value.some(row => row.id === id + '-' + suffix)) suffix++
  rows.value.push({
    s: base?.s ?? 6, f: base?.f ?? 11, keyPos: base?.keyPos ?? '[0][1]',
    name: base ? base.name + ' 副本' : '自定义', enabled: true,
    id: id + '-' + suffix
  })
}

function apply() {
  for (const [index, row] of rows.value.entries()) {
    try {
      row.keyPos = row.keyPos.trim()
      validateExtractor(row)
    } catch (error) {
      ElMessage.warning('第 ' + (index + 1) + ' 个来源 · ' + (error as Error).message)
      return
    }
  }
  emit('save', rows.value)
  visible.value = false
}
</script>
