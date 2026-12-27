import { computed, nextTick, reactive, ref, shallowRef, watch, type Ref } from 'vue'
import { StateEffect, type Range } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin } from '@codemirror/view'
import { emptyResult, firstVisibleHit, hitAt, type SearchRequest, type SearchResult } from './search'
import type { LogMessageBlock, TimelineItem } from './types'

export function useLogSearch(
  view: Ref<EditorView | undefined>,
  content: Ref<string | null>,
  blocks: Ref<LogMessageBlock[]>,
  filtered: Ref<TimelineItem[]>
) {
  const open = ref(false)
  const options = reactive({ query: '', matchCase: false, wholeWord: false, regex: false })
  const limited = ref(false)
  const linked = ref(false)
  const busy = ref(false)
  const error = ref('')
  const result = shallowRef(emptyResult())
  const current = ref(0)
  const refresh = StateEffect.define<null>()
  const input = ref<HTMLInputElement>()
  const active = computed(() => open.value && !!options.query)

  // 拖高分析面板时，仅跟随此前可见的当前命中，不打断用户在别处阅读或选择文本。
  watch([active, view], ([searching, editor], _, cleanup) => {
    if (!searching || !editor) return
    const scroller = editor.scrollDOM
    let height = scroller.clientHeight
    const observer = new ResizeObserver(() => {
      const previous = height
      height = scroller.clientHeight
      if (!height || height >= previous || !result.value.count) return
      const { from } = hitAt(result.value, current.value)
      const selection = editor.state.selection.main
      if (!selection.empty || selection.head !== from) return
      const pos = editor.coordsAtPos(from)
      if (!pos) return
      const top = scroller.getBoundingClientRect().top
      if (pos.top < top + previous && pos.bottom > top + height) {
        editor.dispatch({ effects: EditorView.scrollIntoView(from) })
      }
    })
    observer.observe(scroller)
    cleanup(() => observer.disconnect())
  })

  function decorations(editor: EditorView) {
    const marks: Range<Decoration>[] = []
    const matches = result.value
    for (const range of editor.visibleRanges) {
      for (let i = firstVisibleHit(matches, range.from); i < matches.count; i++) {
        const { from, to } = hitAt(matches, i)
        if (from >= range.to) break
        const style = i === current.value ? 'log-match log-match-current' : 'log-match'
        marks.push(Decoration.mark({ class: style }).range(Math.max(from, range.from), Math.min(to, range.to)))
      }
    }
    return Decoration.set(marks)
  }

  const extension = ViewPlugin.define(editor => ({
    marks: decorations(editor),
    update(update) {
      if (update.viewportChanged || update.docChanged ||
          update.transactions.some(tr => tr.effects.some(effect => effect.is(refresh)))) {
        this.marks = decorations(editor)
      }
    }
  }), { decorations: plugin => plugin.marks })

  function move(delta: number) {
    const editor = view.value
    const matches = result.value
    if (!editor || !matches.count) return
    current.value = (current.value + delta + matches.count) % matches.count
    const hit = hitAt(matches, current.value)
    editor.dispatch({
      selection: { anchor: hit.from },
      effects: [refresh.of(null), EditorView.scrollIntoView(hit.from, { y: 'center' })]
    })
  }

  function show() {
    const editor = view.value
    if (!editor || !content.value) return
    const selection = editor.state.selection.main
    if (!selection.empty && selection.to - selection.from < 2048) {
      const text = editor.state.sliceDoc(selection.from, selection.to)
      if (!text.includes('\n')) options.query = text
    }
    open.value = true
    nextTick(() => {
      input.value?.focus()
      input.value?.select()
    })
  }

  function close() {
    open.value = false
    linked.value = false
    view.value?.focus()
  }

  function keydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.isComposing) return
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f' && content.value) {
      event.preventDefault()
      event.stopPropagation()
      show()
    } else if (open.value && event.key === 'F3') {
      event.preventDefault()
      move(event.shiftKey ? -1 : 1)
    } else if (open.value && event.key === 'Escape' &&
        event.target instanceof Element && event.target.closest('.log-search, .cm-editor')) {
      event.preventDefault()
      event.stopPropagation()
      close()
    }
  }

  watch(content, () => {
    open.value = limited.value = linked.value = false
    options.query = ''
    result.value = emptyResult()
  })
  const scopeItems = computed(() => limited.value ? filtered.value : null)
  watch([open, () => ({ ...options }), scopeItems, blocks, content], (_, __, cleanup) => {
    current.value = 0
    result.value = emptyResult()
    error.value = ''
    busy.value = false
    if (content.value && view.value?.dom.isConnected) view.value.dispatch({ effects: refresh.of(null) })
    if (!active.value || !content.value) {
      linked.value = false
      return
    }
    busy.value = true
    let worker: Worker | undefined
    let cancelled = false
    function stop() {
      cancelled = true
      worker?.terminate()
      window.clearTimeout(timer)
    }
    const timer = window.setTimeout(() => {
      try {
        worker = new Worker(new URL('./search.worker.ts', import.meta.url), { type: 'module' })
        worker.onmessage = ({ data }: MessageEvent<SearchResult | { error: string }>) => {
          if (cancelled) return
          stop()
          busy.value = false
          if ('error' in data) {
            error.value = data.error
            return
          }
          result.value = data
          move(0)
        }
        worker.onerror = () => {
          if (cancelled) return
          stop()
          busy.value = false
          error.value = '搜索失败，请缩小范围后重试'
        }
        const lines = new Uint32Array(blocks.value.length * 2)
        blocks.value.forEach((block, i) => {
          lines[2 * i] = block.startLine
          lines[2 * i + 1] = block.endLine
        })
        const request: SearchRequest = { text: content.value!, lines, ...options }
        if (scopeItems.value) {
          const scope = new Uint8Array(blocks.value.length)
          for (const item of scopeItems.value) {
            if (item.messageId != null) scope[item.messageId] = 1
          }
          request.scope = scope
        }
        worker.postMessage(request, [lines.buffer])
      } catch (cause) {
        stop()
        busy.value = false
        error.value = (cause as Error).message
      }
    }, 160)
    cleanup(stop)
  }, { deep: false })

  return { extension, input, options, open, limited, linked, busy, error, result, current, active, show, close, move, keydown }
}

export type LogSearch = ReturnType<typeof useLogSearch>
