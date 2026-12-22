import type { ShallowRef } from 'vue'

import { readonly, shallowRef } from 'vue'

import { isExpectedStorageError } from '@/utils/storageError'

import {
  DEFAULT_EXPORT_PAGE_SETUP,
  type ExportPageSetup,
  type ExportRuntime,
  parseExportPageSetup,
} from '../types/exportSettings'

const STORAGE_KEY = 'markdown-studio:export-preferences'
const READ_ERROR_MESSAGE = 'Could not restore export settings.'
const WRITE_ERROR_MESSAGE = 'Could not save export settings.'

export interface ExportPreferences {
  pageSetup: Readonly<ShallowRef<ExportPageSetup>>
  persistenceError: Readonly<ShallowRef<null | string>>
  updatePageSetup(patch: Partial<ExportPageSetup>): void
}

interface ExportPreferenceState extends ExportPreferences {
  reset(): void
}

export function useExportPreferences(runtime: ExportRuntime): ExportPreferenceState {
  const pageSetup = shallowRef(DEFAULT_EXPORT_PAGE_SETUP[runtime])
  const persistenceError = shallowRef<null | string>(null)

  try {
    pageSetup.value = restorePageSetup(runtime)
  } catch (error) {
    if (!isExpectedStorageError(error)) throw error
    persistenceError.value = READ_ERROR_MESSAGE
  }

  function commit(next: ExportPageSetup): void {
    pageSetup.value = next
    persistenceError.value = writePageSetup(next)
  }

  return {
    pageSetup: readonly(pageSetup),
    persistenceError: readonly(persistenceError),
    reset: () => commit(DEFAULT_EXPORT_PAGE_SETUP[runtime]),
    updatePageSetup: (patch) => commit({ ...pageSetup.value, ...patch }),
  }
}

function restorePageSetup(runtime: ExportRuntime): ExportPageSetup {
  const rawRecord = window.localStorage.getItem(STORAGE_KEY)
  if (rawRecord === null) return DEFAULT_EXPORT_PAGE_SETUP[runtime]

  try {
    const record = JSON.parse(rawRecord) as { pageSetup?: unknown; version?: unknown } | null
    return parseExportPageSetup(record?.version === 1 ? record.pageSetup : null, runtime)
  } catch (error) {
    if (error instanceof SyntaxError) return DEFAULT_EXPORT_PAGE_SETUP[runtime]
    throw error
  }
}

function writePageSetup(pageSetup: ExportPageSetup): null | string {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ pageSetup, version: 1 }))
    return null
  } catch (error) {
    if (!isExpectedStorageError(error)) throw error
    return WRITE_ERROR_MESSAGE
  }
}
