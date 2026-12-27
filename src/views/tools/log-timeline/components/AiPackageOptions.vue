<template>
  <div class="ai-options">
    <div class="label">导出范围</div>
    <el-radio-group v-model="scope" aria-label="分析范围">
      <el-radio value="all">全部日志</el-radio>
      <el-radio value="visible" :disabled="!visible">当前筛选结果</el-radio>
      <el-radio value="checked" :disabled="!checked">仅已勾选（{{ checked }}）</el-radio>
      <el-radio value="marked" :disabled="!marked">标记区间</el-radio>
    </el-radio-group>
    <div v-if="scope === 'visible' || scope === 'checked'" class="context">
      <span>每条报文前后各补</span>
      <el-input-number v-model="context" aria-label="上下文条数" :min="0" :precision="0" size="small" />
      <span>条，同文件内合并重叠范围</span>
    </div>
    <p v-if="!visible" class="hint">当前没有可见事件，全部日志会包含未命中规则的报文。</p>
    <div v-if="plan" class="coverage" data-testid="ai-summary" aria-live="polite">
      <div class="figures">
        <span>核心 <b>{{ counts?.core }}</b> 条</span>
        <span>＋ 上下文 <b>{{ counts?.context }}</b> 条</span>
        <strong>共 {{ counts?.messages }} / {{ plan.summary.source.messages }} 条报文</strong>
      </div>
      <div class="strip" aria-hidden="true">
        <i v-for="(item, i) in segments" :key="i" :class="item.kind" :style="item.style" />
      </div>
      <div class="legend">
        <span>{{ plan.core.length }} 段核心范围 · {{ plan.gaps.length }} 段未覆盖</span>
        <span>选中 {{ counts?.selected }} 个事件 · 收录 {{ counts?.events }} 个</span>
      </div>
    </div>
    <p v-if="scope === 'visible' || scope === 'checked'" class="hint">
      同报文和上下文会保留筛选外事件。隐藏的勾选不参与范围选择。
    </p>
    <div class="pair">
      <div>
        <div class="label">日志性质</div>
        <el-select v-model="settings.role" aria-label="日志性质">
          <el-option label="未指定" value="unknown" />
          <el-option label="Golden Log · 已确认正常" value="golden" />
          <el-option label="Target Log · 待分析" value="target" />
        </el-select>
      </div>
      <div>
        <div class="label">分析精度</div>
        <el-radio-group v-model="settings.mode" aria-label="分析精度">
          <el-radio-button value="minimal">极简</el-radio-button>
          <el-radio-button value="standard">标准</el-radio-button>
          <el-radio-button value="deep">深度</el-radio-button>
        </el-radio-group>
      </div>
    </div>
    <p v-if="settings.role === 'golden'" class="golden">仅将核心范围标为已确认正常。请核对范围内的所有批次。</p>
    <p class="hint">{{ hints[settings.mode] }}</p>
    <el-checkbox v-model="settings.raw">附带原文</el-checkbox>
    <el-checkbox v-model="settings.rules">附带规则</el-checkbox>
    <p class="hint">仅在本机生成。文件名、关键值和规则可能包含生产信息，取消原文也不会脱敏。</p>
    <details>
      <summary>作业信息（可选）</summary>
      <div class="fields">
        <el-input v-model="settings.equipment" placeholder="设备型号" aria-label="设备型号" />
        <el-input v-model="settings.version" placeholder="设备版本" aria-label="设备版本" />
        <el-input v-model="settings.recipe" placeholder="作业配方" aria-label="作业配方" />
      </div>
      <el-input v-model="settings.note" placeholder="补充说明" aria-label="补充说明" />
    </details>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Plan, Scope, Settings } from '../ai-package/plan'

const props = defineProps<{ plan?: Plan, visible: number, checked: number, marked: boolean }>()
const settings = defineModel<Settings>({ required: true })
const context = defineModel<number>('context', { required: true })
const scope = defineModel<Scope>('scope', { required: true })
const counts = computed(() => props.plan?.summary.exported)
const hints = {
  minimal: '时间线只列命中报文，未命中报文仍可从索引查找。',
  standard: '逐条列出方向、时间和事件，适合检查流程与通信顺序。',
  deep: '额外解析 SML 参数，耗时较长。长值仅展示前 256 个字符。'
}
const segments = computed(() => {
  const plan = props.plan
  if (!plan) return []
  // 大量离散范围时仅显示计数，避免在预览中生成海量节点。
  if (plan.core.length > 300) return []
  return (['coverage', 'core'] as const).flatMap(kind => plan[kind].map(([a, b]) => ({
    kind, style: { left: (a - 1) * 100 / plan.summary.source.messages + '%',
      width: (b - a + 1) * 100 / plan.summary.source.messages + '%' }
  })))
})
</script>

<style scoped>
.ai-options { font-size: 13px; color: var(--el-text-color-regular); }
.label { margin-bottom: 4px; }
.ai-options :deep(.el-radio) { margin-right: 15px; }
.context, .figures, .legend { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.context { margin: 4px 0; }
.hint, .golden { margin: 4px 0; font-size: 12px; line-height: 1.55; }
.hint { color: var(--el-text-color-secondary); }
.golden { color: var(--el-color-warning-dark-2); }
.coverage { margin-top: 9px; padding: 10px 12px; border-radius: 5px; background: var(--el-fill-color-light); font-variant-numeric: tabular-nums; }
.figures strong { color: var(--el-color-primary); margin-left: auto; }
.legend { justify-content: space-between; font-size: 12px; }
.strip { position: relative; background: var(--el-border-color); height: 6px; border-radius: 3px; margin: 8px 0; overflow: hidden; }
.strip:empty { display: none; }
.strip i { position: absolute; inset-block: 0; min-width: 1px; }
.strip .coverage { margin: 0; padding: 0; background: var(--el-color-primary-light-6); }
.strip .core { background: var(--el-color-primary); }
.pair, .fields { display: grid; gap: 10px; grid-template-columns: 1fr 1fr; margin: 12px 0 6px; }
.fields { grid-template-columns: repeat(3, 1fr); }
.pair .el-radio-group { width: 100%; }
.pair :deep(.el-radio-button) { flex: 1; }
.pair :deep(.el-radio-button__inner) { width: 100%; padding-inline: 6px; }
summary { cursor: pointer; color: var(--el-color-primary); margin: 9px 0; }
@media (max-width: 560px) { .pair, .fields { grid-template-columns: 1fr; } }
</style>
