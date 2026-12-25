<template>
  <div ref="root" class="flex flex-col flex-1 min-h-0 min-w-0 gap-1">
    <nav aria-label="工作区布局" class="workspace-bar flex flex-wrap items-center gap-1">
      <button type="button" :aria-pressed="leftVisible && filesOpen" @click="chooseLeft(true)"><el-icon><FolderOpened /></el-icon>文件</button>
      <button type="button" :aria-pressed="leftVisible && !filesOpen" @click="chooseLeft(false)"><el-icon><Operation /></el-icon>规则</button>
      <button v-if="narrow" type="button" :aria-pressed="logVisible" @click="show('log')"><el-icon><Document /></el-icon>日志</button>
      <button type="button" :aria-pressed="rightVisible" @click="toggle('right')"><el-icon><Timer /></el-icon>时间线</button>
      <button class="ml-auto" type="button" title="恢复默认布局" aria-label="恢复默认布局" @click="filesOpen = false; reset()"><el-icon><RefreshLeft /></el-icon></button>
    </nav>
    <div class="flex flex-1 min-h-0">
      <aside v-show="leftVisible" class="pane" aria-label="规则面板" :style="{ width: sizes.left + 'px' }">
        <div v-show="filesOpen" class="h-full"><slot name="files" /></div>
        <div v-show="!filesOpen" class="h-full"><slot name="left" /></div>
      </aside>
      <div class="relative flex flex-col min-w-0 min-h-0 flex-1" v-show="logVisible || rightVisible">
        <div class="flex min-h-0 flex-1">
          <div v-show="logVisible" class="pane flex-1 min-w-0" data-testid="log-pane"><slot /></div>
          <template v-for="side in sides" :key="side">
            <div v-if="!narrow && (side === 'left' ? leftVisible : rightVisible)"
              class="splitter" :class="{ 'order-first': side === 'left' }"
              :style="{ width: gutter + 'px' }"
              tabindex="0" role="separator" aria-orientation="vertical"
              :aria-label="side === 'left' ? '规则栏宽度' : '时间线宽度'"
              :aria-valuemin="minimum[side]" :aria-valuemax="max[side]" :aria-valuenow="sizes[side]"
              @pointerdown="start($event, side)" @pointermove="move" @lostpointercapture="stop"
              @keydown="adjust($event, side)" />
          </template>
          <aside v-show="rightVisible" class="pane" aria-label="时间线面板" :style="{ width: sizes.right + 'px' }"><slot name="right" /></aside>
        </div>
        <slot name="bottom" />
      </div>
    </div>
    <footer class="flex items-center flex-wrap gap-x-3 px-2 text-xs text-fg-muted tabular-nums" data-testid="status-bar">
      <slot name="status" />
    </footer>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { FolderOpened, Operation, Document, Timer, RefreshLeft } from '@element-plus/icons-vue'
import { useWorkspaceLayout } from '../useWorkspaceLayout'

const root = ref<HTMLElement>()
const sides = ['left', 'right'] as const
const { narrow, leftVisible, rightVisible, logVisible, sizes, minimum, max, gutter, show, toggle, reset,
  start, move, stop, adjust } = useWorkspaceLayout(root)
const filesOpen = ref(false)
function chooseLeft(files: boolean) {
  if (filesOpen.value === files) toggle('left')
  else show('left')
  filesOpen.value = files
}
const emit = defineEmits<{ reveal: [] }>()
watch(logVisible, visible => { if (visible) emit('reveal') }, { flush: 'post' })
defineExpose({ show })
</script>

<style scoped>
.workspace-bar button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border-radius: 5px;
  padding: 4px 6px;
  font-size: 12px;
  color: var(--el-text-color-regular);
  cursor: pointer;
}
.workspace-bar button:hover, .workspace-bar button[aria-pressed=true] {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}
.pane { overflow: auto; min-height: 0; }
.splitter { cursor: col-resize; touch-action: none; display: grid; place-items: center; flex-shrink: 0; user-select: none; }
.splitter::before { content: ''; width: 3px; height: 36px; border-radius: 3px; background: var(--el-border-color); }
.splitter:is(:hover,:active,:focus-visible)::before { background: var(--el-color-primary); height: 100%; }
</style>
