<script setup lang="ts">
import { marked, type Token } from 'marked'
import { computed, nextTick, onMounted, onUnmounted, shallowRef, useTemplateRef, watch } from 'vue'

import type { AppWindow } from '@/browser-window'

import type { DiagramPreset } from '../types/diagram'
import { insertTextAtSelection } from '@/utils/insertTextAtSelection'

import { useEditorTextLayout } from '../composables/useEditorTextLayout'
import {
  DEFAULT_EDITOR_DISPLAY_PREFERENCES,
  type EditorDisplayPreferences,
} from '../types/editorDisplayPreferences'

import type { EditorFormattingCommand, EditorFormattingStyle } from './EditorFormattingToolbar.vue'
import type { EditorScrollPayload, EditorWorkspaceFindState } from '../types'
import type { SourceRange } from '../utils/sourceNavigation'

type FindAction =
  | { type: 'close' }
  | { type: 'next' }
  | { type: 'open-replace' }
  | { type: 'open' }
  | { type: 'previous' }
  | { type: 'replace-all' }
  | { type: 'replace-current' }
  | { type: 'set-match-case'; value: boolean }
  | { type: 'set-query'; value: string }
  | { type: 'set-replace-text'; value: string }

import EditorFormattingToolbar from './EditorFormattingToolbar.vue'
import FindReplaceBar from './FindReplaceBar.vue'
import MatchOverlay from './MatchOverlay.vue'

interface Props {
  content: string
  displayPreferences?: Readonly<EditorDisplayPreferences>
  documentPath?: null | string
  findState?: EditorWorkspaceFindState
}

const props = withDefaults(defineProps<Props>(), {
  displayPreferences: () => DEFAULT_EDITOR_DISPLAY_PREFERENCES,
  documentPath: null,
  findState: () => ({
    activeMatchIndex: -1,
    isOpen: false,
    matchCase: false,
    matchCount: 0,
    matches: [],
    query: '',
    replaceText: '',
    showReplace: false,
  }),
})

const emit = defineEmits<{
  'caret-change': [offset: number]
  'find-action': [action: FindAction]
  insertDiagram: []
  scroll: [payload: EditorScrollPayload]
  'update:content': [value: string]
}>()

const editorRef = useTemplateRef<HTMLTextAreaElement>('editor')
const findReplaceBarRef = useTemplateRef<InstanceType<typeof FindReplaceBar>>('findReplaceBar')
const matchOverlayRef = useTemplateRef<InstanceType<typeof MatchOverlay>>('matchOverlay')
const {
  getFirstVisibleSourceOffset,
  getLineAtOffset,
  getLineIndexAtHeight,
  getOffsetBounds,
  lines: sourceLines,
  refresh: refreshTextLayout,
  rememberViewport,
} = useEditorTextLayout({
  content: () => props.content,
  editor: editorRef,
  layout: () => props.displayPreferences,
  mirror: () => matchOverlayRef.value?.contentElement ?? null,
})
const activeLine = computed(() => {
  const line = getLineAtOffset(activeOffset.value)
  return { height: `${line?.height ?? 0}px`, top: `${(line?.top ?? 0) - scrollTop.value}px` }
})
const FLASH_DURATION_MS = 700
const activeOffset = shallowRef(0)
const flashRange = shallowRef<null | SourceRange>(null)
let flashTimeout: ReturnType<typeof setTimeout> | undefined
const textLayoutStyle = computed(() => ({
  '--editor-column-width':
    props.displayPreferences.writingColumn.kind === 'characters'
      ? `calc(${props.displayPreferences.writingColumn.characters}ch + var(--editor-padding-left) + var(--editor-padding-right))`
      : 'none',
  '--editor-font-size': `${props.displayPreferences.fontSizePx}px`,
  '--editor-line-height-ratio': props.displayPreferences.lineHeight,
  '--editor-tab-width': props.displayPreferences.tabWidth,
  '--editor-white-space': props.displayPreferences.wordWrap ? 'pre-wrap' : 'pre',
}))
const isEditorFocused = shallowRef(false)
const isImageDragging = shallowRef(false)
const scrollbarWidth = shallowRef(0)
const scrollTop = shallowRef(0)
const viewportHeight = shallowRef(0)
const gutterLines = computed(() => {
  const height = viewportHeight.value
  if (!height) return { first: 0, lines: sourceLines.value }

  // Keep one extra viewport on each side so scrolling does not expose an empty gutter.
  const first = getLineIndexAtHeight(scrollTop.value - height)
  const last = getLineIndexAtHeight(scrollTop.value + 2 * height)
  return { first, lines: sourceLines.value.slice(first, last + 1) }
})
const scrollLeft = shallowRef(0)
const rememberedSelection = shallowRef({ end: 0, start: 0 })
let resizeObserver: null | ResizeObserver = null

// Use computed for v-model to avoid direct prop mutation
const localContent = computed({
  get: () => props.content,
  set: (value: string) => emit('update:content', value),
})
function getEnclosingCodeFenceRange(text: string, offset: number) {
  let opener: { contentStart: number; marker: string; start: number } | undefined

  for (const fence of text.matchAll(/^ {0,3}(`{3,}|~{3,})([^\n]*)$/gm)) {
    const marker = fence[1] ?? ''
    const suffix = fence[2] ?? ''
    if (!opener) {
      if (marker.startsWith('`') && suffix.includes('`')) continue
      if (fence.index >= offset) return null
      opener = {
        contentStart: fence.index + fence[0].length + 1,
        marker,
        start: fence.index,
      }
      continue
    }

    if (!marker.startsWith(opener.marker) || suffix.trim()) continue
    if (offset >= opener.contentStart && offset <= fence.index) {
      return {
        contentEnd: fence.index,
        contentStart: opener.contentStart,
        end: fence.index + fence[0].length,
        start: opener.start,
      }
    }

    opener = undefined
  }

  return null
}

function getEnclosingLinkRange(text: string, start: number, end: number) {
  for (const link of text.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)) {
    const linkStart = link.index ?? 0
    const linkEnd = linkStart + link[0].length
    if (start >= linkStart && end <= linkEnd) {
      return {
        end: linkEnd,
        labelEnd: linkStart + 1 + (link[1]?.length ?? 0),
        labelStart: linkStart + 1,
        start: linkStart,
      }
    }
  }

  return null
}

function getEnclosingTokenRange(text: string, start: number, end: number, token: string) {
  let opening = text.indexOf(token)
  while (opening !== -1 && opening < start) {
    const closing = text.indexOf(token, opening + token.length)
    if (closing === -1) return null
    if (start >= opening + token.length && end <= closing) {
      return { end: closing + token.length, start: opening }
    }
    opening = text.indexOf(token, closing + token.length)
  }

  return null
}

function getLineTextAtOffset(text: string, offset: number): string {
  const lineStart = text.lastIndexOf('\n', Math.max(0, offset - 1)) + 1
  const nextBreak = text.indexOf('\n', offset)
  return text.slice(lineStart, nextBreak === -1 ? text.length : nextBreak)
}

const blockMarkers = {
  blockquote: { pattern: /^(\s*)>[ \t]?/, prefix: '> ' },
  'bullet-list': { pattern: /^(\s*)-[ \t]+/, prefix: '- ' },
  'numbered-list': { pattern: /^(\s*)\d+\.[ \t]+/, prefix: '1. ' },
}

const activeStyles = computed<EditorFormattingStyle[]>(() => {
  const { end, start } = rememberedSelection.value
  const content = props.content
  const line = getLineTextAtOffset(content, activeOffset.value)
  const isFenced = getEnclosingCodeFenceRange(content, activeOffset.value) !== null
  const styles: EditorFormattingStyle[] = []

  if (getEnclosingTokenRange(content, start, end, '**')) styles.push('bold')
  if (getEnclosingTokenRange(content, start, end, '*')) styles.push('italic')
  if (getEnclosingLinkRange(content, start, end)) styles.push('link')
  if (!isFenced && getEnclosingTokenRange(content, start, end, '`')) styles.push('inline-code')

  if (blockMarkers['bullet-list'].pattern.test(line)) styles.push('bullet-list')
  if (blockMarkers['numbered-list'].pattern.test(line)) styles.push('numbered-list')
  if (blockMarkers.blockquote.pattern.test(line)) styles.push('blockquote')
  if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) styles.push('horizontal-rule')
  if (isFenced) styles.push('code-block')

  return styles
})

const headingLevel = computed<1 | 2 | 3 | 4 | 5 | 6 | null>(() => {
  const match = /^(#{1,6})\s/.exec(getLineTextAtOffset(props.content, activeOffset.value))
  return match ? (match[1]!.length as 1 | 2 | 3 | 4 | 5 | 6) : null
})

async function applyFormattingCommand(command: EditorFormattingCommand): Promise<void> {
  const editor = editorRef.value
  if (!editor) return

  if (command.type === 'history') {
    editor.focus()
    editor.ownerDocument.execCommand(command.direction)
    return
  }

  const selection =
    editor.ownerDocument.activeElement === editor
      ? { end: editor.selectionEnd, start: editor.selectionStart }
      : rememberedSelection.value

  if (command.type === 'heading') {
    await formatHeading(editor, selection.start, selection.end, command.level)
    return
  }

  if (command.type === 'style') {
    await formatInlineStyle(editor, selection.start, selection.end, command.style)
    return
  }

  await formatBlock(editor, selection.start, selection.end, command.style)
}

function diagramContainer(prefix: string) {
  let marker = ''
  let continuation = ''
  while (marker.length < prefix.length) {
    const part = prefix
      .slice(marker.length)
      .match(/^[ \t]*(?:>[ \t]?|(?:[-+*]|\d{1,9}[.)])[ \t]+)/)?.[0]
    if (!part) break
    marker += part
    continuation += part.includes('>') ? part : ' '.repeat(part.length)
  }
  return { continuation, marker }
}

function diagramFenceEnd(value: string, offset: number): null | number | undefined {
  if (!value.includes('```') && !value.includes('~~~')) return

  // Marked removes container prefixes but preserves line numbers in nested blocks.
  const lines = value.split('\n')
  const cursorLine = value.slice(0, offset).split('\n').length - 1

  function visit(tokens: Token[], line: number): null | number | undefined {
    for (const token of tokens) {
      const breaks = token.raw.split('\n').length - 1
      const endsAtCursor = offset === value.length && line + breaks === cursorLine
      const lastLine = line + breaks - (token.raw.endsWith('\n') && !endsAtCursor ? 1 : 0)
      if (cursorLine >= line && cursorLine <= lastLine) {
        if (token.type === 'list') return visit(token.items, line)
        if (token.type === 'blockquote' || token.type === 'list_item') {
          return visit(token.tokens ?? [], line)
        }
        if (token.type !== 'code' || token.codeBlockStyle === 'indented') return
        const fence = getEnclosingCodeFenceRange(token.raw, token.raw.indexOf('\n') + 1)
        if (!fence) return null
        const closingLine = line + token.raw.slice(0, fence.end).split('\n').length - 1
        if (cursorLine > closingLine) return
        return lines.slice(0, closingLine + 1).join('\n').length
      }
      line += breaks
    }
  }

  return visit(marked.lexer(value), 0)
}

function diagramIndent(value: string, lineStart: number, whitespace: string): string {
  if (/^ {0,3}$/.test(whitespace)) return whitespace

  // Four spaces start an indented code block unless a list consumes the indentation.
  const opening = value.slice(0, lineStart) + whitespace + '```mermaid'
  return marked.lexer(opening).at(-1)?.type === 'list' ? whitespace : ''
}

function emitScroll(): void {
  const scrollState = getScrollState()
  if (!scrollState) return

  syncActiveLine()
  syncEditorMetrics()
  scrollTop.value = scrollState.scrollTop
  scrollLeft.value = editorRef.value?.scrollLeft ?? 0
  rememberViewport()
  emit('scroll', scrollState)
}

function flashSelection(start: number, end: number): void {
  if (flashTimeout !== undefined) clearTimeout(flashTimeout)
  flashRange.value = { end, start }
  flashTimeout = setTimeout(() => {
    flashRange.value = null
    flashTimeout = undefined
  }, FLASH_DURATION_MS)
}

// Expose focus method
function focus(): void {
  editorRef.value?.focus()
}

async function focusAtOffset(offset: number): Promise<void> {
  await setSelectionRange(offset, offset, true)
}

function focusFindQuery(): void {
  findReplaceBarRef.value?.focusQueryInput()
}

async function formatBlock(
  editor: HTMLTextAreaElement,
  selectionStart: number,
  selectionEnd: number,
  style: 'blockquote' | 'bullet-list' | 'code-block' | 'horizontal-rule' | 'numbered-list',
): Promise<void> {
  if (style === 'horizontal-rule') {
    const lineBreak = selectionStart > 0 && editor.value[selectionStart - 1] !== '\n' ? '\n' : ''
    const replacement = `${lineBreak}---\n`
    const caret = selectionStart + replacement.length
    await replaceEditorRange(editor, selectionStart, selectionEnd, replacement, caret, caret)
    return
  }

  if (style === 'code-block') {
    const enclosing = getEnclosingCodeFenceRange(editor.value, selectionStart)
    if (enclosing) {
      const inner = editor.value.slice(enclosing.contentStart, enclosing.contentEnd - 1)
      await replaceEditorRange(
        editor,
        enclosing.start,
        enclosing.end,
        inner,
        enclosing.start,
        enclosing.start + inner.length,
      )
      return
    }

    const selectedText = editor.value.slice(selectionStart, selectionEnd) || 'code'
    const leadingBreak = selectionStart > 0 && editor.value[selectionStart - 1] !== '\n' ? '\n' : ''
    const trailingBreak =
      selectionEnd < editor.value.length && editor.value[selectionEnd] !== '\n' ? '\n' : ''
    const replacement = `${leadingBreak}\`\`\`\n${selectedText}\n\`\`\`${trailingBreak}`
    const contentStart = selectionStart + leadingBreak.length + 4
    await replaceEditorRange(
      editor,
      selectionStart,
      selectionEnd,
      replacement,
      contentStart,
      contentStart + selectedText.length,
    )
    return
  }

  const firstLineStart = editor.value.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1
  const lastSelectedCharacter = selectionEnd > selectionStart ? selectionEnd - 1 : selectionStart
  const followingLineBreak = editor.value.indexOf('\n', lastSelectedCharacter)
  const lastLineEnd = followingLineBreak === -1 ? editor.value.length : followingLineBreak
  const lines = editor.value.slice(firstLineStart, lastLineEnd).split('\n')
  const { pattern, prefix } = blockMarkers[style]
  const allPrefixed = lines.every((line) => pattern.test(line))
  const replacement = allPrefixed
    ? lines.map((line) => line.replace(pattern, '$1')).join('\n')
    : lines.map((line) => `${prefix}${line}`).join('\n')
  const selectedBlock = selectionEnd > selectionStart
  let nextSelectionStart = firstLineStart
  if (!selectedBlock && allPrefixed) {
    nextSelectionStart = Math.max(
      firstLineStart,
      selectionStart - (lastLineEnd - firstLineStart - replacement.length),
    )
  } else if (!selectedBlock) {
    nextSelectionStart += prefix.length
  }
  const nextSelectionEnd = selectedBlock ? firstLineStart + replacement.length : nextSelectionStart

  await replaceEditorRange(
    editor,
    firstLineStart,
    lastLineEnd,
    replacement,
    nextSelectionStart,
    nextSelectionEnd,
  )
}

async function formatHeading(
  editor: HTMLTextAreaElement,
  selectionStart: number,
  selectionEnd: number,
  level: 1 | 2 | 3 | 4 | 5 | 6,
): Promise<void> {
  const lineStart = editor.value.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1
  const nextLineBreak = editor.value.indexOf('\n', selectionStart)
  const lineEnd = nextLineBreak === -1 ? editor.value.length : nextLineBreak
  const line = editor.value.slice(lineStart, lineEnd)
  const existingPrefix = /^#{1,6}\s+/.exec(line)?.[0] ?? ''
  const lineContent = line.slice(existingPrefix.length)
  const headingPrefix = `${'#'.repeat(level)} `
  const replacement = `${headingPrefix}${lineContent}`
  const caretInContent = Math.max(0, selectionStart - lineStart - existingPrefix.length)
  const nextSelectionStart =
    lineStart + headingPrefix.length + Math.min(caretInContent, lineContent.length)
  const selectionLength = Math.min(
    selectionEnd - selectionStart,
    lineContent.length - caretInContent,
  )

  await replaceEditorRange(
    editor,
    lineStart,
    lineEnd,
    replacement,
    nextSelectionStart,
    nextSelectionStart + selectionLength,
  )
}

async function formatInlineStyle(
  editor: HTMLTextAreaElement,
  start: number,
  end: number,
  style: 'bold' | 'inline-code' | 'italic' | 'link',
): Promise<void> {
  const selectedText = editor.value.slice(start, end)
  let replacement: string
  let selectionStart: number
  let selectionEnd: number

  if (style === 'link') {
    const link = getEnclosingLinkRange(editor.value, start, end)
    if (link) {
      const label = editor.value.slice(link.labelStart, link.labelEnd)
      await replaceEditorRange(
        editor,
        link.start,
        link.end,
        label,
        link.start,
        link.start + label.length,
      )
      return
    }

    const linkText = selectedText || 'link text'
    replacement = `[${linkText}](url)`
    selectionStart = start + linkText.length + 3
    selectionEnd = selectionStart + 3
  } else {
    const styleTokens = {
      bold: { placeholder: 'bold text', token: '**' },
      'inline-code': { placeholder: 'code', token: '`' },
      italic: { placeholder: 'italic text', token: '*' },
    }
    const { placeholder, token } = styleTokens[style]
    const enclosing = getEnclosingTokenRange(editor.value, start, end, token)
    if (enclosing) {
      const inner = editor.value.slice(enclosing.start + token.length, enclosing.end - token.length)
      await replaceEditorRange(
        editor,
        enclosing.start,
        enclosing.end,
        inner,
        enclosing.start,
        enclosing.start + inner.length,
      )
      return
    }

    const formattedText = selectedText || placeholder
    replacement = `${token}${formattedText}${token}`
    selectionStart = start + token.length
    selectionEnd = selectionStart + formattedText.length
  }

  await replaceEditorRange(editor, start, end, replacement, selectionStart, selectionEnd)
}

function getScrollState(): EditorScrollPayload | null {
  const editor = editorRef.value
  if (!editor) return null

  refreshTextLayout()
  return {
    firstVisibleSourceOffset: getFirstVisibleSourceOffset(editor.scrollTop),
    scrollTop: editor.scrollTop,
  }
}

function handleDocumentSelectionChange(): void {
  const editor = editorRef.value
  if (!editor || editor.ownerDocument.activeElement !== editor) return

  rememberSelection(editor)
  syncActiveLine()
}

function handleDragLeave(): void {
  isImageDragging.value = false
}

function handleDragOver(event: DragEvent): void {
  const dataTransfer = event.dataTransfer
  if (!dataTransfer) {
    isImageDragging.value = false
    return
  }

  const hasSupportedImageItem = Array.from(dataTransfer.items ?? []).some(
    (item) => item.kind === 'file' && /image\/(gif|jpeg|png|svg\+xml|webp)/i.test(item.type),
  )
  isImageDragging.value =
    hasSupportedImageItem || Array.from(dataTransfer.files ?? []).some(isSupportedImage)
}

async function handleDrop(event: DragEvent): Promise<void> {
  isImageDragging.value = false
  const file = [...(event.dataTransfer?.files ?? [])].find(isSupportedImage)
  if (!file) return

  await insertImage(file)
}

function handleEditorBlur(): void {
  isEditorFocused.value = false
  rememberSelection()
}

function handleEditorSelection(): void {
  rememberSelection()
  syncActiveLine()
}

function handleKeydown(event: KeyboardEvent): void {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
    event.preventDefault()
    event.stopPropagation()
    emit('find-action', { type: 'open' })
    return
  }

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'h') {
    event.preventDefault()
    event.stopPropagation()
    emit('find-action', { type: 'open-replace' })
    return
  }

  if (event.key === 'Tab' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
    event.preventDefault()
    void insertText(' '.repeat(props.displayPreferences.tabWidth))
  }
}

async function insertDiagram(preset: DiagramPreset): Promise<void> {
  const editor = editorRef.value
  if (!editor) return

  const { selectionEnd, selectionStart, value } = editor
  const fenceEnd = diagramFenceEnd(value, selectionStart)
  if (fenceEnd === null) {
    editor.focus()
    return
  }
  const start = fenceEnd ?? selectionStart
  const end = fenceEnd ?? selectionEnd
  const prefix = value.slice(value.lastIndexOf('\n', start - 1) + 1, start)
  const { continuation, marker } = diagramContainer(prefix)
  const whitespace = prefix.match(/^[ \t]*/)?.[0] ?? ''
  const indent = continuation || diagramIndent(value, start - prefix.length, whitespace)
  const atIndent = prefix === whitespace
  const replacementStart = atIndent ? start - whitespace.length : start
  const beforeFence = atIndent ? indent : '\n' + indent
  const leading = marker && prefix === marker ? '' : beforeFence
  const trailing = end < value.length && value[end] !== '\n' ? '\n' + continuation : ''
  const source = preset.source.replaceAll('\n', '\n' + indent)
  const opening = leading + '```mermaid\n' + indent
  const replacement = opening + source + '\n' + indent + '```' + trailing
  const labelStart = replacementStart + opening.length + source.indexOf(preset.selectedText)
  await replaceEditorRange(
    editor,
    replacementStart,
    end,
    replacement,
    labelStart,
    labelStart + preset.selectedText.length,
  )
}

async function insertImage(file: File): Promise<void> {
  const editor = editorRef.value
  const browserWindow = window as AppWindow
  const images = browserWindow.desktop?.images
  if (!editor || !props.documentPath || !browserWindow.desktop?.isDesktop || !images) return

  const start = editor.selectionStart
  const end = editor.selectionEnd
  const result = await images.save({
    data: new Uint8Array(await file.arrayBuffer()),
    documentPath: props.documentPath,
    filename: file.name,
  })

  editor.setSelectionRange(start, end)
  await insertText(`![${result.filename}](${result.relativePath})`)
}

async function insertText(text: string): Promise<void> {
  const editor = editorRef.value
  if (!editor) return

  const start = editor.selectionStart
  const end = editor.selectionEnd

  editor.focus()
  await nextTick()
  const browserWindow = window as AppWindow

  if (browserWindow.desktop?.isDesktop) {
    await browserWindow.desktop.editing.insertText(text)
    return
  }

  insertTextAtSelection(editor, text, start, end)
}

function isSupportedImage(file: File): boolean {
  return /\.(gif|jpe?g|png|svg|webp)$/i.test(file.name)
}

function rememberSelection(editor = editorRef.value): void {
  if (!editor) return

  rememberedSelection.value = {
    end: editor.selectionEnd,
    start: editor.selectionStart,
  }
}

async function replaceAllContent(nextContent: string): Promise<void> {
  const editor = editorRef.value
  if (!editor) return

  editor.focus()
  await nextTick()
  editor.setSelectionRange(0, editor.value.length)
  const browserWindow = window as AppWindow

  if (browserWindow.desktop?.isDesktop) {
    await browserWindow.desktop.editing.insertText(nextContent)
    return
  }

  insertTextAtSelection(editor, nextContent, 0, editor.value.length)
}

async function replaceEditorRange(
  editor: HTMLTextAreaElement,
  start: number,
  end: number,
  replacement: string,
  selectionStart: number,
  selectionEnd: number,
): Promise<void> {
  editor.focus()
  editor.setSelectionRange(start, end)
  await insertText(replacement)
  await nextTick()
  editor.setSelectionRange(selectionStart, selectionEnd)
  rememberSelection(editor)
  syncActiveLine()
}

async function replaceRange(start: number, end: number, replacement: string): Promise<void> {
  const editor = editorRef.value
  if (!editor) return

  const clampedStart = Math.max(0, Math.min(start, props.content.length))
  const clampedEnd = Math.max(clampedStart, Math.min(end, props.content.length))

  editor.focus()
  await nextTick()
  editor.setSelectionRange(clampedStart, clampedEnd)
  const browserWindow = window as AppWindow

  if (browserWindow.desktop?.isDesktop) {
    await browserWindow.desktop.editing.insertText(replacement)
    return
  }

  insertTextAtSelection(editor, replacement, clampedStart, clampedEnd)
}

async function setSelectionRange(start: number, end: number, shouldFocus = false): Promise<void> {
  const editor = editorRef.value
  if (!editor) return

  const clampedStart = Math.max(0, Math.min(start, props.content.length))
  const clampedEnd = Math.max(clampedStart, Math.min(end, props.content.length))

  if (shouldFocus) {
    editor.focus()
  }

  await nextTick()
  editor.setSelectionRange(clampedStart, clampedEnd)
  refreshTextLayout()
  const bounds = getOffsetBounds(clampedStart)
  editor.scrollTop = Math.max(0, bounds.top - editor.clientHeight / 2)
  editor.scrollLeft = Math.max(0, bounds.left - editor.clientWidth / 2)
  scrollLeft.value = editor.scrollLeft
  syncActiveLine()
}

function syncActiveLine(): void {
  const editor = editorRef.value
  if (!editor) return

  activeOffset.value =
    editor.selectionDirection === 'backward' ? editor.selectionStart : editor.selectionEnd
  scrollTop.value = editor.scrollTop
}

function syncEditorMetrics(): void {
  const editor = editorRef.value
  if (!editor) {
    scrollbarWidth.value = 0
    return
  }

  viewportHeight.value = editor.clientHeight
  scrollbarWidth.value = Math.max(0, editor.offsetWidth - editor.clientWidth)
}

defineExpose({
  flashSelection,
  focus,
  focusAtOffset,
  focusFindQuery,
  getScrollState,
  insertDiagram,
  insertImage,
  insertText,
  replaceAllContent,
  replaceRange,
  setSelectionRange,
})

onMounted(() => {
  syncActiveLine()
  syncEditorMetrics()
  document.addEventListener('selectionchange', handleDocumentSelectionChange)

  if (typeof ResizeObserver === 'undefined' || !editorRef.value) {
    return
  }

  resizeObserver = new ResizeObserver(() => {
    syncActiveLine()
    syncEditorMetrics()
  })
  resizeObserver.observe(editorRef.value)
})

onUnmounted(() => {
  if (flashTimeout !== undefined) clearTimeout(flashTimeout)
  document.removeEventListener('selectionchange', handleDocumentSelectionChange)
  resizeObserver?.disconnect()
  resizeObserver = null
})

watch(activeOffset, (offset) => {
  emit('caret-change', offset)
})

watch(
  () => props.content,
  async () => {
    await nextTick()
    syncActiveLine()
    syncEditorMetrics()
  },
  { flush: 'post' },
)

watch(
  () => props.findState.isOpen,
  (isOpen, wasOpen) => {
    if (!isOpen && wasOpen) editorRef.value?.focus()
  },
)
</script>

<template>
  <div
    class="editor-pane"
    @dragleave="handleDragLeave"
    @dragover.prevent="handleDragOver"
    @drop.prevent="handleDrop"
  >
    <EditorFormattingToolbar
      :active-styles="activeStyles"
      :heading-level="headingLevel"
      @format="applyFormattingCommand"
      @insert-diagram="emit('insertDiagram')"
    />

    <FindReplaceBar
      v-if="findState.isOpen"
      ref="findReplaceBar"
      :active-match-number="findState.activeMatchIndex >= 0 ? findState.activeMatchIndex + 1 : 0"
      :match-case="findState.matchCase"
      :match-count="findState.matchCount"
      :query="findState.query"
      :replace-text="findState.replaceText"
      :show-replace="findState.showReplace"
      @close="emit('find-action', { type: 'close' })"
      @next="emit('find-action', { type: 'next' })"
      @previous="emit('find-action', { type: 'previous' })"
      @replace-all="emit('find-action', { type: 'replace-all' })"
      @replace-current="emit('find-action', { type: 'replace-current' })"
      @toggle-replace="
        emit('find-action', { type: findState.showReplace ? 'open' : 'open-replace' })
      "
      @update:match-case="emit('find-action', { type: 'set-match-case', value: $event })"
      @update:query="emit('find-action', { type: 'set-query', value: $event })"
      @update:replace-text="emit('find-action', { type: 'set-replace-text', value: $event })"
    />

    <div class="editor-body" :style="textLayoutStyle">
      <div v-show="isImageDragging" class="image-drop-overlay" aria-hidden="true">
        <div class="image-drop-message">
          <span class="image-drop-label">Drop image to add it</span>
          <span class="image-drop-hint">PNG, JPG, GIF, WebP, or SVG</span>
        </div>
      </div>
      <div class="editor-column">
        <div
          class="active-line-highlight"
          :class="{ 'active-line-highlight--focused': isEditorFocused }"
          :style="activeLine"
          aria-hidden="true"
        ></div>
        <ol class="editor-line-numbers" aria-hidden="true">
          <li
            v-for="(line, index) in gutterLines.lines"
            :key="gutterLines.first + index"
            :style="{ height: `${line.height}px`, top: `${line.top - scrollTop}px` }"
          >
            {{ gutterLines.first + index + 1 }}
          </li>
        </ol>
        <MatchOverlay
          ref="matchOverlay"
          :active-match-index="findState.activeMatchIndex"
          :content="content"
          :flash-range="flashRange"
          :matches="findState.isOpen ? findState.matches : []"
          :scrollbar-width="scrollbarWidth"
          :scroll-left="scrollLeft"
          :scroll-top="scrollTop"
        />
        <textarea
          ref="editor"
          v-model="localContent"
          class="editor"
          spellcheck="false"
          :wrap="displayPreferences.wordWrap ? 'soft' : 'off'"
          placeholder="Write your markdown here...&#10;&#10;```mermaid&#10;graph LR&#10;  A --> B&#10;```"
          @blur="handleEditorBlur"
          @focus="isEditorFocused = true"
          @keydown="handleKeydown"
          @scroll="emitScroll"
          @select="handleEditorSelection"
        ></textarea>
      </div>
    </div>
  </div>
</template>

<style scoped>
.editor-pane {
  flex: 1;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--border);
  min-width: 0;
}

.editor-body {
  --editor-effective-font-size: var(--editor-font-size);
  --editor-line-height: calc(var(--editor-effective-font-size) * var(--editor-line-height-ratio));
  --editor-padding-left: 64px;
  --editor-padding-right: 24px;

  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  background: var(--surface);
}

.editor-column {
  position: relative;
  width: 100%;
  max-width: var(--editor-column-width);
  height: 100%;
  margin-inline: auto;
  font-family: 'DM Mono', monospace;
  font-size: var(--editor-effective-font-size);
}

.active-line-highlight {
  position: absolute;
  right: 0;
  left: 0;
  pointer-events: none;
  background: var(--editor-active-line-muted-bg);
}

.active-line-highlight--focused {
  background: var(--editor-active-line-bg);
}

.editor-line-numbers {
  position: absolute;
  z-index: 2;
  top: 0;
  left: 0;
  width: 48px;
  height: 100%;
  margin: 0;
  padding: 0;
  border-right: 1px solid var(--border);
  background: var(--panel);
  color: var(--text-faint);
  font-family: 'DM Mono', monospace;
  font-size: var(--font-size-ui-caption);
  line-height: var(--editor-line-height);
  list-style: none;
  pointer-events: none;
  text-align: right;
  user-select: none;
}

.editor-line-numbers li {
  position: absolute;
  right: 10px;
}

.image-drop-overlay {
  position: absolute;
  inset: 12px;
  z-index: 3;
  display: grid;
  place-items: center;
  pointer-events: none;
  border: 2px dashed var(--accent);
  border-radius: 12px;
  background: color-mix(in srgb, var(--accent) 16%, var(--surface));
  box-shadow:
    0 0 0 12px color-mix(in srgb, var(--surface) 82%, transparent),
    0 16px 40px color-mix(in srgb, var(--accent) 22%, transparent);
}

.image-drop-message {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 16px 22px;
  border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--border));
  border-radius: 10px;
  background: var(--panel);
  box-shadow: 0 8px 24px color-mix(in srgb, var(--text) 12%, transparent);
}

.image-drop-label {
  color: var(--text);
  font-size: 15px;
  font-weight: 600;
}

.image-drop-hint {
  color: var(--text-muted);
  font-family: 'DM Mono', monospace;
  font-size: var(--font-size-ui-caption);
}

.editor,
:deep(.match-overlay__content) {
  padding: 24px var(--editor-padding-right) 24px var(--editor-padding-left);
  font-family: 'DM Mono', monospace;
  font-size: var(--editor-effective-font-size);
  line-height: var(--editor-line-height);
  letter-spacing: normal;
  tab-size: var(--editor-tab-width);
  white-space: var(--editor-white-space);
  overflow-wrap: break-word;
}

.editor {
  flex: 1;
  width: 100%;
  height: 100%;
  position: relative;
  z-index: 1;
  background: transparent;
  color: var(--text);
  border: none;
  outline: none;
  resize: none;
}

.editor::placeholder {
  color: var(--text-faint);
}

.editor::selection {
  background: color-mix(in srgb, var(--accent-light) 70%, transparent);
}

@media (max-width: 700px) {
  .active-line-highlight {
    opacity: 0.72;
  }

  .editor-body {
    --editor-padding-left: 52px;
    --editor-padding-right: var(--app-gutter);
  }

  .editor,
  :deep(.match-overlay__content) {
    padding-top: 16px;
  }

  .editor-line-numbers {
    width: 40px;
    font-size: var(--font-size-ui-caption);
  }
}

/* 16px keeps iOS Safari from zooming the page when the editor takes focus. */
@media (max-width: 700px), (pointer: coarse), (max-width: 1000px) and (max-height: 500px) {
  .editor-body {
    --editor-effective-font-size: max(16px, var(--editor-font-size));
  }
}
</style>
