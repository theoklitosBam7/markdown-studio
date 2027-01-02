<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, shallowRef, useTemplateRef } from 'vue'
import { useRoute } from 'vue-router'

import type { Theme } from '@/types/editor'

import {
  cleanupPrintJob,
  readPrintJob,
  readPrintJobFromWindowName,
} from '@/features/markdown/composables/useDocumentExport'
import { createCanvasCss, createPageRule } from '@/features/markdown/rendered-document'

const route = useRoute()
const printRef = useTemplateRef<HTMLElement>('printRoot')
const bodyHtml = shallowRef('')
const title = shallowRef('Markdown Export')
const errorMessage = shallowRef('')
const pageRule = shallowRef('')
const theme = shallowRef<Theme>('light')
// The app fades its background color, and the browser could print a color from the fade.
const pageCss = computed(() =>
  [createCanvasCss(theme.value), 'body { transition: none; }', pageRule.value].join('\n'),
)

const jobId = typeof route.query.job === 'string' ? route.query.job : null
let cleanedUp = false

onMounted(async () => {
  if (!jobId) {
    errorMessage.value = 'The export job is missing.'
    return
  }

  const payload = readPrintJob(jobId) ?? readPrintJobFromWindowName(jobId)
  if (!payload) {
    errorMessage.value = 'The export job is no longer available.'
    return
  }

  bodyHtml.value = payload.bodyHtml
  pageRule.value = createPageRule(payload)
  theme.value = payload.presentation.theme
  title.value = payload.title
  document.title = `${payload.title} - Print`

  window.addEventListener('afterprint', handleAfterPrint, { once: true })

  await nextTick()
  await nextTick()

  if (printRef.value) {
    await waitForAssets(printRef.value)
  }

  window.print()
})

onBeforeUnmount(() => {
  window.removeEventListener('afterprint', handleAfterPrint)
  cleanup()
})

function cleanup(): void {
  if (!jobId || cleanedUp) return

  cleanupPrintJob(jobId)
  cleanedUp = true
}

function handleAfterPrint(): void {
  cleanup()
  window.close()
}

/**
 * Waits at most 5 seconds for images, which can come from a slow external server.
 * Fonts have no limit because equations print incorrectly without them. A failed font request
 * also ends the wait.
 */
async function waitForAssets(root: HTMLElement): Promise<void> {
  // Browsers request a font when the layout first needs it.
  root.getBoundingClientRect()
  const pendingImages = [...root.querySelectorAll('img')].filter((image) => !image.complete)

  await Promise.all([
    document.fonts.ready,
    Promise.race([
      Promise.all(
        pendingImages.map(
          (image) =>
            new Promise<void>((resolve) => {
              image.addEventListener('error', () => resolve(), { once: true })
              image.addEventListener('load', () => resolve(), { once: true })
            }),
        ),
      ),
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, 5000)
      }),
    ]),
  ])
}
</script>

<template>
  <main class="print-view">
    <component :is="'style'">{{ pageCss }}</component>
    <!-- eslint-disable vue/no-v-html -->
    <article
      v-if="!errorMessage"
      ref="printRoot"
      class="print-view__document markdown-document"
      :class="`markdown-document-theme--${theme}`"
      v-html="bodyHtml"
    ></article>
    <section v-else class="print-view__error">
      <h1 class="print-view__title">{{ title }}</h1>
      <p>{{ errorMessage }}</p>
    </section>
  </main>
</template>

<style>
@import 'katex/dist/katex.min.css';
@import '@/features/markdown/styles/markdown-document.css';
</style>

<style scoped>
.print-view {
  min-height: 100vh;
  padding: 32px 24px 56px;
}

.print-view__document {
  background: var(--md-doc-bg);
  border: 1px solid var(--md-doc-border);
  border-radius: 18px;
  box-shadow: 0 18px 40px rgba(26, 24, 20, 0.08);
  padding: 48px 56px;
}

.print-view__error {
  max-width: 640px;
  margin: 64px auto 0;
  border: 1px solid #e2ddd5;
  border-radius: 18px;
  background: #ffffff;
  padding: 32px;
  color: #1a1814;
  font-family: 'DM Sans', sans-serif;
}

.print-view__title {
  margin-bottom: 12px;
  font-family: 'Fraunces', serif;
  font-weight: 400;
}

@media print {
  .print-view {
    padding: 0;
  }

  .print-view__document,
  .print-view__error {
    border: none;
    border-radius: 0;
    box-shadow: none;
    padding: 0;
  }
}
</style>
