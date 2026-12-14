<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'

import type { Theme } from '@/types/editor'

import { useDesktop } from '@/composables/useDesktop'
import { isSafeExternalUrl } from '@/utils/platform'

import type { MarkdownSourceMapEntry } from '../types'

import {
  type RenderedDiagram,
  renderMermaidBlocks,
  sanitizeRenderedMarkdownPreviewHtml,
} from '../rendered-document'
import DiagramViewer from './DiagramViewer.vue'

interface Props {
  codeLineNumbers?: boolean
  documentPath?: null | string
  html: string
  notice?: null | string
  sourceMap: MarkdownSourceMapEntry[]
  sourceNavigationEnabled?: boolean
  theme: Theme
}

const props = withDefaults(defineProps<Props>(), {
  codeLineNumbers: false,
  documentPath: null,
  notice: null,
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
    button.onclick = () => void copyCode(code.textContent)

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

async function copyCode(code: string): Promise<void> {
  // A live region announces only a changed text, so a repeated result must replace an empty one.
  copyMessage.value = ''
  await nextTick()
  try {
    await navigator.clipboard.writeText(code)
    copyMessage.value = 'Code copied'
  } catch {
    copyMessage.value = 'Cannot copy code. Check clipboard permissions.'
  }
}

const sanitizedHtml = computed(() =>
  sanitizeRenderedMarkdownPreviewHtml(
    props.html,
    desktop.value.isDesktop ? 'desktop' : 'web',
    props.documentPath,
  ),
)

async function decoratePreview(): Promise<void> {
  await nextTick()
  hydrateSourceAnchors()
  addCodeControls()
  if (previewRef.value) {
    await renderMermaidBlocks(previewRef.value, props.theme, addDiagramControl)
  }
}

function getAnchorTop(element: HTMLElement, scrollContainer: HTMLDivElement): number {
  const elementRect = element.getBoundingClientRect()
  const containerRect = scrollContainer.getBoundingClientRect()

  return elementRect.top - containerRect.top + scrollContainer.scrollTop
}

function getSourceElement(entry: MarkdownSourceMapEntry): HTMLElement | null {
  if (!previewRef.value) return null

  return (
    previewRef.value.querySelector<HTMLElement>(`[data-source-id="${entry.id}"]`) ??
    previewRef.value.querySelector<HTMLElement>(`#markdown-source-${entry.id}`)
  )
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

function handleClick(event: MouseEvent): void {
  handleCheckboxClick(event)
  handleLinkClick(event)
}

function handleDoubleClick(event: MouseEvent): void {
  if (!props.sourceNavigationEnabled) return

  const target = event.target
  const sourceElement =
    target instanceof Element
      ? target.closest<HTMLElement>('[data-source-start]')
      : target instanceof Node
        ? target.parentElement?.closest<HTMLElement>('[data-source-start]')
        : null

  const sourceStart = sourceElement?.dataset.sourceStart
  if (sourceStart === undefined) return

  emit('jumpToOffset', Number.parseInt(sourceStart, 10))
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

function hydrateSourceAnchors(): void {
  const candidateElements = previewRef.value?.querySelectorAll<HTMLElement>(
    'h1, h2, h3, h4, h5, h6, p, blockquote, li, table, pre, hr, .mermaid-wrap, .html-block',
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

  if (entry.type === 'hr') {
    return element.tagName === 'HR'
  }

  if (entry.type === 'html') {
    return element.classList.contains('html-block')
  }

  return false
}

async function refreshPreview(): Promise<void> {
  activeDiagram.value = null
  copyMessage.value = ''
  renderKey.value += 1
  await decoratePreview()
}

function scrollToSourceOffset(offset: number): void {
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

onMounted(() => {
  void decoratePreview()
})

// Render the preview again, with its source anchors, code controls, and diagrams, when the HTML or theme changes.
watch(
  () => [props.html, props.theme],
  async () => {
    await refreshPreview()
  },
)

defineExpose({ scrollToSourceOffset })
</script>

<template>
  <div class="preview-pane" :class="{ 'source-navigation-enabled': sourceNavigationEnabled }">
    <span v-if="sourceNavigationEnabled" class="pane-hint">Double-click to jump to source</span>
    <div ref="previewScroll" class="preview-scroll">
      <!-- eslint-disable vue/no-v-html -->
      <div
        :key="renderKey"
        ref="preview"
        class="rendered-md markdown-document markdown-document-theme--app"
        :class="{ 'show-code-line-numbers': codeLineNumbers }"
        @click="handleClick"
        @dblclick="handleDoubleClick"
        v-html="sanitizedHtml"
      ></div>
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

.pane-hint {
  position: absolute;
  z-index: 2;
  top: 10px;
  right: 14px;
  padding: 4px 8px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--panel);
  color: var(--text-muted);
  font-size: var(--font-size-ui-caption);
  pointer-events: none;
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
  cursor: pointer;
}

.source-navigation-enabled .rendered-md :deep(.preview-source-target:hover) {
  outline: 1px dashed color-mix(in srgb, var(--accent) 50%, transparent);
  outline-offset: 3px;
  border-radius: 3px;
}

.preview-scroll {
  flex: 1;
  overflow-y: auto;
  padding: clamp(20px, 4cqi, 36px) clamp(16px, 5cqi, 48px);
  background: var(--surface);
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
  .pane-hint {
    display: none;
  }

  .preview-scroll {
    padding: 20px var(--app-gutter) 32px;
  }
}
</style>
