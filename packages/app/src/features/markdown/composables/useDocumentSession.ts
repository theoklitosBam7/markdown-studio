import type { AppCommand, DesktopDocumentHandle } from '@markdown-studio/desktop-contract/types'

import type { ActiveDocumentKind } from '@/types/document'

import {
  computed,
  type ComputedRef,
  type DeepReadonly,
  readonly,
  shallowRef,
  type ShallowRef,
  watch,
} from 'vue'

import { resolveDocumentKind } from '@/utils/documentKind'

import { useDocumentActions } from './useDocumentActions'

const LF = '\n'

interface UseDocumentSessionOptions {
  content: DeepReadonly<ShallowRef<string>>
  replaceContent: (value: string) => void
}

interface UseDocumentSessionReturn {
  canOpenDocuments: ComputedRef<boolean>
  canSaveDocuments: ComputedRef<boolean>
  checkForDiskChanges: () => Promise<void>
  currentPath: DeepReadonly<ShallowRef<null | string>>
  displayName: ComputedRef<string>
  documentKind: DeepReadonly<ShallowRef<ActiveDocumentKind>>
  fileContent: ComputedRef<string>
  handleAppCommand: (command: AppCommand) => Promise<void>
  isDesktop: ComputedRef<boolean>
  isDirty: ComputedRef<boolean>
  lineEnding: DeepReadonly<ShallowRef<string>>
  loadExampleDocument: (input: { content: string; title: string }) => Promise<void>
  openDocument: () => Promise<void>
  openDocumentHandle: (loadHandle: () => Promise<DesktopDocumentHandle | null>) => Promise<void>
  restoreDraft: (input: { content: string; label: string; lineEnding?: string }) => Promise<void>
  restoreLastOpenedDocument: () => Promise<void>
  restoreWorkspaceDraft: (input: {
    content: string
    label: string
    path: null | string
    savedContent: string
  }) => Promise<void>
  savedContent: DeepReadonly<ShallowRef<string>>
  saveDocument: () => Promise<void>
  saveDocumentAs: () => Promise<void>
  startNewDocument: (options?: { discardConfirmed: boolean }) => Promise<void>
  statusText: ComputedRef<string>
}

export function useDocumentSession(options: UseDocumentSessionOptions): UseDocumentSessionReturn {
  const documents = useDocumentActions()
  const currentPath = shallowRef<null | string>(null)
  const currentModifiedAt = shallowRef(0)
  const documentKind = shallowRef<ActiveDocumentKind>('markdown')
  const draftLabel = shallowRef<null | string>(null)
  const lastAction = shallowRef('Ready')
  // The text in the file, with its own line endings. The editor's text area always uses LF.
  const savedContent = shallowRef(options.content.value)
  const lineEnding = shallowRef(LF)

  const { canOpenDocuments, canSaveDocuments, isDesktop } = documents
  const savedEditorText = computed(() => toEditorText(savedContent.value))
  const isDirty = computed(() => options.content.value !== savedEditorText.value)
  // An unedited document keeps its exact text, because a file can contain mixed line endings.
  const fileContent = computed(() =>
    isDirty.value ? options.content.value.replaceAll(LF, lineEnding.value) : savedContent.value,
  )
  const displayName = computed(() =>
    currentPath.value ? getFileName(currentPath.value) : (draftLabel.value ?? 'Untitled.md'),
  )
  const statusText = computed(() => {
    const dirtySuffix = isDirty.value ? ' • Edited' : ''
    return `${lastAction.value}${dirtySuffix}`
  })

  function syncDocumentTitle(): void {
    if (typeof document === 'undefined') return

    document.title = `${displayName.value}${isDirty.value ? ' •' : ''} · Markdown Studio`
    document.documentElement.dataset.desktop = String(isDesktop.value)
    document.documentElement.toggleAttribute('data-document-dirty', isDirty.value)
    document.documentElement.dataset.documentName = displayName.value
  }

  function replaceDocumentText(text: string, savedText = text): void {
    lineEnding.value = findPredominantLineEnding(savedText) ?? findPredominantLineEnding(text) ?? LF
    options.replaceContent(toEditorText(text))
    savedContent.value = savedText
  }

  async function confirmDiscardChanges(): Promise<boolean> {
    if (!isDirty.value || typeof window === 'undefined') {
      return true
    }

    return window.confirm('Discard unsaved changes?')
  }

  function applyDocument(handle: DesktopDocumentHandle): void {
    const kind = resolveDocumentKind(handle.path)
    const name = getFileName(handle.path)

    replaceDocumentText(handle.content)
    currentPath.value = handle.path
    currentModifiedAt.value = handle.modifiedAt
    documentKind.value = kind
    draftLabel.value = null
    lastAction.value = kind === 'html' ? `Opened ${name} (read-only)` : `Opened ${name}`
    syncDocumentTitle()
  }

  async function openDocument(): Promise<void> {
    if (!(await confirmDiscardChanges())) return

    const opened = await documents.open()
    if (!opened) return

    applyDocument(opened)
  }

  async function openDocumentHandle(
    loadHandle: () => Promise<DesktopDocumentHandle | null>,
  ): Promise<void> {
    if (!(await confirmDiscardChanges())) return

    const handle = await loadHandle()
    if (!handle) return

    applyDocument(handle)
  }

  async function checkForDiskChanges(): Promise<void> {
    if (!currentPath.value) return

    const check = await documents.checkModification({
      modifiedAt: currentModifiedAt.value,
      path: currentPath.value,
    })

    if (check.status === 'unchanged') return

    if (check.status === 'missing') {
      lastAction.value = 'This file no longer exists on disk.'
      return
    }

    if (isDirty.value) {
      lastAction.value = 'This file changed on disk. Saving will overwrite it.'
      return
    }

    replaceDocumentText(check.document.content)
    currentModifiedAt.value = check.document.modifiedAt
    lastAction.value = 'Reloaded from disk'
  }

  async function confirmSafeToSave(): Promise<boolean> {
    if (!currentPath.value) return true

    const check = await documents.checkModification({
      modifiedAt: currentModifiedAt.value,
      path: currentPath.value,
    })

    if (check.status === 'unchanged' || check.status === 'missing') {
      if (check.status === 'missing') {
        lastAction.value = 'This file no longer exists on disk.'
      }
      return true
    }

    if (check.document.content === savedContent.value) {
      currentModifiedAt.value = check.document.modifiedAt
      return true
    }

    if (!isDirty.value) {
      replaceDocumentText(check.document.content)
      currentModifiedAt.value = check.document.modifiedAt
      lastAction.value = 'Reloaded from disk'
      syncDocumentTitle()
      return false
    }

    const warning = 'This file changed on disk. Saving will overwrite it.'
    lastAction.value = warning
    if (typeof window === 'undefined' || !window.confirm(warning)) return false

    currentModifiedAt.value = check.document.modifiedAt
    return true
  }

  async function rememberSavedModification(): Promise<void> {
    if (!currentPath.value) return

    const check = await documents.checkModification({
      modifiedAt: currentModifiedAt.value,
      path: currentPath.value,
    })

    if (check.status === 'changed') {
      currentModifiedAt.value = check.document.modifiedAt
    }
  }

  async function restoreDraft(input: {
    content: string
    label: string
    lineEnding?: string
  }): Promise<void> {
    if (!(await confirmDiscardChanges())) return

    replaceDocumentText(input.content, '')
    // The draft text can be a single line, which does not show the line ending of the file.
    if (input.lineEnding) lineEnding.value = input.lineEnding
    currentPath.value = null
    documentKind.value = resolveDocumentKind(input.label)
    draftLabel.value = input.label || 'Untitled.md'
    lastAction.value = 'Restored local draft'
    syncDocumentTitle()
  }

  async function restoreWorkspaceDraft(input: {
    content: string
    label: string
    path: null | string
    savedContent: string
  }): Promise<void> {
    if (!(await confirmDiscardChanges())) return

    replaceDocumentText(input.content, input.savedContent)
    currentPath.value = input.path
    currentModifiedAt.value = 0
    documentKind.value = resolveDocumentKind(input.path ?? input.label)
    draftLabel.value = input.path ? null : input.label || 'Untitled.md'
    lastAction.value = 'Restored unsaved changes'
    syncDocumentTitle()
  }

  async function restoreLastOpenedDocument(): Promise<void> {
    const restored = await documents.restoreLastOpened()
    if (!restored) return

    replaceDocumentText(restored.content)
    currentPath.value = restored.path
    currentModifiedAt.value = restored.modifiedAt
    documentKind.value = resolveDocumentKind(restored.path)
    draftLabel.value = null
    lastAction.value = `Restored ${getFileName(restored.path)}`
    syncDocumentTitle()
  }

  async function loadExampleDocument(input: { content: string; title: string }): Promise<void> {
    await documents.clearCurrentDocumentReference()
    replaceDocumentText(input.content)
    currentPath.value = null
    documentKind.value = 'markdown'
    draftLabel.value = null
    lastAction.value = `Loaded example: ${input.title}`
    syncDocumentTitle()
  }

  async function saveDocument(): Promise<void> {
    if (documentKind.value === 'html') return
    if (!(await confirmSafeToSave())) return

    const text = fileContent.value
    const saved = await documents.save({
      content: text,
      path: currentPath.value,
    })

    if (!saved) return

    currentPath.value = saved.path
    draftLabel.value = null
    savedContent.value = text
    lastAction.value = `Saved ${getFileName(saved.path)}`
    await rememberSavedModification()
    syncDocumentTitle()
  }

  async function saveDocumentAs(): Promise<void> {
    if (documentKind.value === 'html') return

    const text = fileContent.value
    const saved = await documents.saveAs({
      content: text,
      suggestedPath: currentPath.value ?? displayName.value,
    })

    if (!saved) return

    currentPath.value = saved.path
    draftLabel.value = null
    savedContent.value = text
    lastAction.value = `Saved ${getFileName(saved.path)}`
    await rememberSavedModification()
    syncDocumentTitle()
  }

  async function startNewDocument(request?: { discardConfirmed: boolean }): Promise<void> {
    if (!request?.discardConfirmed && !(await confirmDiscardChanges())) return

    await documents.clearCurrentDocumentReference()
    replaceDocumentText('')
    currentPath.value = null
    documentKind.value = 'markdown'
    draftLabel.value = null
    lastAction.value = 'Started a new document'
    syncDocumentTitle()
  }

  async function handleAppCommand(command: AppCommand): Promise<void> {
    switch (command) {
      case 'document:open':
        await openDocument()
        return
      case 'document:save':
        await saveDocument()
        return
      case 'document:saveAs':
        await saveDocumentAs()
        return
      default:
        console.warn(`Unhandled app command: ${command}`)
    }
  }

  syncDocumentTitle()
  watch([displayName, isDirty, isDesktop], syncDocumentTitle, { immediate: true })

  return {
    canOpenDocuments,
    canSaveDocuments,
    checkForDiskChanges,
    currentPath: readonly(currentPath),
    displayName,
    documentKind: readonly(documentKind),
    fileContent,
    handleAppCommand,
    isDesktop,
    isDirty,
    lineEnding: readonly(lineEnding),
    loadExampleDocument,
    openDocument,
    openDocumentHandle,
    restoreDraft,
    restoreLastOpenedDocument,
    restoreWorkspaceDraft,
    savedContent: readonly(savedContent),
    saveDocument,
    saveDocumentAs,
    startNewDocument,
    statusText,
  }
}

/** Finds the most frequent line ending, so that a save changes the fewest lines of a mixed file. */
function findPredominantLineEnding(text: string): string | undefined {
  const counts = new Map<string, number>()
  for (const [lineEnding] of text.matchAll(/\r\n|\r|\n/g)) {
    counts.set(lineEnding, (counts.get(lineEnding) ?? 0) + 1)
  }
  // The sort is stable, so the first line ending in the text wins when the counts are equal.
  return [...counts].sort(([, a], [, b]) => b - a)[0]?.[0]
}

function getFileName(filePath: string): string {
  return filePath.split(/[\\/]/).pop() ?? filePath
}

function toEditorText(text: string): string {
  return text.replace(/\r\n|\r/g, LF)
}
