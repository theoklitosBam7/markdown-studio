<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'

import type { Theme } from '@/types/editor'

import Modal from '@/components/base/Modal.vue'

import {
  EXPORT_MARGIN_LIMITS_MM,
  type ExportOrientation,
  type ExportPageSetup,
  type ExportPaperSize,
  type ExportPresentation,
  type ExportSession,
  hasHeaderFooterSpace,
  isValidExportMargin,
  MIN_HEADER_FOOTER_MARGIN_MM,
} from '../types/exportSettings'

type DiagnosticCode = ExportSession['diagnostics'][number]['code']
type HeaderFooterField = 'hasPageNumbers' | 'hasTitleHeader'
type MarginField = 'marginHorizontalMm' | 'marginVerticalMm'

const props = defineProps<{
  headerFooterUnavailableReason: string
  isDesktop: boolean
  pageSetup: ExportPageSetup
  persistenceError: null | string
  presentation: ExportPresentation
  session: ExportSession | null
}>()
const emit = defineEmits<{
  cancel: []
  confirm: []
  reset: []
  updatePageSetup: [patch: Partial<ExportPageSetup>]
  updatePresentation: [patch: Partial<ExportPresentation>]
  updateTitle: [title: string]
}>()

const marginFields: { key: MarginField; label: string }[] = [
  { key: 'marginVerticalMm', label: 'Top and bottom margins' },
  { key: 'marginHorizontalMm', label: 'Left and right margins' },
]
const headerFooterFields: { key: HeaderFooterField; label: string }[] = [
  { key: 'hasTitleHeader', label: 'Document title in the header' },
  { key: 'hasPageNumbers', label: 'Page numbers in the footer' },
]
const marginDrafts = shallowRef(createMarginDrafts())

const formatLabel = computed(() => (props.session?.format === 'html' ? 'HTML' : 'PDF'))
const hasPageRule = computed(
  () => props.session?.format === 'pdf' && props.pageSetup.paperSize !== 'browser-default',
)
// The typed margin counts before it is saved, so that the switches react at once.
const headerFooterReason = computed(() => {
  if (props.headerFooterUnavailableReason) return props.headerFooterUnavailableReason

  const marginVerticalMm = Number(marginDrafts.value.marginVerticalMm)
  return hasHeaderFooterSpace({ ...props.pageSetup, marginVerticalMm })
    ? ''
    : `The header and footer need top and bottom margins of ${MIN_HEADER_FOOTER_MARGIN_MM} mm or more.`
})
const canBrowserHideHeaderFooter = computed(
  () =>
    props.session?.format === 'pdf' &&
    !hasPageRule.value &&
    headerFooterReason.value === '' &&
    headerFooterFields.some(({ key }) => props.presentation[key]),
)
const canConfirm = computed(
  () =>
    props.session?.status === 'ready' &&
    (!hasPageRule.value || marginFields.every(({ key }) => isValidMarginDraft(key))),
)
const statusText = computed(() => {
  if (props.session?.status === 'preparing') return 'Preparing the document…'
  if (props.session?.status === 'exporting') return 'Exporting…'
  return ''
})
const failedContentNames: Record<DiagnosticCode, string> = {
  'math-render-failed': 'equation',
  'mermaid-render-failed': 'diagram',
}
const diagnosticsSummary = computed(() => {
  const diagnostics = props.session?.diagnostics ?? []
  const failures = Object.entries(failedContentNames).flatMap(([failedCode, name]) => {
    const count = diagnostics.filter(({ code }) => code === failedCode).length
    if (count === 0) return []
    return `${count} ${name}${count === 1 ? '' : 's'}`
  })
  const place = diagnostics.length === 1 ? 'in its place' : 'in place of each one'
  return `${failures.join(' and ')} could not be rendered. The export shows an error ${place}.`
})

watch(() => props.session === null, restoreMarginDrafts)
watch(
  () => props.pageSetup,
  (next, previous) => {
    // An unchanged margin keeps its draft, so another setting cannot replace an invalid value.
    for (const { key } of marginFields) {
      if (next[key] === previous[key]) continue
      marginDrafts.value = { ...marginDrafts.value, [key]: String(next[key]) }
    }
  },
)

function commitMargin(key: MarginField): void {
  if (isValidMarginDraft(key)) {
    emit('updatePageSetup', { [key]: Number(marginDrafts.value[key]) })
  }
}

function confirm(): void {
  if (canConfirm.value) emit('confirm')
}

function createMarginDrafts(): Record<MarginField, string> {
  return {
    marginHorizontalMm: String(props.pageSetup.marginHorizontalMm),
    marginVerticalMm: String(props.pageSetup.marginVerticalMm),
  }
}

function isValidMarginDraft(key: MarginField): boolean {
  const draft = marginDrafts.value[key]
  return draft !== '' && isValidExportMargin(Number(draft))
}

function reset(): void {
  // A reset to the values already saved does not change the props, so the watcher does not run.
  restoreMarginDrafts()
  emit('reset')
}

function restoreMarginDrafts(): void {
  marginDrafts.value = createMarginDrafts()
}

function updateMarginDraft(key: MarginField, event: Event): void {
  const { value } = event.target as HTMLInputElement
  marginDrafts.value = { ...marginDrafts.value, [key]: value }
}

function updateOrientation(event: Event): void {
  const { value } = event.target as HTMLSelectElement
  emit('updatePageSetup', { orientation: value as ExportOrientation })
}

function updatePaperSize(event: Event): void {
  const { value } = event.target as HTMLSelectElement
  emit('updatePageSetup', { paperSize: value as ExportPaperSize })
}

function updateSwitch(key: 'hasTableOfContents' | HeaderFooterField, event: Event): void {
  emit('updatePresentation', { [key]: (event.target as HTMLInputElement).checked })
}

function updateTheme(event: Event): void {
  emit('updatePresentation', { theme: (event.target as HTMLSelectElement).value as Theme })
}

function updateTitle(event: Event): void {
  emit('updateTitle', (event.target as HTMLInputElement).value)
}
</script>

<template>
  <Modal :is-open="session !== null" @close="emit('cancel')">
    <template #header="{ titleId }">
      <h2 :id="titleId">Export {{ formatLabel }}</h2>
    </template>
    <form v-if="session" class="export-settings" novalidate @submit.prevent="confirm">
      <fieldset class="export-settings__fields" :disabled="session.status === 'exporting'">
        <label class="export-settings__field">
          <span>Document title</span>
          <input
            name="title"
            type="text"
            autocomplete="off"
            :value="session.title"
            @input="updateTitle"
          />
        </label>

        <label class="export-settings__field">
          <span>Document theme</span>
          <select name="theme" :value="presentation.theme" @change="updateTheme">
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <label class="export-settings__switch">
          <input
            name="hasTableOfContents"
            type="checkbox"
            :checked="presentation.hasTableOfContents"
            @change="updateSwitch('hasTableOfContents', $event)"
          />
          <span>Table of contents</span>
        </label>

        <template v-if="session.format === 'pdf'">
          <label class="export-settings__field">
            <span>Paper size</span>
            <select name="paperSize" :value="pageSetup.paperSize" @change="updatePaperSize">
              <option v-if="!isDesktop" value="browser-default">Browser default</option>
              <option value="a4">A4</option>
              <option value="letter">Letter</option>
            </select>
          </label>

          <template v-if="hasPageRule">
            <label class="export-settings__field">
              <span>Orientation</span>
              <select name="orientation" :value="pageSetup.orientation" @change="updateOrientation">
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </label>
            <div v-for="field in marginFields" :key="field.key" class="export-settings__field">
              <label :for="`export-${field.key}`">{{ field.label }} (mm)</label>
              <input
                :id="`export-${field.key}`"
                :name="field.key"
                type="number"
                step="1"
                :min="EXPORT_MARGIN_LIMITS_MM.min"
                :max="EXPORT_MARGIN_LIMITS_MM.max"
                :value="marginDrafts[field.key]"
                :aria-invalid="!isValidMarginDraft(field.key)"
                :aria-describedby="
                  isValidMarginDraft(field.key) ? undefined : `export-${field.key}-error`
                "
                @change="commitMargin(field.key)"
                @input="updateMarginDraft(field.key, $event)"
              />
              <span
                v-if="!isValidMarginDraft(field.key)"
                :id="`export-${field.key}-error`"
                class="export-settings__field-error"
              >
                Enter a whole number from {{ EXPORT_MARGIN_LIMITS_MM.min }} to
                {{ EXPORT_MARGIN_LIMITS_MM.max }}.
              </span>
            </div>
          </template>

          <label
            v-for="field in headerFooterFields"
            :key="field.key"
            class="export-settings__switch"
          >
            <input
              :name="field.key"
              type="checkbox"
              :checked="presentation[field.key]"
              :disabled="headerFooterReason !== ''"
              :aria-describedby="headerFooterReason ? 'export-header-footer-reason' : undefined"
              @change="updateSwitch(field.key, $event)"
            />
            <span>{{ field.label }}</span>
          </label>
          <p
            v-if="headerFooterReason"
            id="export-header-footer-reason"
            class="export-settings__note"
          >
            {{ headerFooterReason }}
          </p>
        </template>
      </fieldset>

      <p v-if="session.format === 'html'" class="export-settings__note">
        Paper size, orientation, margins, header, and footer apply to PDF only.
      </p>
      <p v-else-if="!hasPageRule" class="export-settings__note">
        Select a paper size to set the orientation and margins.
      </p>
      <p v-else-if="!isDesktop" class="export-settings__note">
        The print settings in your browser can override these values.
      </p>
      <p v-if="canBrowserHideHeaderFooter" class="export-settings__note">
        Your browser can hide the header and footer if its print margins are too small.
      </p>
      <p
        v-if="presentation.hasTableOfContents && !session.hasContentsHeadings"
        class="export-settings__note"
      >
        This document has no headings of level 1 to 3, so it gets no table of contents.
      </p>

      <section v-if="session.diagnostics.length > 0" class="export-settings__warning">
        <p>{{ diagnosticsSummary }}</p>
        <ul>
          <li v-for="(diagnostic, index) in session.diagnostics" :key="index">
            {{ diagnostic.message }}
          </li>
        </ul>
      </section>
      <p v-if="session.errorMessage" class="export-settings__error" role="alert">
        {{ session.errorMessage }}
      </p>
      <p v-if="persistenceError" class="export-settings__error" role="alert">
        {{ persistenceError }} Changes apply to this session only.
      </p>

      <footer class="export-settings__actions">
        <button
          type="button"
          class="export-settings__reset"
          aria-label="Reset export settings"
          :disabled="session.status === 'exporting'"
          @click="reset"
        >
          Reset to defaults
        </button>
        <span class="export-settings__status" role="status">{{ statusText }}</span>
        <button
          type="button"
          aria-label="Cancel export"
          :disabled="session.status === 'exporting'"
          @click="emit('cancel')"
        >
          Cancel
        </button>
        <button type="submit" class="export-settings__confirm" :disabled="!canConfirm">
          Export
        </button>
      </footer>
    </form>
  </Modal>
</template>

<style scoped>
.export-settings,
.export-settings__fields {
  display: grid;
  gap: 12px;
}

.export-settings {
  font-size: 13px;
}

.export-settings__fields {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.export-settings__field {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
  align-items: center;
  gap: 4px 16px;
}

.export-settings__field input,
.export-settings__field select {
  width: 100%;
  min-height: 34px;
  padding: 0 8px;
  border: 1px solid var(--border-dark);
  border-radius: 6px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
}

.export-settings__switch {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 24px;
}

.export-settings__switch input {
  width: 16px;
  height: 16px;
  margin: 0;
  accent-color: var(--accent);
}

.export-settings__switch:has(input:disabled) {
  color: var(--text-muted);
}

.export-settings__field input[aria-invalid='true'] {
  border-color: var(--error-text);
}

.export-settings__field-error {
  grid-column: 2;
  color: var(--error-text);
  font-size: var(--font-size-ui-caption);
}

.export-settings__note,
.export-settings__warning p,
.export-settings__error {
  margin: 0;
  line-height: 1.5;
}

.export-settings__note,
.export-settings__status {
  color: var(--text-muted);
  font-size: var(--font-size-ui-caption);
}

.export-settings__warning,
.export-settings__error {
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 7px;
  overflow-wrap: anywhere;
}

.export-settings__warning {
  background: var(--panel);
}

.export-settings__warning ul {
  max-height: 120px;
  margin: 6px 0 0;
  padding-left: 18px;
  overflow-y: auto;
  color: var(--text-muted);
  font-size: var(--font-size-ui-caption);
  white-space: pre-wrap;
}

.export-settings__error {
  border-color: var(--error-border);
  background: var(--error-bg);
  color: var(--error-text);
}

.export-settings__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding-top: 4px;
}

.export-settings__status {
  flex: 1;
  text-align: right;
}

.export-settings__actions button {
  min-height: 34px;
  padding: 0 14px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  cursor: pointer;
}

.export-settings__actions button:not(.export-settings__confirm):hover:not(:disabled) {
  border-color: var(--border-dark);
  background: var(--panel);
}

.export-settings__actions button:disabled {
  cursor: default;
  opacity: 0.5;
}

.export-settings__actions .export-settings__confirm {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--accent-contrast);
  font-weight: 600;
}

.export-settings input:focus-visible,
.export-settings select:focus-visible,
.export-settings button:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}

@media (max-width: 700px) {
  .export-settings__field input,
  .export-settings__field select {
    font-size: 16px;
  }
}
</style>
