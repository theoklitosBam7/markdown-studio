<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue'

import type { Theme } from '@/types/editor'

import { useDesktop } from '@/composables/useDesktop'
import { isSafeExternalUrl } from '@/utils/platform'
import { getShortcutPlatform } from '@/utils/shortcutLabel'

import type { MarkdownSourceMapEntry } from '../types'

import {
  type RenderedDiagram,
  renderMermaidBlocks,
  sanitizeRenderedMarkdownPreviewHtml,
} from '../rendered-document'
import { getSourceLineNumber, resolveSourceWordRange } from '../utils/sourceNavigation'
import DiagramViewer from './DiagramViewer.vue'

interface GutterGeometry {
  barStyle: Record<string, string>
  chipStyle: Record<string, string>
  label: string
  lineLabel: string
  sourceId: string
  sourceStart: number
}

interface Props {
  activeSourceId?: null | string
  codeLineNumbers?: boolean
  commandPaletteOpen?: boolean
  documentPath?: null | string
  html: string
  notice?: null | string
  ready?: boolean
  sourceContent?: string
  sourceMap: MarkdownSourceMapEntry[]
  sourceNavigationEnabled?: boolean
  theme: Theme
}

const COPY_FEEDBACK_DURATION_MS = 2000
const GUTTER_BAR_OFFSET = 10
const CHIP_GAP = 4

const props = withDefaults(defineProps<Props>(), {
  activeSourceId: null,
  codeLineNumbers: false,
  commandPaletteOpen: false,
  documentPath: null,
  notice: null,
  ready: true,
  sourceContent: '',
  sourceNavigationEnabled: true,
})
const desktop = useDesktop()

const emit = defineEmits<{
  jumpToOffset: [offset: number, end?: number]
  replaceSourceRange: [start: number, end: number, replacement: string]
}>()

const previewRef = useTemplateRef<HTMLDivElement>('preview')
const previewScrollRef = useTemplateRef<HTMLDivElement>('previewScroll')
const renderKey = ref(0)
const copyMessage = shallowRef('')
const copyTimers = new Map<HTMLButtonElement, ReturnType<typeof setTimeout>>()
const hoveredGutter = shallowRef<GutterGeometry | null>(null)
const activeGutter = shallowRef<GutterGeometry | null>(null)
let hoveredElement: HTMLElement | null = null
let previewResizeObserver: null | ResizeObserver = null
let rememberedSelectionStart: null | number = null
const activeDiagram = shallowRef<{
  diagram: RenderedDiagram
  entry: MarkdownSourceMapEntry | undefined
  trigger: HTMLButtonElement
} | null>(null)

// Live Preview only: Export renders without these controls.
function addCodeControls(): void {
  for (const pre of previewRef.value?.querySelectorAll<HTMLPreElement>('pre') ?? []) {
    const code = pre.querySelector('code')
    if (!code) continue

    const lineNumbers = document.createElement('span')
    lineNumbers.className = 'code-line-numbers'
    lineNumbers.setAttribute('aria-hidden', 'true')
    lineNumbers.textContent = code.textContent
      .split('\n')
      .map((_, index) => index + 1)
      .join('\n')
    pre.prepend(lineNumbers)

    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'copy-code'
    button.textContent = 'Copy'
    button.setAttribute('aria-label', 'Copy code')
    button.onclick = () => void copyCode(code.textContent, button)

    const block = document.createElement('div')
    block.className = 'code-block'
    pre.replaceWith(block)
    block.append(button, pre)
  }
}

function addDiagramControl(diagram: RenderedDiagram): void {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'expand-diagram'
  button.textContent = 'Expand'
  button.setAttribute('aria-label', 'Expand diagram')
  button.setAttribute('aria-haspopup', 'dialog')
  button.onclick = () => {
    const id = button.parentElement?.dataset.sourceId
    const entry = props.sourceMap.find((block) => block.id === id && block.type === 'code')
    activeDiagram.value = { diagram, entry, trigger: button }
  }
  diagram.svg.before(button)
}

function clearCopyFeedback(): void {
  for (const [pendingButton, timer] of copyTimers) {
    clearTimeout(timer)
    pendingButton.textContent = 'Copy'
  }
  copyTimers.clear()
}

function clearHovered(): void {
  hoveredElement = null
  hoveredGutter.value = null
}

async function closeDiagram(jump: boolean): Promise<void> {
  const current = activeDiagram.value
  if (!current) return
  activeDiagram.value = null
  await nextTick()
  if (jump && current.entry) {
    emit('jumpToOffset', current.entry.start, current.entry.end)
    return
  }
  current.trigger.focus()
}

function closestSourceElement(node: Node): HTMLElement | null {
  const element = node instanceof Element ? node : node.parentElement
  return element?.closest<HTMLElement>('[data-source-start]') ?? null
}

function computeGutter(element: HTMLElement): GutterGeometry | null {
  const scrollContainer = previewScrollRef.value
  if (!scrollContainer) return null

  const sourceStart = readSourceOffset(element, 'sourceStart')
  if (sourceStart === null) return null

  const containerRect = scrollContainer.getBoundingClientRect()
  const elementRect = element.getBoundingClientRect()
  const barLeft =
    elementRect.left - containerRect.left + scrollContainer.scrollLeft - GUTTER_BAR_OFFSET
  const top = elementRect.top - containerRect.top + scrollContainer.scrollTop
  const line = getSourceLineNumber(props.sourceContent, sourceStart)
  const lineLabel = `L${line}`
  const label = `Jump to source, line ${line} (⌘-click or Ctrl-click text to jump to the exact position)`

  return {
    barStyle: {
      height: `${Math.max(elementRect.height, 18)}px`,
      left: `${barLeft}px`,
      top: `${top}px`,
    },
    chipStyle: {
      left: `${barLeft - CHIP_GAP}px`,
      top: `${top}px`,
    },
    label,
    lineLabel,
    sourceId: element.dataset.sourceId ?? '',
    sourceStart,
  }
}

async function copyCode(code: string, button: HTMLButtonElement): Promise<void> {
  const pendingTimer = copyTimers.get(button)
  if (pendingTimer !== undefined) {
    clearTimeout(pendingTimer)
    copyTimers.delete(button)
  }
  // A live region announces only a changed text, so a repeated result must replace an empty one.
  copyMessage.value = ''
  await nextTick()
  try {
    await navigator.clipboard.writeText(code)
    copyMessage.value = 'Code copied'
    showCopyFeedback(button, 'Copied')
  } catch {
    copyMessage.value = 'Cannot copy code. Check clipboard permissions.'
    showCopyFeedback(button, 'Copy failed')
  }
}

const sanitizedHtml = computed(() => {
  if (!props.ready) return ''
  return sanitizeRenderedMarkdownPreviewHtml(
    props.html,
    desktop.value.isDesktop ? 'desktop' : 'web',
    props.documentPath,
  )
})

let pendingSourceOffset: null | number = null

async function decoratePreview(): Promise<void> {
  await nextTick()
  hydrateSourceAnchors()
  addCodeControls()
  if (pendingSourceOffset !== null) scrollToSourceOffset(pendingSourceOffset)
  if (previewRef.value) {
    await renderMermaidBlocks(previewRef.value, props.theme, addDiagramControl)
  }
  updateActiveGutter()
}

function findFirstBlockInViewStart(): null | number {
  const preview = previewRef.value
  if (!preview) return null

  const scrollContainer = previewScrollRef.value
  const firstTarget = preview.querySelector<HTMLElement>('[data-source-start]')
  let target = firstTarget

  if (scrollContainer) {
    const scrollRect = scrollContainer.getBoundingClientRect()
    for (const element of preview.querySelectorAll<HTMLElement>('[data-source-start]')) {
      const rect = element.getBoundingClientRect()
      if (rect.bottom > scrollRect.top && rect.top < scrollRect.bottom) {
        target = element
        break
      }
    }
  }

  return readSourceOffset(target, 'sourceStart')
}

function findSelectedSourceStart(): null | number {
  const preview = previewRef.value
  if (!preview) return null

  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null

  const range = selection.getRangeAt(0)
  if (!preview.contains(range.commonAncestorContainer)) return null
  return getRangeSourceStart(range)
}

function getAnchorTop(element: HTMLElement, scrollContainer: HTMLDivElement): number {
  const elementRect = element.getBoundingClientRect()
  const containerRect = scrollContainer.getBoundingClientRect()

  return elementRect.top - containerRect.top + scrollContainer.scrollTop
}

function getRangeSourceStart(range: Range): null | number {
  const target =
    closestSourceElement(range.commonAncestorContainer) ??
    closestSourceElement(range.startContainer)
  return readSourceOffset(target, 'sourceStart')
}

function getSourceElement(entry: MarkdownSourceMapEntry): HTMLElement | null {
  if (!previewRef.value) return null

  return (
    previewRef.value.querySelector<HTMLElement>(`[data-source-id="${entry.id}"]`) ??
    previewRef.value.querySelector<HTMLElement>(`#markdown-source-${entry.id}`)
  )
}

function handleCaretPosition(
  target: Node,
  offset: number,
  element: HTMLElement,
  blockStart: number,
  blockEnd: number,
): void {
  if (target !== element && !element.contains(target)) return

  let characterOffset: number
  try {
    const range = document.createRange()
    range.setStart(element, 0)
    range.setEnd(target, offset)
    characterOffset = range.toString().length
  } catch {
    return
  }

  const wordRange = resolveSourceWordRange(
    props.sourceContent,
    blockStart,
    blockEnd,
    element.textContent ?? '',
    characterOffset,
  )
  if (wordRange) {
    emit('jumpToOffset', wordRange.start, wordRange.end)
    return
  }
  emit('jumpToOffset', blockStart)
}

function handleCheckboxClick(event: MouseEvent): void {
  const target = event.target
  if (!(target instanceof HTMLInputElement) || target.type !== 'checkbox') return

  const listItem = target.closest<HTMLElement>('[data-checkbox-start][data-checkbox-end]')
  const checkboxStart = listItem?.dataset.checkboxStart
  const checkboxEnd = listItem?.dataset.checkboxEnd
  if (checkboxStart === undefined || checkboxEnd === undefined) return

  emit(
    'replaceSourceRange',
    Number.parseInt(checkboxStart, 10),
    Number.parseInt(checkboxEnd, 10),
    target.checked ? '[x]' : '[ ]',
  )
}

function handleChipClick(): void {
  const gutter = hoveredGutter.value
  if (!gutter) return
  emit('jumpToOffset', gutter.sourceStart)
}

function handleClick(event: MouseEvent): void {
  handleCheckboxClick(event)
  handleLinkClick(event)
  handleSourceClick(event)
}

function handleHoverEvent(event: Event): void {
  if (!props.sourceNavigationEnabled) return

  const target = event.target
  if (!(target instanceof Node)) return
  if (target instanceof Element && target.closest('.source-gutter-chip')) return

  const element = closestSourceElement(target)
  if (!element) {
    if (!isPointerInHoveredGutter(event)) clearHovered()
    return
  }
  if (element === hoveredElement) return
  if (isPointerInHoveredGutter(event)) return

  hoveredElement = element
  hoveredGutter.value = computeGutter(element)
}

function handleLinkClick(event: MouseEvent): void {
  if (!desktop.value.isDesktop) return

  const target = event.target
  const link =
    target instanceof Element
      ? target.closest<HTMLAnchorElement>('a[href]')
      : target instanceof Node
        ? target.parentElement?.closest<HTMLAnchorElement>('a[href]')
        : null

  const href = link?.href
  if (!href || !isSafeExternalUrl(href)) return

  event.preventDefault()
  void desktop.value.shell.openExternal(href)
}

function handleSelectionChange(): void {
  const sourceStart = findSelectedSourceStart()
  if (sourceStart !== null) {
    rememberedSelectionStart = sourceStart
    return
  }

  // Focusing the Command Palette input clears the browser selection before the Command runs.
  if (props.commandPaletteOpen) return
  rememberedSelectionStart = null
}

function handleSourceClick(event: MouseEvent): void {
  if (!props.sourceNavigationEnabled) return
  const usesModifier = getShortcutPlatform() === 'mac' ? event.metaKey : event.ctrlKey
  if (!usesModifier) return

  const target = event.target
  if (!(target instanceof Node)) return

  const sourceElement = closestSourceElement(target)
  if (!sourceElement) return

  const targetElement = target instanceof Element ? target : target.parentElement
  if (targetElement?.closest('a[href], button, input, select, summary, textarea')) return

  const blockStart = readSourceOffset(sourceElement, 'sourceStart')
  if (blockStart === null) return
  const safeBlockEnd = readSourceOffset(sourceElement, 'sourceEnd') ?? blockStart
  event.preventDefault()

  // The visual layout of an equation does not follow the order of its source.
  if (targetElement?.closest('.katex')) {
    emit('jumpToOffset', blockStart)
    return
  }

  const caretDocument = document as unknown as {
    caretPositionFromPoint?: (x: number, y: number) => { offset: number; offsetNode: Node } | null
    caretRangeFromPoint?: (x: number, y: number) => null | Range
  }

  if (typeof caretDocument.caretPositionFromPoint === 'function') {
    const position = caretDocument.caretPositionFromPoint(event.clientX, event.clientY)
    if (position) {
      handleCaretPosition(
        position.offsetNode,
        position.offset,
        sourceElement,
        blockStart,
        safeBlockEnd,
      )
      return
    }
  }

  if (typeof caretDocument.caretRangeFromPoint === 'function') {
    const range = caretDocument.caretRangeFromPoint(event.clientX, event.clientY)
    if (range) {
      handleCaretPosition(
        range.startContainer,
        range.startOffset,
        sourceElement,
        blockStart,
        safeBlockEnd,
      )
      return
    }
  }

  emit('jumpToOffset', blockStart)
}

function handleViewportResize(): void {
  updateActiveGutter()
  if (hoveredElement) {
    hoveredGutter.value = computeGutter(hoveredElement)
  }
}

function hydrateSourceAnchors(): void {
  const candidateElements = previewRef.value?.querySelectorAll<HTMLElement>(
    'h1, h2, h3, h4, h5, h6, p, blockquote, li, table, pre, hr, .mermaid-wrap, .math-display, .html-block',
  )
  if (!candidateElements) return

  for (const checkbox of previewRef.value?.querySelectorAll<HTMLInputElement>(
    'li[data-checkbox-start][data-checkbox-end] input[type="checkbox"]',
  ) ?? []) {
    checkbox.disabled = false
  }

  let candidateIndex = 0

  for (const entry of props.sourceMap) {
    let element: HTMLElement | null = getSourceElement(entry)

    while (!element && candidateIndex < candidateElements.length) {
      const candidate = candidateElements[candidateIndex]!
      candidateIndex += 1

      if (isMatchingElement(entry, candidate)) {
        element = candidate
      }
    }

    if (!element) {
      continue
    }

    element.dataset.sourceEnd = String(entry.end)
    element.dataset.sourceId = entry.id
    element.dataset.sourceStart = String(entry.start)
    element.id = `markdown-source-${entry.id}`
    element.classList.add('preview-source-target')
  }
}

function isMatchingElement(entry: MarkdownSourceMapEntry, element: Element): boolean {
  if (!(element instanceof HTMLElement)) return false

  if (entry.type === 'heading') {
    return /^H[1-6]$/.test(element.tagName)
  }

  if (entry.type === 'paragraph') {
    return element.tagName === 'P'
  }

  if (entry.type === 'blockquote') {
    return element.tagName === 'BLOCKQUOTE'
  }

  if (entry.type === 'list_item') {
    return element.tagName === 'LI'
  }

  if (entry.type === 'table') {
    return element.tagName === 'TABLE'
  }

  if (entry.type === 'code') {
    return element.tagName === 'PRE' || element.classList.contains('mermaid-wrap')
  }

  if (entry.type === 'displayMath') {
    return element.classList.contains('math-display')
  }

  if (entry.type === 'hr') {
    return element.tagName === 'HR'
  }

  if (entry.type === 'html') {
    return element.classList.contains('html-block')
  }

  return false
}

function isPointerInHoveredGutter(event: Event): boolean {
  if (!hoveredElement) return false

  const { clientX, clientY } = event as MouseEvent
  if (typeof clientX !== 'number' || typeof clientY !== 'number') return false

  const chipRect = previewScrollRef.value
    ?.querySelector<HTMLElement>('.source-gutter-chip')
    ?.getBoundingClientRect()
  const blockRect = hoveredElement.getBoundingClientRect()
  const top = Math.min(blockRect.top, chipRect?.top ?? blockRect.top)
  const bottom = Math.max(blockRect.bottom, chipRect?.bottom ?? blockRect.bottom)

  return (
    clientX >= (chipRect?.left ?? blockRect.left) &&
    clientX <= blockRect.left &&
    clientY >= top &&
    clientY <= bottom
  )
}

function readSourceOffset(
  element: HTMLElement | null,
  key: 'sourceEnd' | 'sourceStart',
): null | number {
  const value = element?.dataset[key]
  if (value === undefined) return null
  const offset = Number.parseInt(value, 10)
  return Number.isNaN(offset) ? null : offset
}

function refreshPreview(): void {
  activeDiagram.value = null
  copyMessage.value = ''
  clearCopyFeedback()
  clearHovered()
  rememberedSelectionStart = null
  renderKey.value += 1
  if (props.ready) void decoratePreview()
}

function revealSelectionInEditor(): void {
  if (!props.sourceNavigationEnabled) return
  const sourceStart =
    findSelectedSourceStart() ?? rememberedSelectionStart ?? findFirstBlockInViewStart()
  if (sourceStart === null) return
  emit('jumpToOffset', sourceStart)
}

function scrollToSourceOffset(offset: number): void {
  if (!props.ready) {
    pendingSourceOffset = offset
    return
  }
  pendingSourceOffset = null
  const scrollContainer = previewScrollRef.value
  if (!scrollContainer) return

  const anchors = props.sourceMap
    .map((entry) => {
      const element = getSourceElement(entry)
      if (!element) return null

      return {
        ...entry,
        top: getAnchorTop(element, scrollContainer),
      }
    })
    .filter((entry): entry is { top: number } & MarkdownSourceMapEntry => entry !== null)

  if (anchors.length === 0) return

  let targetTop = anchors[anchors.length - 1]?.top ?? 0

  if (offset <= anchors[0]!.start) {
    targetTop = anchors[0]!.top
  } else {
    for (let index = 0; index < anchors.length - 1; index += 1) {
      const current = anchors[index]!
      const next = anchors[index + 1]!

      if (offset >= current.start && offset <= next.start) {
        const span = next.start - current.start
        const ratio = span > 0 ? (offset - current.start) / span : 0
        targetTop = current.top + (next.top - current.top) * ratio
        break
      }
    }
  }

  const maxScrollTop = Math.max(0, scrollContainer.scrollHeight - scrollContainer.clientHeight)
  scrollContainer.scrollTop = Math.min(Math.max(targetTop, 0), maxScrollTop)
}

function showCopyFeedback(button: HTMLButtonElement, text: string): void {
  button.textContent = text
  const timer = setTimeout(() => {
    copyTimers.delete(button)
    button.textContent = 'Copy'
  }, COPY_FEEDBACK_DURATION_MS)
  copyTimers.set(button, timer)
}

function updateActiveGutter(): void {
  if (!props.sourceNavigationEnabled) {
    activeGutter.value = null
    return
  }

  const entry = props.sourceMap.find((candidate) => candidate.id === props.activeSourceId)
  const element = entry ? getSourceElement(entry) : null
  activeGutter.value = element ? computeGutter(element) : null
}

onMounted(() => {
  window.addEventListener('resize', handleViewportResize)
  document.addEventListener('selectionchange', handleSelectionChange)
  if (typeof ResizeObserver !== 'undefined' && previewScrollRef.value) {
    previewResizeObserver = new ResizeObserver(handleViewportResize)
    previewResizeObserver.observe(previewScrollRef.value)
  }
  if (props.ready) void decoratePreview()
})

onUnmounted(() => {
  clearCopyFeedback()
  previewResizeObserver?.disconnect()
  previewResizeObserver = null
  window.removeEventListener('resize', handleViewportResize)
  document.removeEventListener('selectionchange', handleSelectionChange)
})

// Render the preview again, with its source anchors, code controls, and diagrams, when the HTML, theme, or readiness changes.
watch(
  () => [props.html, props.theme, props.ready],
  () => {
    refreshPreview()
  },
)

watch(
  () => [props.activeSourceId, props.sourceNavigationEnabled],
  () => {
    if (!props.sourceNavigationEnabled) clearHovered()
    updateActiveGutter()
  },
)

defineExpose({ revealSelectionInEditor, scrollToSourceOffset })
</script>

<template>
  <div class="preview-pane" :class="{ 'source-navigation-enabled': sourceNavigationEnabled }">
    <div
      ref="previewScroll"
      class="preview-scroll"
      @mouseleave="clearHovered"
      @mouseover="handleHoverEvent"
      @pointerleave="clearHovered"
      @pointermove="handleHoverEvent"
    >
      <!-- eslint-disable vue/no-v-html -->
      <div
        :key="renderKey"
        ref="preview"
        class="rendered-md markdown-document markdown-document-theme--app"
        :class="{ 'show-code-line-numbers': codeLineNumbers }"
        @click="handleClick"
        v-html="sanitizedHtml"
      ></div>
      <template v-if="sourceNavigationEnabled">
        <div
          v-if="activeGutter"
          class="source-gutter-bar source-gutter-bar--active"
          :style="activeGutter.barStyle"
          :data-active-source-id="activeGutter.sourceId"
          aria-hidden="true"
        ></div>
        <template v-if="hoveredGutter">
          <div
            class="source-gutter-bar source-gutter-bar--hover"
            :style="hoveredGutter.barStyle"
            :data-hover-source-id="hoveredGutter.sourceId"
            aria-hidden="true"
          ></div>
          <button
            class="source-gutter-chip"
            :style="hoveredGutter.chipStyle"
            :aria-label="hoveredGutter.label"
            :title="hoveredGutter.label"
            tabindex="-1"
            type="button"
            @click="handleChipClick"
          >
            {{ hoveredGutter.lineLabel }}
          </button>
        </template>
      </template>
    </div>
    <p class="visually-hidden" role="status">{{ copyMessage }}</p>
    <p v-if="notice" class="preview-notice" role="alert">{{ notice }}</p>
    <DiagramViewer
      v-if="activeDiagram"
      :diagram="activeDiagram.diagram"
      :can-jump="!!activeDiagram.entry"
      @close="closeDiagram(false)"
      @jump="closeDiagram(true)"
    />
  </div>
</template>

<style>
@import 'katex/dist/katex.min.css';
@import '../styles/markdown-document.css';
</style>

<style scoped>
.preview-pane {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  container-type: inline-size;
}

.preview-notice {
  position: absolute;
  z-index: 2;
  right: 14px;
  bottom: 12px;
  left: 14px;
  padding: 6px 10px;
  border: 1px solid var(--error-border);
  border-radius: 8px;
  background: var(--error-bg);
  color: var(--error-text);
  font-size: var(--font-size-ui-caption);
}

.source-navigation-enabled .rendered-md :deep(.preview-source-target) {
  cursor: text;
}

.preview-scroll {
  position: relative;
  flex: 1;
  overflow-y: auto;
  padding: clamp(20px, 4cqi, 36px) clamp(16px, 5cqi, 48px);
  background: var(--surface);
}

.source-navigation-enabled .preview-scroll {
  padding-left: 48px;
}

.source-gutter-bar {
  position: absolute;
  z-index: 2;
  width: 2px;
  border-radius: 1px;
  background: var(--accent);
  pointer-events: none;
}

.source-gutter-bar--active {
  opacity: 0.45;
}

.source-gutter-chip {
  position: absolute;
  z-index: 3;
  transform: translateX(-100%);
  padding: 0 1px;
  border: 1px solid var(--accent);
  border-radius: 4px;
  background: var(--surface);
  color: var(--text);
  font-family: 'DM Sans', sans-serif;
  font-size: var(--font-size-ui-caption);
  line-height: 18px;
  white-space: nowrap;
  cursor: pointer;
}

.source-gutter-chip:hover,
.source-gutter-chip:focus-visible {
  background: var(--accent-light);
}

.rendered-md {
  min-height: 100%;
}

.rendered-md :deep(.mermaid-wrap:has(.expand-diagram)) {
  position: relative;
  padding-top: 42px;
}

.rendered-md :deep(.expand-diagram) {
  position: absolute;
  top: 8px;
  right: 8px;
  padding: 5px 10px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
  color: var(--text);
  font-size: var(--font-size-ui-caption);
  cursor: pointer;
}

.rendered-md :deep(.expand-diagram:hover) {
  border-color: var(--accent);
}

.rendered-md :deep(.code-block) {
  position: relative;
}

/* The wrapper is the first child now, so the shared first-child rule no longer reaches the pre. */
.rendered-md > :deep(.code-block:first-child > pre) {
  margin-top: 0;
}

.rendered-md :deep(.copy-code) {
  position: absolute;
  z-index: 1;
  top: 8px;
  right: 8px;
  padding: 3px 9px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
  color: var(--text-muted);
  font-size: var(--font-size-ui-caption);
  cursor: pointer;
}

/* A language label already moves the code below the Copy button; an unlabeled block needs the space. */
.rendered-md :deep(.code-block pre:not([data-language])) {
  padding-top: 46px;
}

.rendered-md :deep(.copy-code:hover),
.rendered-md :deep(.copy-code:focus-visible) {
  border-color: var(--accent);
  color: var(--text);
}

.rendered-md :deep(.code-line-numbers) {
  display: none;
}

.rendered-md.show-code-line-numbers :deep(.code-block pre) {
  display: grid;
  grid-template-columns: auto 1fr;
  column-gap: 16px;
}

.rendered-md.show-code-line-numbers :deep(.code-block pre::before) {
  grid-column: 1 / -1;
}

/*
 * The gutter sticks at the block's inner padding edge. Its background and shadow cover the code
 * that scrolls under it and through the padding to its left.
 */
.rendered-md.show-code-line-numbers :deep(.code-line-numbers) {
  position: sticky;
  z-index: 1;
  left: 0;
  display: block;
  background: var(--md-doc-code-bg);
  box-shadow: -20px 0 0 var(--md-doc-code-bg);
  padding-right: 12px;
  border-right: 1px solid var(--border);
  color: var(--text-faint);
  font-family: 'DM Mono', 'SFMono-Regular', monospace;
  font-size: 13px;
  line-height: 1.65;
  text-align: right;
  white-space: pre;
  user-select: none;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.rendered-md :deep(input[type='checkbox']) {
  cursor: pointer;
  transition:
    filter 120ms ease,
    transform 120ms ease;
}

.rendered-md :deep(input[type='checkbox']:hover) {
  filter: brightness(1.15);
  transform: scale(1.08);
}

@media (max-width: 700px) {
  .preview-scroll {
    padding: 20px var(--app-gutter) 32px;
  }
}
</style>
