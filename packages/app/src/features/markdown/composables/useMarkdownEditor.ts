import type { ComputedRef, DeepReadonly, Ref, ShallowRef } from 'vue'

import { computed, onUnmounted, readonly, shallowRef, watch } from 'vue'

import type { Theme, ViewMode } from '@/types/editor'

import { useTheme } from '@/composables/useTheme'

import type { EditorStats, Example, MarkdownSourceMapEntry } from '../types'

import type { MarkdownRendererFailure } from '../rendered-document'
import { prepareMarkdownRenderers, renderPreview } from '../rendered-document'
import { DEFAULT_EXAMPLE_INDEX, EXAMPLES } from './examples'

interface UseMarkdownEditorOptions {
  initialContent?: string
  initialViewMode?: ViewMode
  renderReady?: Readonly<Ref<boolean>>
}

interface UseMarkdownEditorReturn {
  clearContent: () => void
  content: DeepReadonly<ShallowRef<string>>
  copyContent: () => Promise<void>
  ensureRenderersReady: () => Promise<void>
  isCopied: DeepReadonly<ShallowRef<boolean>>
  loadExample: (example: Example) => void
  renderedHtml: ComputedRef<string>
  rendererError: Readonly<Ref<null | string>>
  setTheme: (theme: Theme) => void
  setViewMode: (mode: ViewMode) => void
  sourceMap: ComputedRef<MarkdownSourceMapEntry[]>
  stats: ComputedRef<EditorStats>
  theme: DeepReadonly<ShallowRef<Theme>>
  toggleTheme: () => void
  updateContent: (value: string) => void
  viewMode: DeepReadonly<ShallowRef<ViewMode>>
}

export function useMarkdownEditor(options: UseMarkdownEditorOptions = {}): UseMarkdownEditorReturn {
  // Use global theme composable for persistence
  const { setTheme, theme, toggleTheme } = useTheme()

  // State
  const defaultExample = EXAMPLES[DEFAULT_EXAMPLE_INDEX]
  const _content = shallowRef(
    options.initialContent ?? (defaultExample ? defaultExample.content.trim() : ''),
  )
  const _viewMode = shallowRef<ViewMode>(options.initialViewMode ?? 'split')
  const _isCopied = shallowRef(false)
  let copyTimeout: ReturnType<typeof setTimeout> | undefined

  onUnmounted(() => {
    if (copyTimeout !== undefined) {
      clearTimeout(copyTimeout)
      copyTimeout = undefined
    }
  })

  // Computed
  const rendererRevision = shallowRef(0)
  const contentRevision = shallowRef(0)
  const rendererError = shallowRef<null | string>(null)
  const renderedMarkdown = computed(() => {
    // Re-render the current content after an optional renderer loads.
    void rendererRevision.value
    return renderPreview({ content: _content.value })
  })
  const renderedHtml = computed(() => renderedMarkdown.value.bodyHtml)
  const sourceMap = computed(() => renderedMarkdown.value.sourceMap)

  async function ensureRenderersReady(): Promise<void> {
    const revision = contentRevision.value
    const { needsHighlight, needsMath } = renderedMarkdown.value
    const { failures, loadedAny } = await prepareMarkdownRenderers({ needsHighlight, needsMath })
    if (revision !== contentRevision.value) return

    if (failures.length === 0) {
      rendererError.value = null
    } else {
      rendererError.value = getRendererError(failures)
      for (const failure of failures) {
        console.error('Failed to load Markdown renderer:', failure.reason)
      }
    }
    if (loadedAny) rendererRevision.value += 1
  }

  watch(
    () =>
      [
        renderedMarkdown.value.needsHighlight,
        renderedMarkdown.value.needsMath,
        options.renderReady?.value ?? true,
        contentRevision.value,
      ] as const,
    ([needsHighlight, needsMath, renderReady]) => {
      if (!needsHighlight && !needsMath) {
        rendererError.value = null
        return
      }
      if (!renderReady) return

      void ensureRenderersReady()
    },
    { immediate: true },
  )

  const stats = computed<EditorStats>(() => {
    const text = _content.value
    const lines = text.split('\n').length
    const words = text.trim() ? text.trim().split(/\s+/).length : 0
    const chars = text.length
    // Count mermaid diagrams
    const mermaidMatches = text.match(/```mermaid[\s\S]*?```/g)
    const diagrams = mermaidMatches ? mermaidMatches.length : 0

    return { chars, diagrams, lines, words }
  })

  // Actions
  function setContent(value: string): void {
    _content.value = value
    contentRevision.value += 1
  }

  function setViewMode(mode: ViewMode): void {
    _viewMode.value = mode
  }

  function updateContent(value: string): void {
    setContent(value)
  }

  function clearContent(): void {
    if (_content.value && !confirm('Clear the editor?')) return
    setContent('')
  }

  async function copyContent(): Promise<void> {
    try {
      await navigator.clipboard.writeText(_content.value)
      _isCopied.value = true
      if (copyTimeout !== undefined) {
        clearTimeout(copyTimeout)
      }
      copyTimeout = setTimeout(() => {
        _isCopied.value = false
        copyTimeout = undefined
      }, 1500)
    } catch (e) {
      console.error('Failed to copy to clipboard:', e)
    }
  }

  function loadExample(example: Example): void {
    setContent(example.content.trim())
  }

  return {
    clearContent,
    content: readonly(_content),
    copyContent,
    ensureRenderersReady,
    isCopied: readonly(_isCopied),
    loadExample,
    renderedHtml,
    rendererError: readonly(rendererError),
    setTheme,
    setViewMode,
    sourceMap,
    stats,
    theme,
    toggleTheme,
    updateContent,
    viewMode: readonly(_viewMode),
  }
}

function getRendererError(failures: MarkdownRendererFailure[]): string {
  const failedHighlight = failures.some((failure) => failure.kind === 'highlight')
  const failedMath = failures.some((failure) => failure.kind === 'math')

  if (failedHighlight && failedMath) {
    return 'Could not load code highlighting or math rendering. Edit the document to try again.'
  }
  if (failedHighlight) {
    return 'Could not load code highlighting. Edit the document to try again.'
  }
  return 'Could not load math rendering. Edit the document to try again.'
}
