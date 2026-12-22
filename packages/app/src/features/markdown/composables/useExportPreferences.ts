import type { ShallowRef } from 'vue'

import { readonly, shallowRef } from 'vue'

import { isExpectedStorageError } from '@/utils/storageError'

import {
  DEFAULT_EXPORT_PAGE_SETUP,
  DEFAULT_EXPORT_PRESENTATION,
  type ExportPageSetup,
  type ExportPresentation,
  type ExportRuntime,
  parseExportPageSetup,
  parseExportPresentation,
} from '../types/exportSettings'

const STORAGE_KEY = 'markdown-studio:export-preferences'
const READ_ERROR_MESSAGE = 'Could not restore export settings.'
const WRITE_ERROR_MESSAGE = 'Could not save export settings.'

export interface ExportPreferences {
  pageSetup: Readonly<ShallowRef<ExportPageSetup>>
  persistenceError: Readonly<ShallowRef<null | string>>
  presentation: Readonly<ShallowRef<ExportPresentation>>
  updatePageSetup(patch: Partial<ExportPageSetup>): void
  updatePresentation(patch: Partial<ExportPresentation>): void
}

interface ExportPreferenceState extends ExportPreferences {
  reset(): void
}

interface StoredExportPreferences {
  pageSetup: ExportPageSetup
  presentation: ExportPresentation
}

export function useExportPreferences(runtime: ExportRuntime): ExportPreferenceState {
  const defaults: StoredExportPreferences = {
    pageSetup: DEFAULT_EXPORT_PAGE_SETUP[runtime],
    presentation: DEFAULT_EXPORT_PRESENTATION,
  }
  const pageSetup = shallowRef(defaults.pageSetup)
  const presentation = shallowRef(defaults.presentation)
  const persistenceError = shallowRef<null | string>(null)

  try {
    const restored = restorePreferences(runtime) ?? defaults
    pageSetup.value = restored.pageSetup
    presentation.value = restored.presentation
  } catch (error) {
    if (!isExpectedStorageError(error)) throw error
    persistenceError.value = READ_ERROR_MESSAGE
  }

  function commit(next: Partial<StoredExportPreferences>): void {
    if (next.pageSetup) pageSetup.value = next.pageSetup
    if (next.presentation) presentation.value = next.presentation
    persistenceError.value = writePreferences({
      pageSetup: pageSetup.value,
      presentation: presentation.value,
    })
  }

  return {
    pageSetup: readonly(pageSetup),
    persistenceError: readonly(persistenceError),
    presentation: readonly(presentation),
    reset: () => commit(defaults),
    updatePageSetup: (patch) => commit({ pageSetup: { ...pageSetup.value, ...patch } }),
    updatePresentation: (patch) => commit({ presentation: { ...presentation.value, ...patch } }),
  }
}

function restorePreferences(runtime: ExportRuntime): null | StoredExportPreferences {
  const rawRecord = window.localStorage.getItem(STORAGE_KEY)
  if (rawRecord === null) return null

  try {
    const record = JSON.parse(rawRecord) as {
      pageSetup?: unknown
      presentation?: unknown
      version?: unknown
    } | null
    if (record?.version !== 1) return null

    return {
      pageSetup: parseExportPageSetup(record.pageSetup, runtime),
      presentation: parseExportPresentation(record.presentation),
    }
  } catch (error) {
    if (error instanceof SyntaxError) return null
    throw error
  }
}

function writePreferences(preferences: StoredExportPreferences): null | string {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...preferences, version: 1 }))
    return null
  } catch (error) {
    if (!isExpectedStorageError(error)) throw error
    return WRITE_ERROR_MESSAGE
  }
}
