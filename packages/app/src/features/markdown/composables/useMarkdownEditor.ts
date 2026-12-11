import type { ComputedRef, DeepReadonly, ShallowRef } from 'vue'

import { computed, onUnmounted, readonly, shallowRef } from 'vue'

import type { Theme, ViewMode } from '@/types/editor'

import { useTheme } from '@/composables/useTheme'

import type { EditorStats, Example, MarkdownSourceMapEntry } from '../types'

import { renderPreview } from '../rendered-document'
import { DEFAULT_EXAMPLE_INDEX, EXAMPLES } from './examples'

interface UseMarkdownEditorOptions {
  initialContent?: string
  initialViewMode?: ViewMode
}

interface UseMarkdownEditorReturn {
  clearContent: () => void
  content: DeepReadonly<ShallowRef<string>>
  copyContent: () => Promise<void>
  isCopied: DeepReadonly<ShallowRef<boolean>>
  loadExample: (example: Example) => void
  renderedHtml: ComputedRef<string>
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
  const renderedMarkdown = computed(() => renderPreview({ content: _content.value }))
  const renderedHtml = computed(() => renderedMarkdown.value.bodyHtml)
  const sourceMap = computed(() => renderedMarkdown.value.sourceMap)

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
  function setViewMode(mode: ViewMode): void {
    _viewMode.value = mode
  }

  function updateContent(value: string): void {
    _content.value = value
  }

  function clearContent(): void {
    if (_content.value && !confirm('Clear the editor?')) return
    _content.value = ''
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
    _content.value = example.content.trim()
  }

  return {
    clearContent,
    content: readonly(_content),
    copyContent,
    isCopied: readonly(_isCopied),
    loadExample,
    renderedHtml,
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
