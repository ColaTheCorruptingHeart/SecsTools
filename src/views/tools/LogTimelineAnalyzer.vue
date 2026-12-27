<template>
  <div
    ref="pageRoot"
    @keydown.capture="handleSearchKey"
    class="relative h-full flex flex-col gap-4"
    v-loading="loading"
    :element-loading-text="loadingText"
    @dragenter="handlePageDragEnter"
    @dragover="handlePageDragOver"
    @dragleave="handlePageDragLeave"
    @drop="handlePageDrop"
  >
    <WorkspaceLayout ref="workspace" @reveal="viewRef?.requestMeasure()">
      <template #files>
        <el-scrollbar class="text-xs">
          <h3 class="px-3 py-2 text-fg-muted border-b border-border">按文件名合并 · {{ files.length }} 个文件</h3>
          <p v-if="!files.length" class="p-3 text-fg-muted">尚未加载日志</p>
          <button v-for="(file, i) in files" :key="i" class="file-entry" :aria-current="currentFile === file"
            :disabled="file.endLine < file.startLine" @click="jumpToLine(file.startLine)">
            <strong class="block truncate" :title="file.name">{{ i + 1 }}. {{ file.name }}</strong>
            选择顺序 {{ file.order }} · {{ file.endLine < file.startLine ? '空文件' : '合并行 ' + file.startLine + '–' + file.endLine }}
          </button>
        </el-scrollbar>
      </template>
      <template #bottom="{ dock }">
        <AnalysisDock v-model:expanded="dock.expanded" v-model:maximized="dock.maximized"
          :visible-events="businessFilteredTimelineData" :files="files"
          :transactions="transactions" :diagnostics="diagnostics" :request="createParseWorkerRequest" :doc="logContent ? viewRef?.state.doc : undefined" :search="search" :file="currentFile"
          :block="findHoveredMessageBlock(cursorLine)" :blocks="logMessageBlocks" :events="timelineData"
          :names="sourceNames" :find-block="findHoveredMessageBlock" @jump="jumpToLine" @reveal="workspace?.show('log')">
          <template #bookmarks="{ jump }">
            <AnalysisBookmarks v-model:filters="filters" :search="search" :start="rangeStartBlock" :end="rangeEndBlock"
              :content="logContent" @range="restoreRange" @jump="jump" />
          </template>
        </AnalysisDock>
      </template>
      <template #status>
        <span>{{ files.length }} 文件</span>
        <span>{{ logMessageBlocks.length }} 报文</span>
        <span>{{ businessFilteredTimelineData.length }} 事件 · {{ visibleMessages }} 条命中报文</span>
        <span>{{ diagnostics.length }} 诊断</span>
        <span v-if="currentFile" class="ml-auto truncate" :title="currentFile.name">
          {{ currentFile.name }} · 原行 {{ cursorLine - currentFile.startLine + 1 }} · 合并行 {{ cursorLine }}
        </span>
      </template>
      <template #rules>
        <RulesPanel
          v-model:dictionary="dictionary"
          :sources="ceidExtractors"
          :rules-list="rulesList"
          :sxfy-list="sxfyList"
          :predefine-colors="predefineColors"
          :has-log-content="Boolean(logContent)"
          :export-loading="ruleExportHashing"
          @openCeidImport="importText = ''; importDialogVisible = true"
          @openCustomCeid="customCeidDialogVisible = true"
          @openSxFyAdd="openSxFyDialog()"
          @openSxFyEdit="openSxFyDialog($event)"
          @removeRule="removeRule"
          @removeSxFyRule="removeSxFyRule"
          @triggerJsonImport="triggerJsonImport"
          @exportJsonConfig="exportJsonConfig"
          @rulesChanged="applyRulesAndParse"
          @highlightChanged="updateHighlights"
        />
        <input type="file" ref="jsonFileInput" class="hidden" accept=".json" @change="onJsonFileSelected" />
      </template>

      <LogViewerPanel
        :doc="logDocument"
        :log-file-name="logFileName"
        :extensions="extensions"
        :marker-items="renderedMarkerItems"
        :bottom-offset="scrollInfo.bottomOffset"
        :has-view="Boolean(viewRef)"
        :performance-hint="logViewerPerformanceHint"
        :get-marker-color="getMarkerColor"
        :get-scroll-marker-top="getScrollMarkerTop"
        @dispose="viewRef = undefined"
        @ready="handleReady"
        @wheel="handleLogWheel"
      >
        <template #search><LogSearchBar :search="search" /></template>
        <template #header-actions>
          <div class="flex items-center flex-wrap gap-1 [&_.el-button]:!ml-0">
            <el-button size="small" :disabled="!logContent" title="Ctrl+F" @click="search.show">查找</el-button>
            <el-button
              :type="canSendRecordedLogsToDiff ? 'primary' : 'default'"
              :plain="!canSendRecordedLogsToDiff"
              :disabled="!canSendRecordedLogsToDiff"
              @click="sendRecordedLogsToGeneralDiffCompare"
              size="small"
            >
              通用差异对比
            </el-button>
            <el-button type="danger" plain @click="clearAllData" size="small">清空数据</el-button>
            <el-button type="primary" @click="triggerUpload" size="small">加载日志文件</el-button>
            <input type="file" ref="fileInput" class="hidden" accept=".log,.txt" multiple @change="onFileSelected" />
          </div>
        </template>
        <template #body-actions>
          <el-button
            v-if="canExportMarkedRange"
            class="log-range-export-button"
            type="primary"
            circle
            :loading="rangeExportHashing"
            :disabled="rangeExportHashing"
            title="导出标记区间"
            aria-label="导出标记区间"
            @click="exportMarkedRangeLogs"
          >
            <el-icon><Download /></el-icon>
          </el-button>
        </template>
      </LogViewerPanel>

      <template #timeline="{ collapse }">
        <TimelinePanel
          ref="timelinePanelRef"
          :items="filteredTimelineData"
          :visible-count="businessFilteredTimelineData.length"
          :selected-item-keys="selectedTimelineItemKeys"
          v-model:filters="filters"
          :events="timelineData"
          :source-names="sourceNames"
          :export-count="exportCount"
          :visible-checked="checkedFilteredTimelineData.length"
          :export-keep-time-line="exportKeepTimeLine"
          :export-selected-only="exportSelectedOnly"
          :can-export="canExportTimelineItems"
          :export-loading="matchedExportHashing"
          :get-marker-color="getMarkerColor"
          :get-item-key="getTimelineItemKey"
          @update:exportKeepTimeLine="exportKeepTimeLine = $event"
          @update:exportSelectedOnly="exportSelectedOnly = $event"
          @toggleItemChecked="toggleTimelineItemChecked"
          @timelineContextAction="handleTimelineContextAction"
          @timelineContextMenuOpened="closeMessageBlockContextMenu"
          @collapse="collapse"
          @jump="jumpToLine"
          @flash-message-block="flashMessageBlockByLine"
          @exportLogs="exportMatchedLogs"
          @exportCommandSet="exportMatchedCommandSet"
        />
      </template>
    </WorkspaceLayout>

    <div
      v-if="messageBlockContextMenu.visible"
      class="log-block-context-menu secs-context-menu"
      :style="{ left: messageBlockContextMenu.left + 'px', top: messageBlockContextMenu.top + 'px' }"
      role="menu"
      aria-label="消息块操作"
      @click.stop
      @contextmenu.prevent.stop
    >
      <div class="log-block-context-menu__header secs-context-menu__header">
        <span>行 {{ messageBlockContextMenu.block?.startLine }}-{{ messageBlockContextMenu.block?.endLine }}</span>
        <strong>消息块操作</strong>
      </div>
      <button
        class="log-block-context-menu__item secs-context-menu__item"
        type="button"
        role="menuitem"
        :disabled="!messageBlockContextMenu.selectedText"
        @click="copyContextMenuSelectedText"
      >
        <el-icon><CopyDocument /></el-icon><span>复制选中内容</span>
      </button>
      <button class="log-block-context-menu__item secs-context-menu__item" type="button" role="menuitem" @click="copyContextMenuMessageBlock">
        <el-icon><DocumentCopy /></el-icon><span>复制消息块</span>
      </button>
      <button class="log-block-context-menu__item secs-context-menu__item" type="button" role="menuitem" @click="copyContextMenuFormattedMessageBlock">
        <el-icon><DocumentCopy /></el-icon><span>复制格式化消息块</span>
      </button>
      <div class="log-block-context-menu__separator secs-context-menu__separator"></div>
      <button class="log-block-context-menu__item secs-context-menu__item" type="button" role="menuitem" @click="sendContextMenuMessageBlockToSecsSmlFormatter">
        <el-icon><DocumentCopy /></el-icon><span>发送至SML格式化</span>
      </button>
      <button class="log-block-context-menu__item secs-context-menu__item" type="button" role="menuitem" @click="sendContextMenuMessageBlockToSmlBuilder">
        <el-icon><SetUp /></el-icon><span>发送至SML构造器</span>
      </button>
      <div class="log-block-context-menu__separator secs-context-menu__separator"></div>
      <button class="log-block-context-menu__item secs-context-menu__item" type="button" role="menuitem" @click="markContextMenuBlockAsRangeStart">
        <el-icon><Top /></el-icon><span>标记区间起始点</span>
      </button>
      <button class="log-block-context-menu__item secs-context-menu__item" type="button" role="menuitem" @click="markContextMenuBlockAsRangeEnd">
        <el-icon><Bottom /></el-icon><span>标记区间结束点</span>
      </button>
      <button class="log-block-context-menu__item log-block-context-menu__item--danger secs-context-menu__item secs-context-menu__item--danger" type="button" role="menuitem" :disabled="!hasMarkedRangePoint" @click="clearRangeMarkers(true)">
        <el-icon><Delete /></el-icon><span>清除区间标记</span>
      </button>
      <div class="log-block-context-menu__separator secs-context-menu__separator"></div>
      <button class="log-block-context-menu__item secs-context-menu__item" type="button" role="menuitem" @click="recordContextMenuMessageBlockToDiff('left')">
        <el-icon><DArrowLeft /></el-icon><span>记录至Diff-L</span>
      </button>
      <button class="log-block-context-menu__item secs-context-menu__item" type="button" role="menuitem" @click="recordContextMenuMessageBlockToDiff('right')">
        <el-icon><DArrowRight /></el-icon><span>记录至Diff-R</span>
      </button>
    </div>

    <div v-if="isDraggingLogFiles" class="log-drop-overlay">
      <div class="log-drop-overlay__panel">
        松开以导入日志文件
      </div>
    </div>

    <CeidImportDialog
      v-model="importDialogVisible"
      :dictionary-name="ceidExtractors.find(source => source.id === dictionary)?.name ?? 'Public'"
      :import-text="importText"
      @update:importText="importText = $event"
      @confirm="confirmImport"
    />

    <SxFyRuleDialog
      v-model="sxfyDialogVisible"
      :is-edit="isSxFyEdit"
      :form="sxfyForm"
      :predefine-colors="predefineColors"
      @save="saveSxFyRule"
    />

    <CustomCeidDialog v-model="customCeidDialogVisible" :sources="ceidExtractors" :rules="rulesList" @save="saveSources" />

    <ExportFileNameDialog
      v-model="rangeExportDialogVisible"
      title="导出标记区间"
      :machine-options="rangeExportMachineOptions"
      :fallback-segment="`L${rangeExportStartLine}-L${rangeExportEndLine}`"
      :log-date="logDate"
      :content-hash="rangeExportContentHash"
      extension="log"
      confirm-label="导出日志"
      @deleteMachineOption="removeRangeExportMachineOption"
      @confirm="confirmRangeExport"
    />

    <ExportFileNameDialog
      v-model="matchedExportDialogVisible"
      :title="matchedExportKind === 'logs' ? '导出命中报文' : '导出报文集'"
      :machine-options="rangeExportMachineOptions"
      :fallback-segment="matchedExportKind === 'logs' ? 'timeline-hits' : 'timeline-command-set'"
      :log-date="logDate"
      :content-hash="matchedExportContentHash"
      :extension="matchedExportKind === 'logs' ? 'log' : 'zip'"
      :confirm-label="matchedExportKind === 'logs' ? '导出日志' : '导出压缩包'"
      @deleteMachineOption="removeRangeExportMachineOption"
      @confirm="confirmMatchedExport"
    />

    <ExportFileNameDialog
      v-model="ruleExportDialogVisible"
      title="导出规则"
      :machine-options="rangeExportMachineOptions"
      fallback-segment="secs-log-rules"
      :log-date="ruleExportTimestamp"
      :content-hash="ruleExportContentHash"
      extension="json"
      confirm-label="导出规则"
      machine-only
      machine-label="设备号"
      machine-placeholder="可选，可输入新设备号"
      date-label="时间戳"
      @deleteMachineOption="removeRangeExportMachineOption"
      @confirm="confirmRuleExport"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, shallowRef, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import AnalysisBookmarks from './log-timeline/components/AnalysisBookmarks.vue'
import AnalysisDock from './log-timeline/components/AnalysisDock.vue'
import WorkspaceLayout from './log-timeline/components/WorkspaceLayout.vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Bottom, CopyDocument, DArrowLeft, DArrowRight, Delete, DocumentCopy, Download, SetUp, Top } from '@element-plus/icons-vue'
import { EditorView, lineNumbers, Decoration } from '@codemirror/view'
import { Compartment, EditorState, Range, Text } from '@codemirror/state'
import JSZip from 'jszip'
import { emptyFilters, filterEvents } from './log-timeline/filters'
import { indexDictionaries, legacyExtractors, parsePath, readRuleConfig } from './log-timeline/rules'
import { LOG_TIMELINE_LIMITS } from './log-timeline/config'
import { buildCommandFileBaseName, buildExportedMatchedBlocks, buildUniqueFileName } from './log-timeline/exporters'
import { readAndMergeLogFiles, sourceAt, type LogFileSource } from './log-timeline/files'
import { buildLogDocument } from './log-timeline/logDocument'
import { collectBatch } from './log-timeline/workerBatches'
import { fileBoundaries } from './log-timeline/fileBoundaries'
import type { TimelineParseDiagnostic } from './log-timeline/types'
import { splitLogLines } from './log-timeline/parser'
import { buildRangeMarkerTimeline } from './log-timeline/rangeMarkers'
import {
  buildRangeExportFileName,
  buildStructuredExportFileName,
  createExportTimestamp,
  createRangeExportContentHash,
  deleteRangeExportMachineOption,
  loadRangeExportMachineSettings,
  saveRangeExportMachineSettings
} from './log-timeline/rangeExport'
import type {
  CeidExtractor,
  ExportedMatchedBlock,
  LogMessageBlock,
  RuleItem,
  SxFyRuleItem,
  TimelineItem,
  LogTimelineAnalysisResult,
  LogTimelineWorkerRequest,
  LogTimelineWorkerResponse
} from './log-timeline/types'
import { formatSecsSml } from './secsSml'
import { discardLogDiffTransferPayload, storeLogDiffTransferPayload } from './logDiffTransfer'
import { discardSecsSmlTransferText, storeSecsSmlTransferText } from './secsSmlTransfer'
import CeidImportDialog from './log-timeline/components/CeidImportDialog.vue'
import CustomCeidDialog from './log-timeline/components/CustomCeidDialog.vue'
import ExportFileNameDialog from './log-timeline/components/ExportFileNameDialog.vue'
import { useLogSearch } from './log-timeline/useLogSearch'
import LogSearchBar from './log-timeline/components/LogSearchBar.vue'
import LogViewerPanel from './log-timeline/components/LogViewerPanel.vue'
import RulesPanel from './log-timeline/components/RulesPanel.vue'
import SxFyRuleDialog from './log-timeline/components/SxFyRuleDialog.vue'
import TimelinePanel from './log-timeline/components/TimelinePanel.vue'

const workspace = ref<InstanceType<typeof WorkspaceLayout>>()
const loading = ref(false)
const loadingText = ref('')
const logDocument = shallowRef<Text | null>(null)
const router = useRouter()
const pageRoot = ref<HTMLDivElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const jsonFileInput = ref<HTMLInputElement | null>(null)

let mainContentElement: HTMLElement | null = null
let previousMainPadding = ''
let previousMainPaddingVariable = ''
let parseRequestVersion = 0

const importDialogVisible = ref(false)
const importText = ref('')
const ceidExtractors = ref(legacyExtractors())
const customCeidDialogVisible = ref(false)

const rulesList = ref<RuleItem[]>([])
const dictionary = ref('')
const sxfyList = ref<SxFyRuleItem[]>([
  { id: 'default-s2f41', s: 2, f: 41, keyPos: '[0][0]', color: '#f97316', enabled: true, desc: 'RCMD' },
  { id: 'default-s7f20', s: 7, f: 20, keyPos: '', color: '#8b5cf6', enabled: true, desc: 'RecipeList' }
])

const predefineColors = ref([
  '#3b82f6',
  '#ef4444',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
  '#84cc16',
  '#f97316',
  '#6366f1'
])

const logContent = ref<string | null>(null)
const logFileName = ref('')
const logDate = ref('')
const defaultDocumentTitle = document.title
const timelineData = shallowRef<TimelineItem[]>([])
const logMessageBlocks = shallowRef<LogMessageBlock[]>([])
const files = shallowRef<LogFileSource[]>([])
const transactions = shallowRef<Record<number, import('./log-timeline/transactions').Transaction>>({})
const diagnostics = shallowRef<TimelineParseDiagnostic[]>([])
const cursorLine = ref(1)
const currentFile = computed(() => sourceAt(files.value, cursorLine.value))
const editorTotalLines = ref(1)
const scrollInfo = ref({ bottomOffset: 0 })
const recordedDiffLeftText = ref('')
const recordedDiffRightText = ref('')
const isDraggingLogFiles = ref(false)
const exportKeepTimeLine = ref(true)
const exportSelectedOnly = ref(false)
const selectedTimelineItemKeys = ref<string[]>([])
const lastSelectedTimelineItemKey = ref<string | null>(null)
const messageBlockContextMenu = ref<{
  visible: boolean
  left: number
  top: number
  block: LogMessageBlock | null
  selectedText: string
}>({
  visible: false,
  left: 0,
  top: 0,
  block: null,
  selectedText: ''
})
const rangeStartBlock = ref<LogMessageBlock | null>(null)
const rangeEndBlock = ref<LogMessageBlock | null>(null)
const savedRangeExportMachineSettings = loadRangeExportMachineSettings()
const rangeExportDialogVisible = ref(false)
const rangeExportMachineOptions = ref(savedRangeExportMachineSettings.machineIds)
const rangeExportStartLine = ref(0)
const rangeExportEndLine = ref(0)
const rangeExportContent = ref('')
const rangeExportContentHash = ref('')
const rangeExportHashing = ref(false)
let rangeExportHashRequestVersion = 0
type MatchedExportKind = 'logs' | 'command-set'
const matchedExportKind = ref<MatchedExportKind>('logs')
const matchedExportDialogVisible = ref(false)
const matchedExportBlocks = ref<ExportedMatchedBlock[]>([])
const matchedExportContent = ref('')
const matchedExportContentHash = ref('')
const matchedExportHashing = ref(false)
let matchedExportHashRequestVersion = 0
const ruleExportDialogVisible = ref(false)
const ruleExportContent = ref('')
const ruleExportContentHash = ref('')
const ruleExportTimestamp = ref('')
const ruleExportHashing = ref(false)
let ruleExportHashRequestVersion = 0

const resetMatchedExportState = () => {
  matchedExportHashRequestVersion += 1
  matchedExportDialogVisible.value = false
  matchedExportBlocks.value = []
  matchedExportContent.value = ''
  matchedExportContentHash.value = ''
  matchedExportHashing.value = false
}

const resetRuleExportState = () => {
  ruleExportHashRequestVersion += 1
  ruleExportDialogVisible.value = false
  ruleExportContent.value = ''
  ruleExportContentHash.value = ''
  ruleExportTimestamp.value = ''
  ruleExportHashing.value = false
}

const resetRangeExportState = () => {
  rangeExportHashRequestVersion += 1
  rangeExportDialogVisible.value = false
  rangeExportStartLine.value = 0
  rangeExportEndLine.value = 0
  rangeExportContent.value = ''
  rangeExportContentHash.value = ''
  rangeExportHashing.value = false
  resetMatchedExportState()
  resetRuleExportState()
}

const viewRef = shallowRef<EditorView>()
const timelinePanelRef = ref<InstanceType<typeof TimelinePanel> | null>(null)
let hoveredMessageBlockKey = ''
let logFileDragDepth = 0
let flashBlockTimer: number | undefined

let cancelAnalysis: (() => void) | undefined
const runLogTimelineWorker = (request: LogTimelineWorkerRequest) => {
  return new Promise<LogTimelineAnalysisResult>((resolve, reject) => {
    const result: LogTimelineAnalysisResult = { blocks: [], timeline: [], diagnostics: [], transactions: {}, messageCount: 0 }
    const worker = new Worker(new URL('./logTimeline.worker.ts', import.meta.url), { type: 'module' })

    const cleanup = () => {
      cancelAnalysis = undefined
      worker.onmessage = null
      worker.onerror = null
      worker.onmessageerror = null
      worker.terminate()
    }

    const fail = (reason: string) => {
      cleanup()
      reject(new Error(reason))
    }
    cancelAnalysis = () => fail('已取消解析')
    worker.onmessage = ({ data }: MessageEvent<LogTimelineWorkerResponse>) => {
      if (data.type === 'batch') {
        collectBatch(result, data)
        if (data.total > 10000) {
          const done = Math.max(result.blocks.length, result.timeline.length, result.diagnostics.length)
          loadingText.value = '正在整理分析结果 · ' + Math.floor(100 * done / data.total) + '%'
        }
        return
      }
      if (data.type === 'error') return fail(data.error)
      cleanup()
      resolve(result)
    }
    worker.onerror = event => fail(event.message || '日志解析失败')
    worker.onmessageerror = () => fail('分析结果读取失败')
    try {
      worker.postMessage(request)
    } catch (error) {
      cleanup()
      reject(error)
    }
  })
}

const createParseWorkerRequest = (currentLogContent: string): LogTimelineWorkerRequest => {
  return {
    logContent: currentLogContent,
    files: files.value,
    rulesList: rulesList.value.map(rule => ({ ...rule })),
    sxfyList: sxfyList.value.map(rule => ({ ...rule })),
    ceidExtractors: ceidExtractors.value.map(source => ({ ...source }))
  }
}

const lookupCeid = computed(() => indexDictionaries(rulesList.value))

const sxfyColorMaps = computed(() => {
  const byRuleId = new Map<string, string>()
  const bySignature = new Map<string, string>()

  sxfyList.value.forEach(rule => {
    byRuleId.set(rule.id, rule.color)
    bySignature.set(`S${rule.s}F${rule.f}`, rule.color)
  })

  return { byRuleId, bySignature }
})

const getMarkerColor = ({ type, ruleId, sxFy, ceid, dictionaryId }: TimelineItem) => {
  if (type === 'RangeMarker') {
    return 'var(--el-text-color-secondary)'
  }

  if (type === 'SxFy') {
    if (ruleId) {
      const color = sxfyColorMaps.value.byRuleId.get(ruleId)
      if (color) return color
    }

    return sxfyColorMaps.value.bySignature.get(sxFy) || '#10b981'
  }
  return lookupCeid.value(ceid, dictionaryId)?.color || '#3b82f6'
}

const filters = ref(emptyFilters())
const sourceNames = computed(() => {
  const names = new Map<string, string>()
  for (const rule of ceidExtractors.value) {
    names.set('ceid/' + rule.id, rule.name + ' · S' + rule.s + 'F' + rule.f + ' ' + rule.keyPos)
  }
  for (const rule of sxfyList.value) {
    names.set('sf/' + rule.id, 'S' + rule.s + 'F' + rule.f + ' · ' + (rule.desc || rule.keyPos || '报文'))
  }
  return names
})
const baseEvents = computed(() => filterEvents(timelineData.value, filters.value))

const search = useLogSearch(viewRef, logContent, logMessageBlocks, baseEvents)
function handleSearchKey(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f' || (event.key === 'F3' && search.open.value)) {
    workspace.value?.show('log')
  }
  search.keydown(event)
}
const businessFilteredTimelineData = computed(() => {
  if (!search.linked.value || !search.active.value || search.error.value) return baseEvents.value
  const hits = search.result.value.messages
  return baseEvents.value.filter(item => item.messageId != null && hits[item.messageId])
})

// 解析和筛选保留报文顺序，相邻事件共用一个报文，不需要构建几十万项的 Set。
function countMessages(items: TimelineItem[]) {
  let count = 0
  let previous: number | undefined
  for (const item of items) {
    if (item.messageId !== previous) count++
    previous = item.messageId
  }
  return count
}
const visibleMessages = computed(() => countMessages(businessFilteredTimelineData.value))

const filteredTimelineData = computed(() =>
  buildRangeMarkerTimeline(businessFilteredTimelineData.value, logContent.value || '', [
    { kind: 'start', block: rangeStartBlock.value },
    { kind: 'end', block: rangeEndBlock.value }
  ], getMessageBlockText)
)

const highlightDisabled = computed(() => {
  return businessFilteredTimelineData.value.length > LOG_TIMELINE_LIMITS.highlightDecorationMaxCount
})

const sampleTimelineItems = (items: TimelineItem[], limit: number) => {
  if (items.length <= limit) {
    return items
  }

  const result: TimelineItem[] = []
  const lastIndex = items.length - 1

  for (let index = 0; index < limit; index += 1) {
    const sampleIndex = Math.min(lastIndex, Math.round((index * lastIndex) / Math.max(1, limit - 1)))
    const nextItem = items[sampleIndex]

    if (!nextItem) {
      continue
    }

    const previousItem = result[result.length - 1]

    if (!previousItem || getTimelineItemKey(previousItem) !== getTimelineItemKey(nextItem)) {
      result.push(nextItem)
    }
  }

  return result
}

const renderedMarkerItems = computed(() => {
  return sampleTimelineItems(businessFilteredTimelineData.value, LOG_TIMELINE_LIMITS.scrollMarkerSampleMaxCount)
})

const canSendRecordedLogsToDiff = computed(() => {
  return Boolean(recordedDiffLeftText.value && recordedDiffRightText.value)
})

const hasMarkedRangePoint = computed(() => {
  return Boolean(rangeStartBlock.value || rangeEndBlock.value)
})

const canExportMarkedRange = computed(() => {
  return Boolean(logContent.value && rangeStartBlock.value && rangeEndBlock.value)
})

const markerSamplingEnabled = computed(() => {
  return renderedMarkerItems.value.length < businessFilteredTimelineData.value.length
})

const logViewerPerformanceHint = computed(() => {
  if (highlightDisabled.value && markerSamplingEnabled.value) {
    return '命中较多，已关闭行高亮并采样滚动标记'
  }

  if (highlightDisabled.value) {
    return '命中较多，已关闭行高亮'
  }

  if (markerSamplingEnabled.value) {
    return '命中较多，已采样滚动标记'
  }

  return ''
})

const getTimelineItemKey = (item: TimelineItem) =>
  [item.messageId ?? item.line, item.type, item.ruleId ?? item.ceid].join('|')

const selectedTimelineItemKeySet = computed(() => {
  return new Set(selectedTimelineItemKeys.value)
})

const checkedFilteredTimelineData = computed(() => {
  if (!selectedTimelineItemKeys.value.length) return []
  return businessFilteredTimelineData.value.filter(item => {
    return selectedTimelineItemKeySet.value.has(getTimelineItemKey(item))
  })
})

const exportTimelineItems = computed(() => {
  return exportSelectedOnly.value ? checkedFilteredTimelineData.value : businessFilteredTimelineData.value
})

const exportCount = computed(() => exportSelectedOnly.value
  ? countMessages(checkedFilteredTimelineData.value)
  : visibleMessages.value)

const canExportTimelineItems = computed(() => {
  return Boolean(logContent.value && exportTimelineItems.value.length)
})

const toggleTimelineItemChecked = ({ key, checked, shiftKey }: { key: string, checked: boolean, shiftKey: boolean }) => {
  const nextKeys = new Set(selectedTimelineItemKeys.value)

  if (shiftKey && lastSelectedTimelineItemKey.value && lastSelectedTimelineItemKey.value !== key) {
    const orderedKeys = businessFilteredTimelineData.value.map(getTimelineItemKey)
    const anchorIndex = orderedKeys.indexOf(lastSelectedTimelineItemKey.value)
    const targetIndex = orderedKeys.indexOf(key)

    if (anchorIndex >= 0 && targetIndex >= 0) {
      const startIndex = Math.min(anchorIndex, targetIndex)
      const endIndex = Math.max(anchorIndex, targetIndex)

      orderedKeys.slice(startIndex, endIndex + 1).forEach(itemKey => {
        if (checked) {
          nextKeys.add(itemKey)
        } else {
          nextKeys.delete(itemKey)
        }
      })

      selectedTimelineItemKeys.value = Array.from(nextKeys)
      lastSelectedTimelineItemKey.value = key
      return
    }
  }

  if (checked) {
    nextKeys.add(key)
  } else {
    nextKeys.delete(key)
  }

  selectedTimelineItemKeys.value = Array.from(nextKeys)
  lastSelectedTimelineItemKey.value = key
}

const handleTimelineContextAction = ({ action, key }: { action: 'selectAll' | 'clearAll' | 'selectSameSxFy' | 'selectSameCeid', key?: string }) => {
  const currentItems = businessFilteredTimelineData.value
  const nextKeys = new Set(selectedTimelineItemKeys.value)

  if (action === 'selectAll') {
    currentItems.forEach(item => {
      nextKeys.add(getTimelineItemKey(item))
    })
    const lastItem = currentItems[currentItems.length - 1]
    selectedTimelineItemKeys.value = Array.from(nextKeys)
    lastSelectedTimelineItemKey.value = key ?? (lastItem ? getTimelineItemKey(lastItem) : null)
    return
  }

  if (action === 'clearAll') {
    currentItems.forEach(item => {
      nextKeys.delete(getTimelineItemKey(item))
    })
    selectedTimelineItemKeys.value = Array.from(nextKeys)
    lastSelectedTimelineItemKey.value = null
    return
  }

  if (!key) {
    return
  }

  const contextItem = currentItems.find(item => getTimelineItemKey(item) === key)
  if (!contextItem) {
    return
  }

  if (action === 'selectSameSxFy') {
    currentItems.forEach(item => {
      if (item.sxFy === contextItem.sxFy) {
        nextKeys.add(getTimelineItemKey(item))
      }
    })
  } else if (action === 'selectSameCeid') {
    currentItems.forEach(item => {
      if (contextItem.type === 'CEID' && item.type === 'CEID' && item.ceid === contextItem.ceid) {
        nextKeys.add(getTimelineItemKey(item))
      }
    })
  }

  selectedTimelineItemKeys.value = Array.from(nextKeys)
  lastSelectedTimelineItemKey.value = key
}

const getMessageBlockKey = (block: LogMessageBlock | null) => {
  if (!block) {
    return ''
  }

  return `${block.startLine}:${block.contentStartLine}:${block.endLine}`
}

const findHoveredMessageBlock = (lineNumber: number) => {
  let left = 0
  let right = logMessageBlocks.value.length - 1

  while (left <= right) {
    const middle = Math.floor((left + right) / 2)
    const block = logMessageBlocks.value[middle]

    if (!block) {
      break
    }

    if (lineNumber < block.startLine) {
      right = middle - 1
    } else if (lineNumber > block.endLine) {
      left = middle + 1
    } else {
      return block
    }
  }

  return null
}

const getLineNumberFromMouseEvent = (event: MouseEvent, view: EditorView) => {
  const position = view.posAtCoords({ x: event.clientX, y: event.clientY })
  if (position == null) {
    return -1
  }

  return view.state.doc.lineAt(position).number
}

const getHoverBlockExtension = (block: LogMessageBlock | null, doc: Text) => {
  if (!block) {
    return Decoration.none
  }

  const builder: Array<Range<Decoration>> = []
  const startLine = Math.max(1, block.startLine)
  const endLine = Math.min(doc.lines, block.endLine)
  const blockHighlight = Decoration.line({ attributes: { class: 'cm-log-hover-block' } })

  for (let lineNumber = startLine; lineNumber <= endLine; lineNumber += 1) {
    const lineData = doc.line(lineNumber)
    builder.push(blockHighlight.range(lineData.from, lineData.from))
  }

  return Decoration.set(builder, true)
}

const addMarkedBlockLines = (lineClassMap: Map<number, string[]>, block: LogMessageBlock | null, className: string, doc: Text) => {
  if (!block) {
    return
  }

  const startLine = Math.max(1, block.startLine)
  const endLine = Math.min(doc.lines, block.endLine)
  for (let lineNumber = startLine; lineNumber <= endLine; lineNumber += 1) {
    const classes = lineClassMap.get(lineNumber) || []
    classes.push(className)
    lineClassMap.set(lineNumber, classes)
  }
}

const getRangeMarkExtension = (doc: Text) => {
  const lineClassMap = new Map<number, string[]>()
  addMarkedBlockLines(lineClassMap, rangeStartBlock.value, 'cm-log-range-start', doc)
  addMarkedBlockLines(lineClassMap, rangeEndBlock.value, 'cm-log-range-end', doc)

  const builder: Array<Range<Decoration>> = []
  lineClassMap.forEach((classes, lineNumber) => {
    const lineData = doc.line(lineNumber)
    const markDecoration = Decoration.line({ attributes: { class: classes.join(' ') } })
    builder.push(markDecoration.range(lineData.from, lineData.from))
  })

  builder.sort((left, right) => left.from - right.from)
  return Decoration.set(builder, true)
}

const updateRangeMarkHighlights = () => {
  if (!viewRef.value) {
    return
  }

  viewRef.value.dispatch({
    effects: rangeMarkCompartment.reconfigure(EditorView.decorations.of(getRangeMarkExtension(viewRef.value.state.doc)))
  })
}

const getFlashBlockExtension = (block: LogMessageBlock | null, doc: Text) => {
  if (!block) {
    return Decoration.none
  }

  const builder: Array<Range<Decoration>> = []
  const startLine = Math.max(1, block.startLine)
  const endLine = Math.min(doc.lines, block.endLine)
  const blockFlash = Decoration.line({ attributes: { class: 'cm-log-flash-block' } })

  for (let lineNumber = startLine; lineNumber <= endLine; lineNumber += 1) {
    const lineData = doc.line(lineNumber)
    builder.push(blockFlash.range(lineData.from, lineData.from))
  }

  return Decoration.set(builder, true)
}

const clearMessageBlockFlash = () => {
  if (flashBlockTimer !== undefined) {
    window.clearTimeout(flashBlockTimer)
    flashBlockTimer = undefined
  }

  if (!viewRef.value) {
    return
  }

  viewRef.value.dispatch({
    effects: flashBlockCompartment.reconfigure(EditorView.decorations.of(Decoration.none))
  })
}

const triggerMessageBlockFlash = (block: LogMessageBlock | null) => {
  clearMessageBlockFlash()
  if (!block || !viewRef.value) {
    return
  }

  window.requestAnimationFrame(() => {
    if (!viewRef.value) {
      return
    }

    viewRef.value.dispatch({
      effects: flashBlockCompartment.reconfigure(EditorView.decorations.of(getFlashBlockExtension(block, viewRef.value.state.doc)))
    })

    flashBlockTimer = window.setTimeout(() => {
      clearMessageBlockFlash()
    }, 1800)
  })
}

const updateHoveredMessageBlock = (block: LogMessageBlock | null) => {
  const nextKey = getMessageBlockKey(block)
  if (nextKey === hoveredMessageBlockKey) {
    return
  }

  hoveredMessageBlockKey = nextKey

  if (!viewRef.value) {
    return
  }

  viewRef.value.dispatch({
    effects: hoverBlockCompartment.reconfigure(EditorView.decorations.of(getHoverBlockExtension(block, viewRef.value.state.doc)))
  })
}

const clearHoveredMessageBlock = () => {
  updateHoveredMessageBlock(null)
}

const closeMessageBlockContextMenu = () => {
  if (!messageBlockContextMenu.value.visible) {
    return
  }

  messageBlockContextMenu.value = {
    visible: false,
    left: 0,
    top: 0,
    block: null,
    selectedText: ''
  }
}

const getContextMenuPosition = (event: MouseEvent) => {
  const menuWidth = 216
  const menuHeight = 374
  const margin = 8

  return {
    left: Math.max(margin, Math.min(event.clientX, window.innerWidth - menuWidth - margin)),
    top: Math.max(margin, Math.min(event.clientY, window.innerHeight - menuHeight - margin))
  }
}

const getMessageBlockText = (block: LogMessageBlock) => {
  if (!logContent.value) {
    return ''
  }

  const doc = viewRef.value?.state.doc
  if (doc && block.startLine >= 1 && block.startLine <= doc.lines) {
    const startLine = doc.line(block.startLine)
    const endLine = doc.line(Math.min(block.endLine, doc.lines))
    return doc.sliceString(startLine.from, endLine.to)
  }

  return splitLogLines(logContent.value)
    .slice(block.startLine - 1, block.endLine)
    .join('\n')
}

const getSelectedText = (view: EditorView) => {
  const ranges = view.state.selection.ranges.filter(range => !range.empty)
  if (!ranges.length) {
    return ''
  }

  return ranges
    .map(range => view.state.doc.sliceString(range.from, range.to))
    .join('\n')
}

const copyTextToClipboard = async (text: string) => {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return
  }

  const textArea = document.createElement('textarea')
  textArea.value = text
  textArea.style.position = 'fixed'
  textArea.style.left = '-9999px'
  document.body.appendChild(textArea)
  textArea.focus()
  textArea.select()

  try {
    document.execCommand('copy')
  } finally {
    document.body.removeChild(textArea)
  }
}

const copyContextMenuSelectedText = async () => {
  const text = messageBlockContextMenu.value.selectedText
  if (!text) {
    closeMessageBlockContextMenu()
    ElMessage.warning('当前没有选中内容，无法复制')
    return
  }

  try {
    await copyTextToClipboard(text)
    ElMessage.success('选中内容已复制')
  } catch {
    ElMessage.error('复制失败，请手动复制')
  } finally {
    closeMessageBlockContextMenu()
  }
}

const copyContextMenuMessageBlock = async () => {
  const block = messageBlockContextMenu.value.block
  if (!block) {
    closeMessageBlockContextMenu()
    return
  }

  const text = getMessageBlockText(block)
  if (!text) {
    closeMessageBlockContextMenu()
    ElMessage.warning('当前消息块为空，无法复制')
    return
  }

  try {
    await copyTextToClipboard(text)
    ElMessage.success('消息块已复制')
  } catch {
    ElMessage.error('复制失败，请手动复制')
  } finally {
    closeMessageBlockContextMenu()
  }
}

const copyContextMenuFormattedMessageBlock = async () => {
  const block = messageBlockContextMenu.value.block
  if (!block) {
    closeMessageBlockContextMenu()
    return
  }

  const text = getMessageBlockText(block)
  if (!text) {
    closeMessageBlockContextMenu()
    ElMessage.warning('当前消息块为空，无法复制')
    return
  }

  const formattedText = formatSecsSml(text, { removeLengthIndicators: true }).text
  if (!formattedText) {
    closeMessageBlockContextMenu()
    ElMessage.warning('当前消息块无法格式化')
    return
  }

  try {
    await copyTextToClipboard(formattedText)
    ElMessage.success('格式化消息块已复制')
  } catch {
    ElMessage.error('复制失败，请手动复制')
  } finally {
    closeMessageBlockContextMenu()
  }
}

const sendContextMenuMessageBlockToSecsSmlFormatter = () => {
  const block = messageBlockContextMenu.value.block
  if (!block) {
    closeMessageBlockContextMenu()
    return
  }

  const text = getMessageBlockText(block)
  if (!text) {
    closeMessageBlockContextMenu()
    ElMessage.warning('当前消息块为空，无法发送')
    return
  }

  try {
    const transferId = storeSecsSmlTransferText(text)
    const route = router.resolve({
      path: '/tools/secs-sml',
      query: { source: transferId }
    })
    const openedWindow = window.open(route.href, '_blank')

    if (!openedWindow) {
      discardSecsSmlTransferText(transferId)
      ElMessage.error('打开 SECS SML 格式化页面失败，请检查浏览器弹窗设置')
      return
    }

    ElMessage.success('已发送至 SECS SML 格式化')
  } catch {
    ElMessage.error('发送失败，请稍后重试')
  } finally {
    closeMessageBlockContextMenu()
  }
}

const sendContextMenuMessageBlockToSmlBuilder = () => {
  const block = messageBlockContextMenu.value.block
  if (!block) {
    closeMessageBlockContextMenu()
    return
  }

  const text = getMessageBlockText(block)
  if (!text) {
    closeMessageBlockContextMenu()
    ElMessage.warning('当前消息块为空，无法发送')
    return
  }

  try {
    const transferId = storeSecsSmlTransferText(text)
    const route = router.resolve({
      path: '/tools/sml-builder',
      query: { source: transferId }
    })
    const openedWindow = window.open(route.href, '_blank')

    if (!openedWindow) {
      discardSecsSmlTransferText(transferId)
      ElMessage.error('打开 SECS SML构造器页面失败，请检查浏览器弹窗设置')
      return
    }

    ElMessage.success('已发送至 SECS SML构造器')
  } catch {
    ElMessage.error('发送失败，请稍后重试')
  } finally {
    closeMessageBlockContextMenu()
  }
}

const markContextMenuBlockAsRangeStart = () => {
  const block = messageBlockContextMenu.value.block
  if (!block) {
    closeMessageBlockContextMenu()
    return
  }

  rangeStartBlock.value = block
  updateRangeMarkHighlights()
  closeMessageBlockContextMenu()
  ElMessage.success('已标记区间起始点')
}

const markContextMenuBlockAsRangeEnd = () => {
  const block = messageBlockContextMenu.value.block
  if (!block) {
    closeMessageBlockContextMenu()
    return
  }

  rangeEndBlock.value = block
  updateRangeMarkHighlights()
  closeMessageBlockContextMenu()
  ElMessage.success('已标记区间结束点')
}

function restoreRange(start: LogMessageBlock, end: LogMessageBlock) {
  rangeStartBlock.value = start
  rangeEndBlock.value = end
  updateRangeMarkHighlights()
}

const clearRangeMarkers = (showMessage = false) => {
  rangeStartBlock.value = null
  rangeEndBlock.value = null
  updateRangeMarkHighlights()
  closeMessageBlockContextMenu()

  if (showMessage) {
    ElMessage.success('已清除区间标记')
  }
}

const recordContextMenuMessageBlockToDiff = (side: 'left' | 'right') => {
  const block = messageBlockContextMenu.value.block
  if (!block) {
    closeMessageBlockContextMenu()
    return
  }

  const text = getMessageBlockText(block)
  if (!text) {
    closeMessageBlockContextMenu()
    ElMessage.warning('当前消息块为空，无法记录')
    return
  }

  if (side === 'left') {
    recordedDiffLeftText.value = text
    ElMessage.success('已记录至 Diff-L')
  } else {
    recordedDiffRightText.value = text
    ElMessage.success('已记录至 Diff-R')
  }

  closeMessageBlockContextMenu()
}

const clearRecordedDiffLogs = () => {
  recordedDiffLeftText.value = ''
  recordedDiffRightText.value = ''
}

const sendRecordedLogsToGeneralDiffCompare = () => {
  if (!canSendRecordedLogsToDiff.value) {
    ElMessage.warning('请先分别记录 Diff-L 与 Diff-R')
    return
  }

  try {
    const transferId = storeLogDiffTransferPayload({
      left: recordedDiffLeftText.value,
      right: recordedDiffRightText.value
    })
    const route = router.resolve({
      path: '/tools/general-diff-compare',
      query: { source: transferId }
    })
    const openedWindow = window.open(route.href, '_blank')

    if (!openedWindow) {
      discardLogDiffTransferPayload(transferId)
      ElMessage.error('打开通用差异对比页面失败，请检查浏览器弹窗设置')
      return
    }

    ElMessage.success('已发送至通用差异对比')
  } catch {
    ElMessage.error('发送失败，请稍后重试')
  }
}

const resetMessageBlocks = () => {
  logMessageBlocks.value = []
  clearRangeMarkers()
  clearMessageBlockFlash()
  clearHoveredMessageBlock()
}

const handleLogMouseMove = (event: MouseEvent, view: EditorView) => {
  const lineNumber = getLineNumberFromMouseEvent(event, view)
  if (lineNumber < 1 || lineNumber > view.state.doc.lines) {
    clearHoveredMessageBlock()
    return false
  }

  const line = view.state.doc.line(lineNumber)
  if (!line.text.trim()) {
    clearHoveredMessageBlock()
    return false
  }

  updateHoveredMessageBlock(findHoveredMessageBlock(lineNumber))
  return false
}

const findTimelineItemByBlock = (block: LogMessageBlock) => {
  return filteredTimelineData.value.find(item => item.line >= block.startLine && item.line <= block.endLine) || null
}

const handleLogDoubleClick = (event: MouseEvent, view: EditorView) => {
  const lineNumber = getLineNumberFromMouseEvent(event, view)
  const block = lineNumber > 0 ? findHoveredMessageBlock(lineNumber) : null
  if (!block) {
    return false
  }

  const item = findTimelineItemByBlock(block)
  if (!item) {
    return false
  }

  workspace.value?.show('right')
  void nextTick(() => timelinePanelRef.value?.centerAndFlashItem(item))
  return true
}

const handleLogContextMenu = (event: MouseEvent, view: EditorView) => {
  const lineNumber = getLineNumberFromMouseEvent(event, view)
  const block = lineNumber > 0 ? findHoveredMessageBlock(lineNumber) : null

  if (!block) {
    closeMessageBlockContextMenu()
    return false
  }

  event.preventDefault()
  event.stopPropagation()
  updateHoveredMessageBlock(block)

  const position = getContextMenuPosition(event)
  messageBlockContextMenu.value = {
    visible: true,
    left: position.left,
    top: position.top,
    block,
    selectedText: getSelectedText(view)
  }

  return true
}

const handleDocumentClick = () => {
  closeMessageBlockContextMenu()
}

const handleWindowResize = () => {
  closeMessageBlockContextMenu()
}

const handleWindowKeydown = (event: KeyboardEvent) => {
  if (event.target === document.body) search.keydown(event)
  if (event.key === 'Escape') {
    closeMessageBlockContextMenu()
  }
}

watch(logContent, content => {
  resetMessageBlocks()
  cursorLine.value = 1
  transactions.value = {}
  diagnostics.value = []
  if (!content) files.value = []
})

watch(logFileName, (fileName) => {
  document.title = fileName ? `${fileName} - ${defaultDocumentTitle}` : defaultDocumentTitle
})

watch(businessFilteredTimelineData, () => updateHighlights())

const getRandomDistinctColor = () => {
  const h = Math.floor(Math.random() * 360)
  const s = Math.floor(Math.random() * 40 + 60)
  const l = Math.floor(Math.random() * 20 + 40)

  const c = (1 - Math.abs(2 * l / 100 - 1)) * (s / 100)
  const x = c * (1 - Math.abs((h / 60) % 2 - 1))
  const m = l / 100 - c / 2
  let r = 0, g = 0, b = 0

  if (0 <= h && h < 60) { r = c; g = x; b = 0 }
  else if (60 <= h && h < 120) { r = x; g = c; b = 0 }
  else if (120 <= h && h < 180) { r = 0; g = c; b = x }
  else if (180 <= h && h < 240) { r = 0; g = x; b = c }
  else if (240 <= h && h < 300) { r = x; g = 0; b = c }
  else if (300 <= h && h < 360) { r = c; g = 0; b = x }

  const toHex = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

const parseImportText = (text: string) => {
  const newRules = new Map<string, RuleItem>()
  text.split('\n').forEach(line => {
    const split = line.indexOf('=')
    const ceid = line.slice(0, split).trim()
    const desc = line.slice(split + 1).trim()
    if (split > 0 && ceid && desc) {
      const existing = newRules.get(ceid)
      if (!existing) {
        newRules.set(ceid, {
          dictionaryId: dictionary.value || undefined,
          ceid,
          desc,
          color: getRandomDistinctColor(),
          enabled: true
        })
      } else if (existing.desc !== desc) {
        ElMessage.warning(`发现相同 CEID(${ceid}) 但描述不同的条目，已跳过新条目: ${desc}`)
      }
    }
  })
  return newRules
}

const confirmImport = () => {
  const newRules = parseImportText(importText.value)
  if (!newRules.size) return ElMessage.warning('请按每行 CEID=描述 的格式输入事件')
  const current = new Map(rulesList.value.filter(rule => (rule.dictionaryId ?? '') === dictionary.value)
    .map(rule => [rule.ceid, rule]))
  let added = 0
  newRules.forEach(nr => {
    const existing = current.get(nr.ceid)
    if (!existing) {
      rulesList.value.push(nr)
      added++
    } else if (existing.desc !== nr.desc) {
      ElMessage.warning(`无法导入 CEID(${nr.ceid})：规则已存在且描述冲突 -> 原:${existing.desc} / 新:${nr.desc}`)
    }
  })
  ElMessage.success(`成功导入 ${added} 条新规则`)
  importDialogVisible.value = false
  importText.value = ''

  if (added && logContent.value) {
    applyRulesAndParse()
  }
}

const removeRule = (rule: RuleItem) => {
  rulesList.value = rulesList.value.filter(item => item !== rule)
  applyRulesAndParse()
}

const sxfyDialogVisible = ref(false)
const isSxFyEdit = ref(false)
const sxfyForm = ref<SxFyRuleItem>({ id: '', s: 1, f: 1, color: '#10b981', enabled: true, keyPos: '', desc: '' })

const openSxFyDialog = (rule?: SxFyRuleItem) => {
    if (rule) {
        isSxFyEdit.value = true
        sxfyForm.value = { ...rule }
    } else {
        isSxFyEdit.value = false
        sxfyForm.value = {
            id: Date.now().toString() + Math.random().toString().slice(2,5),
            s: 1,
            f: 1,
            color: predefineColors.value[sxfyList.value.length % predefineColors.value.length] || '#f97316',
            enabled: true,
            keyPos: '',
            desc: ''
        }
    }
    sxfyDialogVisible.value = true
}

const saveSxFyRule = (formValue: SxFyRuleItem) => {
  const nextForm = { ...formValue }
  if (nextForm.keyPos) nextForm.keyPos = nextForm.keyPos.trim()

  if (nextForm.keyPos) {
    try {
      parsePath(nextForm.keyPos)
    } catch (error) {
      ElMessage.warning(getErrorMessage(error))
      return
    }
  }
  const exists = sxfyList.value.find(r => r.s === nextForm.s && r.f === nextForm.f && r.keyPos === nextForm.keyPos && r.id !== nextForm.id)
    if (exists) {
        ElMessage.warning('该 SxFy 规则及对应关键值位置已存在，请勿重复添加')
        return
    }

    if (isSxFyEdit.value) {
    const idx = sxfyList.value.findIndex(r => r.id === nextForm.id)
        if (idx !== -1) {
      sxfyList.value.splice(idx, 1, nextForm)
        }
    } else {
    sxfyList.value.push(nextForm)
    }
    sxfyDialogVisible.value = false
    if (logContent.value) {
        applyRulesAndParse()
    }
}

const removeSxFyRule = (index: number) => {
  sxfyList.value.splice(index, 1)
  if (logContent.value) {
      applyRulesAndParse()
  } else {
      updateHighlights()
  }
}

const updateHighlights = () => {
  if (!viewRef.value) return

  if (businessFilteredTimelineData.value.length === 0 || highlightDisabled.value) {
    viewRef.value.dispatch({
      effects: highlightCompartment.reconfigure(EditorView.decorations.of(Decoration.none))
    })
    return
  }

  const doc = viewRef.value.state.doc
  viewRef.value.dispatch({
    effects: highlightCompartment.reconfigure(EditorView.decorations.of(getHighlightExtension(businessFilteredTimelineData.value, doc)))
  })
}

const downloadBlobFile = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

const downloadTextFile = (content: string, fileName: string) => {
  downloadBlobFile(new Blob([content], { type: 'text/plain;charset=utf-8' }), fileName)
}

const exportMarkedRangeLogs = async () => {
  if (rangeExportHashing.value) {
    return
  }

  const currentLogContent = logContent.value
  const currentStartBlock = rangeStartBlock.value
  const currentEndBlock = rangeEndBlock.value

  if (!currentLogContent || !currentStartBlock || !currentEndBlock) {
    ElMessage.warning('请先标记区间起始点和区间结束点')
    return
  }

  if (currentStartBlock.startLine > currentEndBlock.endLine) {
    ElMessage.warning('区间起始点不能晚于区间结束点')
    return
  }

  if (!logDate.value) {
    ElMessage.warning('无法从首个日志文件名中提取日志日期，请检查文件名')
    return
  }

  const lines = splitLogLines(currentLogContent)
  const exportLines = lines.slice(currentStartBlock.startLine - 1, currentEndBlock.endLine)
  if (!exportLines.length) {
    ElMessage.warning('标记区间没有可导出的日志')
    return
  }

  const exportContent = `${exportLines.join('\n')}\n`
  const hashRequestVersion = ++rangeExportHashRequestVersion
  rangeExportHashing.value = true

  try {
    const contentHash = await createRangeExportContentHash(exportContent)
    if (hashRequestVersion !== rangeExportHashRequestVersion) {
      return
    }

    rangeExportStartLine.value = currentStartBlock.startLine
    rangeExportEndLine.value = currentEndBlock.endLine
    rangeExportContent.value = exportContent
    rangeExportContentHash.value = contentHash
    rangeExportDialogVisible.value = true
  } catch (error: unknown) {
    if (hashRequestVersion === rangeExportHashRequestVersion) {
      ElMessage.error(`生成内容哈希失败: ${getErrorMessage(error)}`)
    }
  } finally {
    if (hashRequestVersion === rangeExportHashRequestVersion) {
      rangeExportHashing.value = false
    }
  }
}

const saveSources = (sources: CeidExtractor[], rules: RuleItem[]) => {
  ceidExtractors.value = sources
  rulesList.value = rules
  if (!sources.some(source => source.id === dictionary.value)) dictionary.value = ''
  applyRulesAndParse()
}

const confirmRangeExport = ({ machineId, batchId }: { machineId: string, batchId: string }) => {
  if (!rangeExportContent.value || !logDate.value || !rangeExportContentHash.value) {
    ElMessage.warning('导出信息已失效，请重新选择导出区间')
    rangeExportDialogVisible.value = false
    return
  }

  const fileName = buildRangeExportFileName({
    machineId,
    batchId,
    startLine: rangeExportStartLine.value,
    endLine: rangeExportEndLine.value,
    logDate: logDate.value,
    contentHash: rangeExportContentHash.value
  })
  const savedSettings = saveRangeExportMachineSettings(machineId, rangeExportMachineOptions.value)
  rangeExportMachineOptions.value = savedSettings.machineIds

  downloadTextFile(rangeExportContent.value, fileName)
  rangeExportDialogVisible.value = false
  ElMessage.success(`已导出第 ${rangeExportStartLine.value.toLocaleString()} 行至第 ${rangeExportEndLine.value.toLocaleString()} 行`)
}

const removeRangeExportMachineOption = (machineId: string) => {
  const savedSettings = deleteRangeExportMachineOption(machineId, rangeExportMachineOptions.value)
  rangeExportMachineOptions.value = savedSettings.machineIds
}

const getExportCandidateTimelineItems = () => {
  if (!logContent.value) {
    ElMessage.warning('请先加载日志文件')
    return null
  }

  if (!businessFilteredTimelineData.value.length) {
    ElMessage.warning('当前没有可导出的命中记录')
    return null
  }

  if (exportSelectedOnly.value && !checkedFilteredTimelineData.value.length) {
    ElMessage.warning('当前没有已勾选的命中记录')
    return null
  }

  return exportTimelineItems.value
}

const prepareMatchedExport = async (kind: MatchedExportKind) => {
  const exportItems = getExportCandidateTimelineItems()
  if (!logContent.value || !exportItems) {
    return
  }

  const exportedBlocks = buildExportedMatchedBlocks(logContent.value, exportItems, exportKeepTimeLine.value, logMessageBlocks.value)

  if (!exportedBlocks.length) {
    ElMessage.warning('未能根据命中记录定位到完整报文')
    return
  }

  const exportContent = `${exportedBlocks.map(block => block.text).join('\n\n')}\n`
  const requestVersion = ++matchedExportHashRequestVersion
  matchedExportHashing.value = true

  try {
    const contentHash = await createRangeExportContentHash(exportContent)
    if (requestVersion !== matchedExportHashRequestVersion) {
      return
    }

    matchedExportKind.value = kind
    matchedExportBlocks.value = exportedBlocks
    matchedExportContent.value = exportContent
    matchedExportContentHash.value = contentHash
    matchedExportDialogVisible.value = true
  } catch (error: unknown) {
    ElMessage.error(`生成导出文件信息失败: ${getErrorMessage(error)}`)
  } finally {
    if (requestVersion === matchedExportHashRequestVersion) {
      matchedExportHashing.value = false
    }
  }
}

const exportMatchedLogs = () => {
  void prepareMatchedExport('logs')
}

const exportMatchedCommandSet = () => {
  void prepareMatchedExport('command-set')
}

const confirmMatchedExport = async ({ machineId, batchId }: { machineId: string, batchId: string }) => {
  if (!matchedExportContent.value || !matchedExportBlocks.value.length || !matchedExportContentHash.value) {
    ElMessage.warning('导出信息已失效，请重新选择命中报文')
    matchedExportDialogVisible.value = false
    return
  }

  const isCommandSet = matchedExportKind.value === 'command-set'
  const fileName = buildStructuredExportFileName({
    machineId,
    batchId,
    fallbackSegment: isCommandSet ? 'timeline-command-set' : 'timeline-hits',
    logDate: logDate.value,
    contentHash: matchedExportContentHash.value,
    extension: isCommandSet ? 'zip' : 'log'
  })
  const savedSettings = saveRangeExportMachineSettings(machineId, rangeExportMachineOptions.value)
  rangeExportMachineOptions.value = savedSettings.machineIds

  if (!isCommandSet) {
    downloadTextFile(matchedExportContent.value, fileName)
    matchedExportDialogVisible.value = false
    ElMessage.success(`已导出 ${matchedExportBlocks.value.length} 条去重后的完整报文`)
    return
  }

  const zip = new JSZip()
  const nameCounter = new Map<string, number>()
  matchedExportBlocks.value.forEach(block => {
    const baseName = buildCommandFileBaseName(block)
    const commandFileName = buildUniqueFileName(baseName, nameCounter)
    zip.file(commandFileName, `${block.text}\n`)
  })

  try {
    const zipBlob = await zip.generateAsync({ type: 'blob' })
    downloadBlobFile(zipBlob, fileName)
    matchedExportDialogVisible.value = false
    ElMessage.success(`已导出 ${matchedExportBlocks.value.length} 条报文集报文压缩包`)
  } catch (error: unknown) {
    ElMessage.error(`导出报文集失败: ${getErrorMessage(error)}`)
  }
}

// Scrollbar calculations
const getScrollMarkerTop = (line: number) => {
  const total = editorTotalLines.value || 1
  if (total <= 1) return '0%'
  // Map 1-indexed line to 0-based ratio
  const ratio = Math.max(0, line - 1) / total
  // Prevent bottom marker from bleeding out by shifting it upwards proportionally
  return `calc(${ratio * 100}% - ${ratio * 3}px)`
}

const getErrorMessage = (error: unknown) => {
  return error instanceof Error ? error.message : '未知错误'
}

// Handle Editor scroll geometries natively
const syncScrollGeometry = (view: EditorView) => {
  const scrollDOM = view.scrollDOM
  const offset = scrollDOM.offsetHeight - scrollDOM.clientHeight
  if (scrollInfo.value.bottomOffset !== offset) {
     scrollInfo.value.bottomOffset = offset
  }
}

// CodeMirror Extensions Setup
const highlightCompartment = new Compartment()
const hoverBlockCompartment = new Compartment()
const rangeMarkCompartment = new Compartment()
const flashBlockCompartment = new Compartment()
const baseTheme = EditorView.theme({
  ".cm-scroller": {
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace !important',
    fontSize: '12px'
  },
  ".cm-log-hover-block": {
    backgroundColor: 'var(--el-color-primary-light-9) !important',
    backgroundImage: 'linear-gradient(to right, var(--el-color-primary) 3px, transparent 3px)',
    position: 'relative'
  },
  // 缩放时相邻行可能落在小数像素上。只在报文内部衔接背景，保留文件分界的伪元素。
  ".cm-log-hover-block + .cm-log-hover-block:not(.cm-file-boundary)::before": {
    content: '""',
    position: 'absolute',
    inset: '-1px 0 auto',
    height: '2px',
    background: 'inherit',
    boxShadow: 'inherit',
    pointerEvents: 'none'
  },
  ".cm-selectionLayer": {
    zIndex: '100 !important',
    pointerEvents: 'none'
  },
  "&.cm-focused .cm-selectionBackground": {
    backgroundColor: 'color-mix(in srgb, var(--el-color-primary) 42%, transparent) !important'
  },
  ".cm-log-flash-block": {
    animation: 'log-message-block-flash 0.55s ease-in-out 3'
  },
  "@keyframes log-message-block-flash": {
    "0%, 100%": {
      backgroundColor: 'var(--el-color-primary-light-9)'
    },
    "50%": {
      backgroundColor: 'var(--el-color-primary-light-8)',
      boxShadow: 'inset 3px 0 0 var(--el-color-primary-dark-2)'
    }
  },
  ".cm-log-range-start": {
    boxShadow: 'inset 4px 0 0 #10b981'
  },
  ".cm-log-range-end": {
    boxShadow: 'inset 4px 0 0 #ef4444'
  },
  ".cm-log-range-start.cm-log-range-end": {
    boxShadow: 'inset 4px 0 0 #10b981, inset 8px 0 0 #ef4444'
  }
})

// Dynamic line decorations builder
const getHighlightExtension = (timeline: typeof timelineData.value, doc: Text) => {
  const builder: Array<Range<Decoration>> = []
  timeline.forEach(item => {
    if (item.line <= doc.lines) {
      const lineData = doc.line(item.line)
      const color = getMarkerColor(item)

      const LineHighlight = Decoration.line({
        attributes: { style: `background-color: ${color}25 !important` } // 25 is hex for slight transparency
      })
      builder.push(LineHighlight.range(lineData.from, lineData.from))
    }
  })

  builder.sort((a, b) => a.from - b.from)
  const uniqueBuilder = builder.filter((item, pos, ary) => {
    const previous = ary[pos - 1]
    return !previous || item.from !== previous.from
  })
  return Decoration.set(uniqueBuilder, true)
}

const extensions = [
  search.extension,
  baseTheme,
  lineNumbers(),
  EditorState.readOnly.of(true),
  EditorView.decorations.compute(['doc'], state => fileBoundaries(state.doc, files.value)),
  highlightCompartment.of(EditorView.decorations.of(Decoration.none)),
  hoverBlockCompartment.of(EditorView.decorations.of(Decoration.none)),
  rangeMarkCompartment.of(EditorView.decorations.of(Decoration.none)),
  flashBlockCompartment.of(EditorView.decorations.of(Decoration.none)),
  EditorView.updateListener.of((update) => {
    if (update.selectionSet || update.docChanged) {
      cursorLine.value = update.state.doc.lineAt(update.state.selection.main.head).number
    }
    if (update.geometryChanged || update.docChanged) {
       editorTotalLines.value = update.view.state.doc.lines
       syncScrollGeometry(update.view)
    }
  }),
  EditorView.domEventHandlers({
    mousemove(event, view) {
      return handleLogMouseMove(event, view)
    },
    dblclick(event, view) {
      return handleLogDoubleClick(event, view)
    },
    contextmenu(event, view) {
      return handleLogContextMenu(event, view)
    },
    mouseleave() {
      if (!messageBlockContextMenu.value.visible) {
        clearHoveredMessageBlock()
      }
      return false
    }
  })
]

const handleReady = (payload: { view: EditorView }) => {
  viewRef.value = payload.view
  if (payload.view && payload.view.state) {
    editorTotalLines.value = payload.view.state.doc.lines
    syncScrollGeometry(payload.view)
    updateHighlights()
    updateRangeMarkHighlights()
  }
}

// 右键选中时编辑器也会自动滚动，只在主动滚轮操作时关闭刚打开的菜单。
const handleLogWheel = () => {
  closeMessageBlockContextMenu()
  clearHoveredMessageBlock()
}

const triggerUpload = () => {
  fileInput.value?.click()
}

const hasDraggedFiles = (event: DragEvent) => {
  return Array.from(event.dataTransfer?.types || []).includes('Files')
}

const resetDragImportState = () => {
  logFileDragDepth = 0
  isDraggingLogFiles.value = false
}

const resetLogImportState = () => {
  filters.value = emptyFilters()
  parseRequestVersion += 1
  cancelAnalysis?.()
  logDocument.value = null
  logContent.value = null
  logFileName.value = ''
  logDate.value = ''
  resetRangeExportState()
  timelineData.value = []
  selectedTimelineItemKeys.value = []
  lastSelectedTimelineItemKey.value = null
  clearRecordedDiffLogs()

  if (viewRef.value) {
    viewRef.value.dispatch({
      effects: highlightCompartment.reconfigure(EditorView.decorations.of(Decoration.none))
    })
  }
}

const importLogFiles = (incoming: File[]) => {
  if (incoming.length === 0) {
    return
  }

  if (loading.value) {
    ElMessage.warning('正在解析日志文件，请稍候')
    return
  }

  resetLogImportState()
  const version = parseRequestVersion
  const size = incoming.reduce((sum, file) => sum + file.size, 0) / 1024 / 1024
  loadingText.value = '正在读取 ' + incoming.length + ' 个文件 · ' + size.toFixed(1) + ' MiB'
  loading.value = true

  // 先显示读取提示，再开始处理文件。
  setTimeout(async () => {
    if (version !== parseRequestVersion) return
    try {
      const { mergedText, sources, fileCount, firstFileName, firstFileDate } = await readAndMergeLogFiles(incoming)
      if (version !== parseRequestVersion) return
      if (!mergedText) {
        loading.value = false
        ElMessage.warning('日志文件内容为空')
        return
      }
      loadingText.value = '正在准备日志视图 · ' + size.toFixed(1) + ' MiB'
      const doc = await buildLogDocument(mergedText, () => version !== parseRequestVersion)
      if (!doc || version !== parseRequestVersion) return
      files.value = sources
      logDocument.value = doc
      logContent.value = mergedText
      logFileName.value = firstFileName
      logDate.value = firstFileDate

      if (fileCount > 1) {
        ElMessage.success(`已按文件名顺序加载并拼接 ${fileCount} 个日志文件`)
      } else {
        ElMessage.success('日志文件加载完成')
      }

      applyRulesAndParse()
    } catch (err: unknown) {
      if (version !== parseRequestVersion) return
      ElMessage.error('读取文件失败: ' + getErrorMessage(err))
      loading.value = false
    }
  }, 50)
}

const handlePageDragEnter = (event: DragEvent) => {
  if (!hasDraggedFiles(event)) {
    return
  }

  event.preventDefault()
  closeMessageBlockContextMenu()
  logFileDragDepth += 1
  isDraggingLogFiles.value = true
}

const handlePageDragOver = (event: DragEvent) => {
  if (!hasDraggedFiles(event)) {
    return
  }

  event.preventDefault()

  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = loading.value ? 'none' : 'copy'
  }
}

const handlePageDragLeave = (event: DragEvent) => {
  if (!hasDraggedFiles(event)) {
    return
  }

  event.preventDefault()
  logFileDragDepth = Math.max(0, logFileDragDepth - 1)

  if (logFileDragDepth === 0) {
    isDraggingLogFiles.value = false
  }
}

const handlePageDrop = (event: DragEvent) => {
  if (!hasDraggedFiles(event)) {
    return
  }

  event.preventDefault()
  resetDragImportState()

  const files = Array.from(event.dataTransfer?.files || [])
  if (!files.length) {
    ElMessage.warning('未检测到可导入的日志文件')
    return
  }

  importLogFiles(files)
}

const applyPagePadding = () => {
  const nextMainElement = pageRoot.value?.closest('.el-main')
  if (!(nextMainElement instanceof HTMLElement)) {
    return
  }

  mainContentElement = nextMainElement
  previousMainPadding = nextMainElement.style.padding
  previousMainPaddingVariable = nextMainElement.style.getPropertyValue('--el-main-padding')

  nextMainElement.style.padding = '10px'
  nextMainElement.style.setProperty('--el-main-padding', '10px')
}

const restorePagePadding = () => {
  if (!mainContentElement) {
    return
  }

  mainContentElement.style.padding = previousMainPadding

  if (previousMainPaddingVariable) {
    mainContentElement.style.setProperty('--el-main-padding', previousMainPaddingVariable)
  } else {
    mainContentElement.style.removeProperty('--el-main-padding')
  }

  mainContentElement = null
}

onMounted(() => {
  applyPagePadding()
  document.addEventListener('click', handleDocumentClick)
  window.addEventListener('resize', handleWindowResize)
  window.addEventListener('keydown', handleWindowKeydown)
})

onUnmounted(() => {
  parseRequestVersion++
  cancelAnalysis?.()
  document.title = defaultDocumentTitle
  document.removeEventListener('click', handleDocumentClick)
  window.removeEventListener('resize', handleWindowResize)
  window.removeEventListener('keydown', handleWindowKeydown)
  clearMessageBlockFlash()
  restorePagePadding()
})

const onFileSelected = async (e: Event) => {
  const files = Array.from((e.target as HTMLInputElement).files || [])
  importLogFiles(files)

  // Reset input so the same file could be selected again.
  if (fileInput.value) {
    fileInput.value.value = ''
  }
}

const triggerJsonImport = () => {
  jsonFileInput.value?.click()
}

const onJsonFileSelected = async (e: Event) => {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    const text = await file.text()
    const data = readRuleConfig(JSON.parse(text))
    filters.value = emptyFilters()
    selectedTimelineItemKeys.value = []
    ceidExtractors.value = data.ceidExtractors
    dictionary.value = ''
    rulesList.value = data.ceidRules
    sxfyList.value = data.sxfyRules
    ElMessage.success('配置导入成功')
    if (logContent.value) applyRulesAndParse()
  } catch (err: unknown) {
    ElMessage.error('读取配置文件失败: ' + getErrorMessage(err))
  }
  if (jsonFileInput.value) jsonFileInput.value.value = ''
}

const exportJsonConfig = async () => {
  if (ruleExportHashing.value) {
    return
  }

  const data = {
    schemaVersion: rulesList.value.some(rule => rule.dictionaryId) ? 3 : 2,
    ceidExtractors: ceidExtractors.value,
    ceidRules: rulesList.value,
    sxfyRules: sxfyList.value
  }

  const exportContent = `${JSON.stringify(data, null, 2)}\n`
  const requestVersion = ++ruleExportHashRequestVersion
  ruleExportHashing.value = true

  try {
    const contentHash = await createRangeExportContentHash(exportContent)
    if (requestVersion !== ruleExportHashRequestVersion) {
      return
    }

    ruleExportContent.value = exportContent
    ruleExportContentHash.value = contentHash
    ruleExportTimestamp.value = createExportTimestamp()
    ruleExportDialogVisible.value = true
  } catch (error: unknown) {
    if (requestVersion === ruleExportHashRequestVersion) {
      ElMessage.error(`生成规则文件信息失败: ${getErrorMessage(error)}`)
    }
  } finally {
    if (requestVersion === ruleExportHashRequestVersion) {
      ruleExportHashing.value = false
    }
  }
}

const confirmRuleExport = ({ machineId }: { machineId: string, batchId: string }) => {
  if (!ruleExportContent.value || !ruleExportContentHash.value || !ruleExportTimestamp.value) {
    ElMessage.warning('导出信息已失效，请重新导出规则')
    ruleExportDialogVisible.value = false
    return
  }

  const fileName = buildStructuredExportFileName({
    machineId,
    batchId: '',
    fallbackSegment: 'secs-log-rules',
    logDate: ruleExportTimestamp.value,
    contentHash: ruleExportContentHash.value,
    extension: 'json'
  })
  const savedSettings = saveRangeExportMachineSettings(machineId, rangeExportMachineOptions.value)
  rangeExportMachineOptions.value = savedSettings.machineIds

  downloadBlobFile(
    new Blob([ruleExportContent.value], { type: 'application/json;charset=utf-8' }),
    fileName
  )
  ruleExportDialogVisible.value = false
  ElMessage.success('配置导出成功')
}

const clearAllData = () => {
  ElMessageBox.confirm('确定要清空所有规则和日志数据吗？', '警告', {
    confirmButtonText: '确定',
    cancelButtonText: '取消',
    type: 'warning'
  }).then(() => {
    parseRequestVersion += 1
    cancelAnalysis?.()
    loading.value = false
    logDocument.value = null
    ceidExtractors.value = legacyExtractors()
    dictionary.value = ''
    rulesList.value = []
    sxfyList.value = [
      { id: 'default-s2f41', s: 2, f: 41, keyPos: '[0][0]', color: '#f97316', enabled: true, desc: 'RCMD' },
      { id: 'default-s7f20', s: 7, f: 20, keyPos: '', color: '#8b5cf6', enabled: true, desc: 'RecipeList' }
    ]
    logContent.value = null
    logFileName.value = ''
    logDate.value = ''
    resetRangeExportState()
    timelineData.value = []
    selectedTimelineItemKeys.value = []
    lastSelectedTimelineItemKey.value = null
    exportSelectedOnly.value = false
    filters.value = emptyFilters()
    clearRecordedDiffLogs()
    clearRangeMarkers()
    clearMessageBlockFlash()
    if (fileInput.value) fileInput.value.value = ''
    if (viewRef.value) {
      viewRef.value.dispatch({
        effects: highlightCompartment.reconfigure(EditorView.decorations.of(Decoration.none))
      })
    }
    ElMessage.success('已清空所有数据')
  }).catch(() => {})
}

const applyRulesAndParse = () => {
  if (!logContent.value) return
  const currentLogContent = logContent.value
  const requestVersion = ++parseRequestVersion
  cancelAnalysis?.()
  const lines = logDocument.value?.lines ?? 0
  loadingText.value = '正在解析 ' + lines.toLocaleString() + ' 行日志' + (lines >= 500000 ? '，大文件可能需要较长时间' : '…')
  loading.value = true

  setTimeout(async () => {
    if (requestVersion !== parseRequestVersion) return
    try {
      const response = await runLogTimelineWorker(createParseWorkerRequest(currentLogContent))

      if (requestVersion !== parseRequestVersion) {
        return
      }

      logMessageBlocks.value = response.blocks
      transactions.value = response.transactions
      diagnostics.value = response.diagnostics
      timelineData.value = response.timeline
      const errorCount = response.diagnostics.filter(diagnostic => diagnostic.severity === 'error').length
      if (response.diagnostics.length) {
        ElMessage.warning(
          `已分析 ${response.messageCount.toLocaleString()} 条消息，${response.diagnostics.length.toLocaleString()} 项 SML 诊断（${errorCount.toLocaleString()} 项错误）`
        )
      }
      const selected = selectedTimelineItemKeySet.value
      if (selected.size) {
        const retained: string[] = []
        for (const item of response.timeline) {
          const key = getTimelineItemKey(item)
          if (selected.has(key)) retained.push(key)
        }
        selectedTimelineItemKeys.value = retained
      }
      lastSelectedTimelineItemKey.value = null

      if (viewRef.value) {
        editorTotalLines.value = viewRef.value.state.doc.lines
        syncScrollGeometry(viewRef.value)
      }
    } catch (err: unknown) {
      if (requestVersion === parseRequestVersion) {
        ElMessage.error('分析过程中出错: ' + getErrorMessage(err))
      }
    } finally {
      if (requestVersion === parseRequestVersion) {
        loading.value = false
      }
    }
  }, 0)
}

const jumpToLine = async (lineNumber: number, column = 1) => {
  workspace.value?.show('log')
  await nextTick()
  if (viewRef.value && lineNumber > 0) {
    const doc = viewRef.value.state.doc
    if (lineNumber <= doc.lines) {
      const lineData = doc.line(lineNumber)
      const anchor = Math.min(lineData.to, lineData.from + Math.max(0, column - 1))
      viewRef.value.dispatch({
        selection: { anchor },
        effects: EditorView.scrollIntoView(anchor, { y: 'center' })
      })
    }
  }
}

const flashMessageBlockByLine = (lineNumber: number) => {
  triggerMessageBlockFlash(findHoveredMessageBlock(lineNumber))
}
</script>

<style scoped>
.file-entry { text-align: left; width: 100%; padding: 10px; cursor: pointer; border-bottom: 1px solid var(--el-border-color-lighter); }
.file-entry:hover, .file-entry[aria-current=true] { background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
.file-entry:disabled { opacity: .6; cursor: default; }
:deep(.log-match) { background: #fde68a; color: #422006; border-radius: 2px; }
:deep(.log-match-current) { background: #fdba74; outline: 2px solid #ea580c; }
:deep(.cm-file-boundary) { position: relative; }
:deep(.cm-file-boundary::before) {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  height: 1px;
  background: var(--el-color-danger);
  pointer-events: none;
}
:deep(.cm-file-boundary::after) {
  content: attr(data-boundary);
  display: inline-block;
  vertical-align: middle;
  padding: 0 6px;
  margin-left: 16px;
  color: var(--el-color-danger);
  background: var(--el-color-danger-light-9);
  font-size: 11px;
  line-height: 14px;
  border-radius: 3px;
  max-width: min(50%, 46ch);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  user-select: none;
  pointer-events: none;
}
.custom-textarea :deep(.el-textarea__inner) {
  padding: 0.5rem;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
  font-size: 0.875rem;
}

/* 覆盖滚动条样式，移除上下箭头带来的高度偏移，并使其呈现平滑的层叠状，从而修复高亮标记的视觉错位 */
:deep(.cm-scroller::-webkit-scrollbar) {
  width: 14px;
  height: 14px;
  background-color: transparent;
}
:deep(.cm-scroller::-webkit-scrollbar-track) {
  background-color: transparent;
}
:deep(.cm-scroller::-webkit-scrollbar-thumb) {
  background-color: var(--el-text-color-placeholder);
  border: 4px solid transparent;
  background-clip: padding-box;
  border-radius: 9999px;
}
:deep(.cm-scroller::-webkit-scrollbar-thumb:hover) {
  background-color: var(--el-text-color-secondary);
}
:deep(.cm-scroller::-webkit-scrollbar-corner) {
  background-color: transparent;
}

.log-drop-overlay {
  position: absolute;
  inset: 0;
  z-index: 2500;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px dashed var(--el-color-primary);
  border-radius: 10px;
  background: color-mix(in srgb, var(--el-color-primary-light-9) 78%, transparent);
  pointer-events: none;
}

.log-drop-overlay__panel {
  padding: 14px 18px;
  border: 1px solid var(--el-color-primary-light-5);
  border-radius: 8px;
  background: var(--el-bg-color);
  color: var(--el-color-primary);
  font-size: 14px;
  font-weight: 600;
  box-shadow: 0 14px 34px rgba(15, 23, 42, 0.14);
}

.log-range-export-button {
  position: absolute;
  right: 18px;
  bottom: 18px;
  z-index: 30;
  width: 44px;
  height: 44px;
  border-radius: 9999px;
  box-shadow: 0 16px 36px rgba(15, 23, 42, 0.24), 0 4px 10px rgba(37, 99, 235, 0.28);
}

</style>
