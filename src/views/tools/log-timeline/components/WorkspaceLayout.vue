<template>
  <div class="flex flex-col flex-1 min-h-0 min-w-0">
    <div ref="root" class="relative flex flex-1 min-h-0">
      <aside v-show="logVisible || leftVisible" class="side" aria-label="文件与规则面板"
        :data-file-drop="leftVisible && selected === 'rules' ? 'rules' : undefined"
        :style="{ width: sizes.left + 'px' }">
        <div v-if="dropTarget === 'rules'" class="drop-overlay">
          <span>松开以导入规则 <small>单个 .json 文件</small></span>
        </div>
        <div v-if="!leftVisible" class="rail">
          <button v-for="tab in tabs" :key="tab.id" type="button" :aria-label="'展开' + tab.label"
            :title="'展开' + tab.label" @click="openTab(tab.id)">
            <el-icon><component :is="tab.icon" /></el-icon><span>{{ tab.label }}</span>
          </button>
        </div>
        <div v-show="leftVisible" class="flex flex-col h-full">
          <div class="side-head">
            <div role="tablist" aria-label="文件与规则" class="flex h-full">
              <button v-for="tab in tabs" :id="'tab-' + tab.id" :key="tab.id" type="button"
                role="tab" :aria-selected="selected === tab.id" :aria-controls="'panel-' + tab.id"
                :tabindex="selected === tab.id ? 0 : -1" @click="openTab(tab.id)"
                @keydown.left.prevent="switchTab" @keydown.right.prevent="switchTab">
                <el-icon><component :is="tab.icon" /></el-icon>{{ tab.label }}
              </button>
            </div>
            <button class="icon-button ml-auto" type="button" aria-label="收起文件与规则" title="收起文件与规则" @click="collapse('left')">
              <el-icon><DArrowLeft /></el-icon>
            </button>
          </div>
          <div v-for="tab in tabs" v-show="selected === tab.id" :id="'panel-' + tab.id" :key="tab.id"
            role="tabpanel" :aria-labelledby="'tab-' + tab.id" class="min-h-0 flex-1 overflow-hidden">
            <slot :name="tab.id" />
          </div>
        </div>
        <button class="icon-button reset" :class="{ 'rail-reset': !leftVisible }" type="button"
          title="恢复默认布局" aria-label="恢复默认布局" @click="selected = 'rules'; reset()">
          <el-icon><RefreshLeft /></el-icon>
        </button>
      </aside>

      <template v-for="side in sides" :key="side">
        <div v-if="!narrow && (side === 'left' ? leftVisible : rightVisible)"
          class="splitter" :class="{ 'order-2': side === 'right' }"
          :style="{ width: gutter + 'px' }"
          tabindex="0" role="separator" aria-orientation="vertical"
          :aria-label="side === 'left' ? '文件与规则栏宽度' : '时间线宽度'"
          :aria-valuemin="minimum[side]" :aria-valuemax="max[side]" :aria-valuenow="sizes[side]"
          @pointerdown="start($event, side)" @pointermove="move" @lostpointercapture="stop"
          @keydown="adjust($event, side)" />
      </template>

      <div v-show="logVisible" class="order-1 flex flex-col flex-1 min-w-0 min-h-0"
        :style="{ marginLeft: leftVisible ? 0 : railGap + 'px', marginRight: rightVisible ? 0 : railGap + 'px' }">
        <div class="relative flex-1 min-h-0" data-file-drop="logs">
          <div class="h-full overflow-auto" data-testid="log-pane"><slot /></div>
          <div v-if="dropTarget === 'logs'" class="drop-overlay">
            <span>松开以导入日志 <small>一个或多个 .log、.txt 文件</small></span>
          </div>
        </div>
        <template v-if="searchOpen">
          <div v-if="expanded && !dock.maximized" class="splitter horizontal" :style="{ height: gutter + 'px' }"
            tabindex="0" role="separator" aria-orientation="horizontal" aria-label="分析面板高度"
            :aria-valuemin="minimum.bottom" :aria-valuemax="max.bottom" :aria-valuenow="sizes.bottom"
            @pointerdown="start($event, 'bottom')" @pointermove="move" @lostpointercapture="stop"
            @keydown="adjust($event, 'bottom')" />
          <div class="flex-none" :class="{ 'absolute inset-0 z-50': dock.maximized }"
            :style="{ height: expanded && !dock.maximized ? sizes.bottom + 'px' : undefined,
              marginTop: expanded ? 0 : railGap + 'px' }">
            <slot name="bottom" :dock="dock" />
          </div>
        </template>
      </div>

      <aside v-show="logVisible || rightVisible" class="side order-3" aria-label="时间线面板"
        :style="{ width: sizes.right + 'px' }">
        <el-scrollbar v-show="rightVisible" view-class="h-full">
          <slot name="timeline" :collapse="() => collapse('right')" />
        </el-scrollbar>
        <div v-if="!rightVisible" class="rail">
          <button type="button" aria-label="展开时间线" title="展开时间线" @click="show('right')">
            <el-icon><Timer /></el-icon><span>时间线</span>
          </button>
        </div>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { DArrowLeft, FolderOpened, Operation, Timer, RefreshLeft } from '@element-plus/icons-vue'
import { useWorkspaceLayout } from '../useWorkspaceLayout'

const props = defineProps<{ dropTarget?: 'logs' | 'rules', searchOpen: boolean }>()
const root = ref<HTMLElement>()
const sides = ['left', 'right'] as const
const { narrow, leftVisible, rightVisible, logVisible, expanded, sizes, minimum, max, gutter, railGap, show, collapse, reset,
  start, move, stop, adjust } = useWorkspaceLayout(root)
const dock = reactive({ expanded, maximized: false })
watch(() => props.searchOpen, open => { if (!open) dock.maximized = false })
const tabs = [
  { id: 'files', label: '文件', icon: FolderOpened },
  { id: 'rules', label: '规则', icon: Operation }
] as const
type Tab = typeof tabs[number]['id']
const selected = ref<Tab>('rules')
function openTab(tab: Tab) {
  selected.value = tab
  show('left')
}
function switchTab() {
  openTab(selected.value === 'files' ? 'rules' : 'files')
  document.getElementById('tab-' + selected.value)?.focus()
}
const emit = defineEmits<{ reveal: [] }>()
watch(logVisible, visible => { if (visible) emit('reveal') }, { flush: 'post' })
defineExpose({ show })
</script>

<style scoped>
.drop-overlay {
  position: absolute;
  inset: 0;
  z-index: 40;
  display: grid;
  place-items: center;
  pointer-events: none;
  border: 2px dashed var(--el-color-primary);
  border-radius: 10px;
  background: color-mix(in srgb, var(--el-color-primary-light-9) 80%, transparent);
}
.drop-overlay span {
  padding: 12px 18px;
  border: 1px solid var(--el-color-primary-light-5);
  border-radius: 8px;
  background: var(--el-bg-color);
  box-shadow: var(--el-box-shadow-light);
  color: var(--el-color-primary);
  font-size: 14px;
  font-weight: 600;
  text-align: center;
}
.drop-overlay small { display: block; margin-top: 4px; font-weight: 400; color: var(--el-text-color-regular); }
.side {
  position: relative;
  flex: none;
  min-height: 0;
  overflow: hidden;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color);
  border-radius: 10px;
}
.side-head {
  height: 40px;
  flex: none;
  display: flex;
  align-items: center;
  background: var(--el-fill-color-light);
  border-bottom: 1px solid var(--el-border-color);
  padding-right: 5px;
}
button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  font-size: 13px;
  cursor: pointer;
  color: var(--el-text-color-regular);
}
button:hover, [role=tab][aria-selected=true] {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}
[role=tab] { padding: 0 12px; border-bottom: 2px solid transparent; }
[role=tab][aria-selected=true] { border-bottom-color: var(--el-color-primary); font-weight: 600; }
.icon-button { width: 26px; height: 26px; border-radius: 5px; }
.reset { position: absolute; right: 34px; top: 7px; }
.rail-reset { right: 2px; top: auto; bottom: 4px; }
.rail { display: flex; flex-direction: column; gap: 5px; padding: 3px 0; height: 100%; background: var(--el-fill-color-light); }
.rail button { flex-direction: column; padding: 9px 0; gap: 7px; border-radius: 5px; }
.rail .el-icon { font-size: 16px; }
.rail span { writing-mode: vertical-rl; letter-spacing: 2px; font-size: 12px; }
.splitter { cursor: col-resize; touch-action: none; display: grid; place-items: center; flex-shrink: 0; user-select: none; }
.splitter::before { content: ''; width: 3px; height: 36px; border-radius: 3px; background: var(--el-border-color); }
.splitter:is(:hover,:active,:focus-visible)::before { background: var(--el-color-primary); height: 100%; }
.splitter.horizontal { cursor: row-resize; }
.splitter.horizontal::before { width: 36px; height: 3px; }
.splitter.horizontal:is(:hover,:active,:focus-visible)::before { width: 100%; }
</style>
