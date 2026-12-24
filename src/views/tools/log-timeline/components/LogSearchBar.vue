<template>
  <div v-if="open" class="log-search" role="search" @keydown.esc.stop.prevent="close">
    <div class="flex items-center gap-1 flex-wrap">
      <input ref="input" v-model="options.query" type="search" placeholder="搜索日志" aria-label="搜索日志"
        class="min-w-24 flex-1 px-2 py-1 border border-border rounded bg-surface outline-primary"
        @keydown.enter.prevent="!$event.isComposing && move($event.shiftKey ? -1 : 1)" />
      <span class="font-mono tabular-nums whitespace-nowrap px-1" aria-live="polite" data-testid="search-count">
        {{ busy ? '搜索中…' : (result.count ? current + 1 : 0) + ' / ' + result.count }}
      </span>
      <button aria-label="上一个结果" title="上一个 (Shift+F3)" :disabled="!result.count" @click="move(-1)">↑</button>
      <button aria-label="下一个结果" title="下一个 (F3)" :disabled="!result.count" @click="move(1)">↓</button>
      <button aria-label="关闭搜索" title="关闭搜索 (Esc)" @click="close">×</button>
    </div>
    <div class="flex gap-1 items-center flex-wrap mt-1">
      <button title="区分大小写" :aria-pressed="options.matchCase" @click="options.matchCase = !options.matchCase">Aa</button>
      <button title="全词匹配" :aria-pressed="options.wholeWord" @click="options.wholeWord = !options.wholeWord">全词</button>
      <button title="正则表达式" :aria-pressed="options.regex" @click="options.regex = !options.regex">.*</button>
      <select v-model="limited" aria-label="搜索范围" class="bg-surface border border-border rounded p-1">
        <option :value="false">全部日志</option>
        <option :value="true">当前筛选报文</option>
      </select>
      <span class="ml-auto tabular-nums" v-if="!error && !busy">{{ result.messageCount }} 条报文</span>
      <label class="flex items-center gap-1"><input type="checkbox" v-model="linked" :disabled="!active" />仅显示命中报文</label>
    </div>
    <div v-if="error" role="alert" class="text-danger break-all mt-1">{{ error }}</div>
  </div>
</template>

<script setup lang="ts">
import type { LogSearch } from '../useLogSearch'
const props = defineProps<{ search: LogSearch }>()
const { input, options, open, close, busy, current, result, limited, linked, active, error, move } = props.search
</script>

<style scoped>
.log-search { padding: 6px 10px; font-size: 12px; border-bottom: 1px solid var(--el-border-color); }
button { min-width: 26px; padding: 3px 5px; border-radius: 4px; cursor: pointer; }
button:hover, [aria-pressed=true] { color: var(--el-color-primary); background: var(--el-color-primary-light-9); }
button:disabled { opacity: .4; cursor: default; }
</style>
