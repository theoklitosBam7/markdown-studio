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
  documentPath?: null | string
  html: string
  sourceMap: MarkdownSourceMapEntry[]
  sourceNavigationEnabled?: boolean
  theme: Theme
}

const props = withDefaults(defineProps<Props>(), {
  documentPath: null,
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
const activeDiagram = shallowRef<{
  diagram: RenderedDiagram
  entry: MarkdownSourceMapEntry | undefined
  trigger: HTMLButtonElement
} | null>(null)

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

const sanitizedHtml = computed(() =>
  sanitizeRenderedMarkdownPreviewHtml(
    props.html,
    desktop.value.isDesktop ? 'desktop' : 'web',
    props.documentPath,
  ),
)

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
  renderKey.value += 1
  await renderDiagrams()
}

async function renderDiagrams(): Promise<void> {
  await nextTick()
  hydrateSourceAnchors()
  if (previewRef.value) {
    await renderMermaidBlocks(previewRef.value, props.theme, addDiagramControl)
  }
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
  void renderDiagrams()
})

// Watch for HTML or theme changes and trigger mermaid rendering.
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
        @click="handleClick"
        @dblclick="handleDoubleClick"
        v-html="sanitizedHtml"
      ></div>
    </div>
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
