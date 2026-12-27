<template>
  <el-scrollbar view-class="h-full">
    <div class="flex flex-col h-full min-h-[420px]">
      <RuleSections :counts="{ sources: sources.filter(row => row.enabled).length, dictionary: visibleRules.length, sxfy: sxfyList.length }">
        <template #sourcesAction>
          <el-button size="small" type="primary" plain @click="emit('openCustomCeid')">管理来源</el-button>
        </template>
        <template #sources>
          <el-scrollbar view-class="px-3">
            <div v-for="row in sources" :key="row.id" class="flex gap-2 items-center text-xs">
              <el-checkbox v-model="row.enabled" size="small" :aria-label="'启用 ' + row.name" @change="emit('rulesChanged')" />
              <span class="font-mono font-semibold">S{{ row.s }}F{{ row.f }}</span>
              <span class="truncate text-fg-muted" :title="row.name">{{ row.name === 'S' + row.s + 'F' + row.f ? '' : row.name }}</span>
              <span class="ml-auto font-mono text-fg-muted truncate" :title="row.keyPos">{{ row.keyPos }}</span>
            </div>
            <p v-if="!sources.length" class="text-xs text-fg-muted py-2">通过“管理来源”添加报文和路径</p>
          </el-scrollbar>
        </template>
        <template #dictionaryAction>
          <el-button size="small" type="primary" plain @click="emit('openCeidImport')">导入</el-button>
        </template>
        <template #dictionary>
          <div class="px-2 pt-2">
            <el-select v-model="dictionary" size="small" aria-label="当前 CEID 字典" :empty-values="[null, undefined]">
              <el-option label="ALL · 全部字典" :value="ALL_DICTIONARIES" />
              <el-option label="Public · 公共字典" value="" />
              <el-option v-for="source in sources" :key="source.id" :value="source.id" :label="sourceLabel(source)" />
            </el-select>
          </div>
          <el-scrollbar :key="dictionary" class="min-h-0 flex-1" view-class="p-2 flex flex-col gap-1.5">
            <div v-for="rule in visibleRules" :key="JSON.stringify([rule.dictionaryId, rule.ceid])"
              class="rule" :class="{ 'opacity-50': rule.enabled === false }" :data-dictionary="rule.dictionaryId ?? ''">
              <el-checkbox v-model="rule.enabled" size="small" :aria-label="'启用 ' + entryLabel(rule)" @change="emit('rulesChanged')" />
              <el-color-picker v-model="rule.color" :clearable="false" size="small" :show-alpha="false" :disabled="rule.enabled === false"
                :predefine="predefineColors" @change="emit('highlightChanged')" />
              <div class="flex-1 min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="text-xs font-mono font-bold truncate max-w-20" :title="rule.ceid">{{ rule.ceid }}</span>
                  <span class="dictionary-badge truncate" :class="{ dedicated: rule.dictionaryId }"
                    :title="sourceTitle(rule)">{{ sourceBadge(rule) }}</span>
                </div>
                <div class="text-xs text-fg-muted truncate" :title="rule.desc">{{ rule.desc }}</div>
              </div>
              <el-button type="primary" link :aria-label="'编辑 ' + entryLabel(rule)" @click="editEntry(rule)"><el-icon><Edit /></el-icon></el-button>
              <el-button type="danger" link :aria-label="'删除 ' + entryLabel(rule)" @click="emit('removeRule', rule)"><el-icon><Delete /></el-icon></el-button>
            </div>
            <p v-if="!visibleRules.length" class="text-center text-xs text-fg-muted py-1">
              {{ !showAll && dictionary ? '暂无专属条目，沿用 Public' : '点击“导入”添加公共事件' }}
            </p>
          </el-scrollbar>
        </template>
        <template #sxfyAction>
          <el-button size="small" type="primary" plain @click="emit('openSxFyAdd')">添加</el-button>
        </template>
        <template #sxfy>
          <el-scrollbar view-class="p-2 flex flex-col gap-1.5">
            <div v-for="(rule, index) in sxfyList" :key="rule.id" class="rule" :class="{ 'opacity-50': rule.enabled === false }">
              <el-checkbox v-model="rule.enabled" size="small" @change="emit('rulesChanged')" />
              <el-color-picker v-model="rule.color" :clearable="false" size="small" @change="emit('highlightChanged')" :disabled="rule.enabled === false" :predefine="predefineColors" />
              <div class="flex-1 min-w-0">
                <div class="text-[11px] font-mono font-bold">S{{ rule.s }}F{{ rule.f }}</div>
                <div class="text-[10px] text-fg-muted truncate" :title="rule.keyPos || '任意位置'">{{ rule.keyPos }} {{ rule.desc }}</div>
              </div>
              <el-button type="primary" link @click="emit('openSxFyEdit', rule)"><el-icon><Edit /></el-icon></el-button>
              <el-button type="danger" link @click="emit('removeSxFyRule', index)"><el-icon><Delete /></el-icon></el-button>
            </div>
            <p v-if="!sxfyList.length" class="text-center text-xs text-fg-muted py-1">暂无 SxFy 规则</p>
          </el-scrollbar>
        </template>
      </RuleSections>
      <div class="p-2 border-t border-border flex-none flex flex-col gap-2 bg-fill-light">
        <div class="flex gap-2">
          <el-button class="flex-1 !ml-0" size="small" @click="emit('triggerJsonImport')">导入规则</el-button>
          <el-button class="flex-1 !ml-0" size="small" :loading="exportLoading" :disabled="exportLoading" @click="emit('exportJsonConfig')">导出规则</el-button>
        </div>
        <el-button size="small" type="primary" @click="emit('rulesChanged')" :disabled="!hasLogContent">重新分析全记录</el-button>
      </div>
    </div>
  </el-scrollbar>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { ElMessageBox } from 'element-plus'
import { Delete, Edit } from '@element-plus/icons-vue'
import type { CeidExtractor, RuleItem, SxFyRuleItem } from '../types'
import { ALL_DICTIONARIES, type DictionaryView } from '../rules'
import RuleSections from './RuleSections.vue'

const props = defineProps<{
  sources: CeidExtractor[]
  rulesList: RuleItem[]
  sxfyList: SxFyRuleItem[]
  predefineColors: string[]
  hasLogContent: boolean
  exportLoading: boolean
}>()
const dictionary = defineModel<DictionaryView>('dictionary', { required: true })
const showAll = computed(() => dictionary.value === ALL_DICTIONARIES)
const visibleRules = computed(() => showAll.value ? props.rulesList
  : props.rulesList.filter(rule => (rule.dictionaryId ?? '') === dictionary.value))
const sourceById = computed(() => new Map(props.sources.map(source => [source.id, source])))
function sourceBadge(rule: RuleItem) {
  if (!rule.dictionaryId) return 'Public'
  const source = sourceById.value.get(rule.dictionaryId)
  if (!source) return rule.dictionaryId
  const sf = 'S' + source.s + 'F' + source.f
  return source.name === sf ? sf : source.name + ' · ' + sf
}
function sourceTitle(rule: RuleItem) {
  const source = rule.dictionaryId && sourceById.value.get(rule.dictionaryId)
  return source ? sourceLabel(source) : 'Public · 公共字典'
}
function entryLabel(rule: RuleItem) {
  return 'CEID ' + rule.ceid + (showAll.value ? ' · ' + sourceTitle(rule) : '')
}
function sourceLabel(source: CeidExtractor) {
  const sf = 'S' + source.s + 'F' + source.f
  return (source.name === sf ? sf : source.name + ' · ' + sf) + ' ' + source.keyPos
}

const emit = defineEmits<{
  openCeidImport: []
  openCustomCeid: []
  openSxFyAdd: []
  openSxFyEdit: [rule: SxFyRuleItem]
  removeRule: [rule: RuleItem]
  removeSxFyRule: [index: number]
  triggerJsonImport: []
  exportJsonConfig: []
  rulesChanged: []
  highlightChanged: []
}>()
async function editEntry(rule: RuleItem) {
  const result = await ElMessageBox.prompt('事件描述', '编辑 ' + entryLabel(rule), {
    inputValue: rule.desc, inputPattern: /\S/, inputErrorMessage: '请输入事件描述',
    confirmButtonText: '保存', cancelButtonText: '取消'
  }).catch(() => null)
  if (!result || result.value.trim() === rule.desc) return
  rule.desc = result.value.trim()
  emit('rulesChanged')
}
</script>

<style scoped>
.rule {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 6px;
  border-radius: 5px;
  border: 1px solid var(--el-border-color);
  background: var(--el-fill-color-light);
}
.rule :is(.el-checkbox, .el-button) { margin: 0; }
.dictionary-badge {
  padding: 0 5px;
  border-radius: 4px;
  background: var(--el-fill-color-darker);
  color: var(--el-text-color-regular);
  font-size: 10px;
  line-height: 16px;
}
.dictionary-badge.dedicated {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary-dark-2);
}
</style>
