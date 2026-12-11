<script setup lang="ts">
import {
  Copy,
  Download,
  Fullscreen,
  Maximize,
  Minus,
  Plus,
  RotateCcw,
  SquareCode,
  X,
} from '@lucide/vue'
import { computed, onMounted, shallowRef, useTemplateRef } from 'vue'

import type { RenderedDiagram } from '../rendered-document'

const props = defineProps<{ canJump: boolean; diagram: RenderedDiagram }>()
const emit = defineEmits<{ close: []; jump: [] }>()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const panel = useTemplateRef<HTMLDivElement>('panel')
const svg = new XMLSerializer().serializeToString(props.diagram.svg)
const imageUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
const message = shallowRef('')
const fullscreenAvailable = document.fullscreenEnabled
const fullscreen = shallowRef(false)
const fullscreenLabel = computed(() => (fullscreen.value ? 'Exit fullscreen' : 'Enter fullscreen'))
const zoom = shallowRef(1)
const x = shallowRef(0)
const y = shallowRef(0)
const transform = computed(() => `translate(${x.value}px, ${y.value}px) scale(${zoom.value})`)
let dragStart: { id: number; x: number; y: number } | undefined

onMounted(() => dialog.value?.showModal())

function changeZoom(factor: number): void {
  const next = Math.min(16, Math.max(0.1, zoom.value * factor))
  x.value *= next / zoom.value
  y.value *= next / zoom.value
  zoom.value = next
}

async function copySource(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.diagram.source)
    message.value = 'Source copied'
  } catch {
    message.value = 'Cannot copy source. Check clipboard permissions.'
  }
}

function fit(): void {
  zoom.value = 1
  x.value = 0
  y.value = 0
}

function handleKey(event: KeyboardEvent): void {
  if (event.metaKey || event.ctrlKey || event.altKey) return
  switch (event.key) {
    case '-':
      changeZoom(0.8)
      break
    case '+':
    case '=':
      changeZoom(1.25)
      break
    case '0':
      fit()
      break
    case 'ArrowDown':
      y.value += 40
      break
    case 'ArrowLeft':
      x.value -= 40
      break
    case 'ArrowRight':
      x.value += 40
      break
    case 'ArrowUp':
      y.value -= 40
      break
    case 'Escape':
      emit('close')
      break
    default:
      return
  }
  event.preventDefault()
}

function pan(event: PointerEvent): void {
  if (!dragStart || dragStart.id !== event.pointerId) return
  x.value = event.clientX - dragStart.x
  y.value = event.clientY - dragStart.y
}

function startDrag(event: PointerEvent): void {
  if (!event.isPrimary || event.button !== 0 || !(event.currentTarget instanceof HTMLElement))
    return
  event.currentTarget.setPointerCapture(event.pointerId)
  dragStart = { id: event.pointerId, x: event.clientX - x.value, y: event.clientY - y.value }
}

function syncFullscreen(): void {
  fullscreen.value = document.fullscreenElement === panel.value
}

async function toggleFullscreen(): Promise<void> {
  try {
    if (fullscreen.value) await document.exitFullscreen()
    else await panel.value?.requestFullscreen()
  } catch {
    message.value = 'Fullscreen is unavailable.'
  }
}
</script>

<template>
  <dialog
    ref="dialog"
    aria-label="Diagram viewer"
    @keydown.stop="handleKey"
    @cancel.prevent="emit('close')"
  >
    <div ref="panel" class="panel" @fullscreenchange="syncFullscreen">
      <header>
        <h2>Mermaid diagram</h2>
        <button
          v-if="fullscreenAvailable"
          type="button"
          :aria-label="fullscreenLabel"
          :title="fullscreenLabel"
          @click="toggleFullscreen"
        >
          <Fullscreen :size="17" />
        </button>
        <button type="button" aria-label="Close diagram" title="Close (Esc)" @click="emit('close')">
          <X :size="18" />
        </button>
      </header>
      <div
        class="viewport"
        @pointerdown="startDrag"
        @pointermove="pan"
        @lostpointercapture="dragStart = undefined"
      >
        <img :src="imageUrl" alt="Mermaid diagram" draggable="false" :style="{ transform }" />
      </div>
      <footer>
        <div class="controls">
          <button type="button" aria-label="Zoom out" title="Zoom out (-)" @click="changeZoom(0.8)">
            <Minus :size="16" />
          </button>
          <output>{{ Math.round(zoom * 100) }}%</output>
          <button type="button" aria-label="Zoom in" title="Zoom in (+)" @click="changeZoom(1.25)">
            <Plus :size="16" />
          </button>
          <button
            type="button"
            aria-label="Fit to viewport"
            title="Fit to viewport (0)"
            @click="fit"
          >
            <Maximize :size="16" />Fit
          </button>
          <button type="button" aria-label="Reset view" title="Reset view" @click="fit">
            <RotateCcw :size="16" />
          </button>
        </div>
        <div class="controls">
          <button type="button" aria-label="Copy source" @click="copySource">
            <Copy :size="15" />Copy source
          </button>
          <button v-if="canJump" type="button" aria-label="Jump to source" @click="emit('jump')">
            <SquareCode :size="15" />Jump to source
          </button>
          <a :href="imageUrl" download="diagram.svg" aria-label="Download SVG"
            ><Download :size="15" />SVG</a
          >
        </div>
      </footer>
      <p role="status">{{ message || 'Drag or use arrow keys to pan. Use + and − to zoom.' }}</p>
    </div>
  </dialog>
</template>

<style scoped>
dialog {
  margin: auto;
  width: 94vw;
  height: 90dvh;
  padding: 0;
  border-radius: 14px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
}
dialog::backdrop {
  background: rgb(10 20 16 / 55%);
}
.panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--surface);
}
header,
footer,
.controls {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
header,
footer {
  padding: 12px 16px;
}
footer {
  justify-content: space-between;
}
output {
  width: 52px;
  text-align: center;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
p {
  text-align: center;
  margin: 0 12px 12px;
  color: var(--text-muted);
  font-size: var(--font-size-ui-caption);
}
h2 {
  font:
    400 21px 'Fraunces',
    serif;
  margin-right: auto;
}
button,
a {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  justify-content: center;
  min-height: 34px;
  padding: 0 9px;
  background: var(--surface);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 7px;
  cursor: pointer;
  font:
    500 13px 'DM Sans',
    sans-serif;
  text-decoration: none;
}
button:hover,
a:hover {
  border-color: var(--accent);
}
.viewport {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  background: var(--panel);
  border-block: 1px solid var(--border);
  padding: 24px;
  touch-action: none;
  cursor: grab;
  user-select: none;
}
.viewport:active {
  cursor: grabbing;
}
img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
}
@media (max-width: 780px) {
  footer,
  .controls {
    justify-content: center;
  }
  footer {
    padding: 10px 4px;
  }
  button,
  a {
    padding: 0 6px;
    font-size: 12px;
  }
}
</style>
