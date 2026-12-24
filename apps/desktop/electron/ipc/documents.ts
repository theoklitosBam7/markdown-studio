import type {
  DesktopDocumentFolderAddResult,
  DesktopDocumentHandle,
  DesktopWorkspaceDraft,
} from '@markdown-studio/desktop-contract/types'

import {
  DOCUMENTS_CHECK_MODIFICATION_CHANNEL,
  DOCUMENTS_CLEAR_LAST_OPENED_CHANNEL,
  DOCUMENTS_CLEAR_WORKSPACE_DRAFT_CHANNEL,
  DOCUMENTS_OPEN_CHANNEL,
  DOCUMENTS_OPEN_PATH_CHANNEL,
  DOCUMENTS_RESTORE_LAST_OPENED_CHANNEL,
  DOCUMENTS_RESTORE_WORKSPACE_DRAFT_CHANNEL,
  DOCUMENTS_SAVE_AS_CHANNEL,
  DOCUMENTS_SAVE_CHANNEL,
  DOCUMENTS_SAVE_WORKSPACE_DRAFT_CHANNEL,
  EDITING_INSERT_TEXT_CHANNEL,
  EXPORTS_HTML_CHANNEL,
  EXPORTS_PDF_CHANNEL,
  FOLDERS_ADD_CHANNEL,
  FOLDERS_LIST_CHANNEL,
  FOLDERS_REMOVE_CHANNEL,
  FOLDERS_RESTORE_CHANNEL,
  HTML_PREVIEW_RELEASE_ASSET_GRANT_CHANNEL,
  HTML_PREVIEW_REQUEST_ASSET_GRANT_CHANNEL,
  IMAGES_SAVE_CHANNEL,
  SHELL_OPEN_EXTERNAL_CHANNEL,
} from '@markdown-studio/desktop-contract/channels'
import {
  assertDocumentCheckInput,
  assertDocumentFolderPaths,
  assertExportInput,
  assertExternalUrl,
  assertFolderId,
  assertFolderListInput,
  assertHtmlPreviewAssetGrantRequest,
  assertHtmlPreviewGrantId,
  assertSaveAsInput,
  assertSaveImageInput,
  assertSaveInput,
  assertWorkspaceDraft,
  assertWorkspaceDraftInput,
  getDefaultExportPath,
  getDefaultMarkdownPath,
} from '@markdown-studio/desktop-contract/validation'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

import type { HtmlPreviewAssetGrants } from '../html-asset-protocol'

import { createHtmlPreviewAssetGrants } from '../html-asset-protocol'
import {
  checkDocumentModification,
  createDocumentFolderRegistry,
  type DocumentFolderRegistry,
  type DocumentFolderStore,
  readDocumentModificationTime,
} from './folders'
import { saveImage } from './images'

const HTML_FILTERS = [
  { extensions: ['html'], name: 'HTML Files' },
  { extensions: ['*'], name: 'All Files' },
]
const MARKDOWN_FILTERS = [
  { extensions: ['md', 'markdown', 'mdown', 'txt'], name: 'Markdown Files' },
  { extensions: ['*'], name: 'All Files' },
]
const HTML_OPEN_FILTERS = [
  { extensions: ['html', 'htm'], name: 'HTML Documents' },
  ...MARKDOWN_FILTERS,
]
const PDF_FILTERS = [
  { extensions: ['pdf'], name: 'PDF Files' },
  { extensions: ['*'], name: 'All Files' },
]
const DOCUMENT_STATE_FILE = 'document-state.json'
/** The only local file that each PDF export window can read, by its web contents ID. */
const exportDocumentUrls = new Map<number, string>()

interface DocumentState {
  documentFolderPaths?: string[]
  lastOpenedPath?: string
  workspaceDraft?: DesktopWorkspaceDraft
}

export async function exportHtml(
  mainWindow: BrowserWindow,
  payload: unknown,
): Promise<{ path: string } | null> {
  const input = assertExportInput(payload)
  const result = await dialog.showSaveDialog(mainWindow, {
    defaultPath: getDefaultExportPath('html', input.suggestedPath),
    filters: HTML_FILTERS,
  })

  if (result.canceled || !result.filePath) {
    return null
  }

  try {
    await writeFile(result.filePath, input.documentHtml, 'utf8')
    return { path: result.filePath }
  } catch {
    throw new Error(`Failed to export HTML: ${result.filePath}`)
  }
}

export async function exportPdf(
  mainWindow: BrowserWindow,
  payload: unknown,
): Promise<{ path: string } | null> {
  const input = assertExportInput(payload)
  const result = await dialog.showSaveDialog(mainWindow, {
    defaultPath: getDefaultExportPath('pdf', input.suggestedPath),
    filters: PDF_FILTERS,
  })

  if (result.canceled || !result.filePath) {
    return null
  }

  const exportWindow = new BrowserWindow({
    backgroundColor: '#ffffff',
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  }) as BrowserWindow
  const { id: webContentsId, session } = exportWindow.webContents
  let temporaryDirectory: null | string = null

  try {
    temporaryDirectory = await mkdtemp(join(app.getPath('temp'), 'markdown-studio-export-'))
    const documentPath = join(temporaryDirectory, 'document.html')
    // Chromium rejects a data: URL above 2 MB, and embedded math fonts use part of that limit.
    await writeFile(documentPath, input.documentHtml, 'utf8')

    // A page from a file can request other local files, so allow it to read only itself.
    // The session keeps one listener, so every export registers the same rule.
    exportDocumentUrls.set(webContentsId, pathToFileURL(documentPath).href)
    session.webRequest.onBeforeRequest({ urls: ['file://*'] }, (details, callback) => {
      const documentUrl = exportDocumentUrls.get(details.webContentsId ?? -1)
      callback({ cancel: documentUrl !== undefined && details.url !== documentUrl })
    })

    await exportWindow.loadFile(documentPath)
    const pdf = await exportWindow.webContents.printToPDF({
      preferCSSPageSize: true,
      printBackground: true,
    })
    await writeFile(result.filePath, pdf)

    return { path: result.filePath }
  } catch {
    throw new Error(`Failed to export PDF: ${result.filePath}`)
  } finally {
    if (!exportWindow.isDestroyed()) {
      exportWindow.destroy()
    }
    exportDocumentUrls.delete(webContentsId)
    if (exportDocumentUrls.size === 0) session.webRequest.onBeforeRequest(null)
    if (temporaryDirectory) await removeTemporaryDirectory(temporaryDirectory)
  }
}

export async function openDocument(
  mainWindow: BrowserWindow,
  authorizedDocumentPaths?: Set<string>,
): Promise<DesktopDocumentHandle | null> {
  const result = await dialog.showOpenDialog(mainWindow, {
    filters: HTML_OPEN_FILTERS,
    properties: ['openFile'],
  })

  const selectedPath = result.filePaths[0]
  if (result.canceled || !selectedPath) {
    return null
  }

  const modifiedAt = await readDocumentModificationTime(selectedPath)
  if (modifiedAt === null) {
    throw new Error(`Failed to read file: ${selectedPath}`)
  }

  let content: string
  try {
    content = await readFile(selectedPath, 'utf8')
  } catch {
    throw new Error(`Failed to read file: ${selectedPath}`)
  }

  authorizedDocumentPaths?.add(selectedPath)
  await rememberLastOpenedPathSafe(selectedPath)
  await clearDocumentState('workspaceDraft')
  return { content, modifiedAt, path: selectedPath }
}

const documentFolderStore: DocumentFolderStore = {
  readDocumentFolderPaths: async () => (await readDocumentState()).documentFolderPaths ?? [],
  writeDocumentFolderPaths: async (paths) => {
    const state = await readDocumentState()
    state.documentFolderPaths = paths
    await writeDocumentState(state)
  },
}

export function registerDesktopIpc(
  mainWindow: BrowserWindow,
  assetGrants: HtmlPreviewAssetGrants = createHtmlPreviewAssetGrants(),
): void {
  const folders = createDocumentFolderRegistry(documentFolderStore)
  const authorizedDocumentPaths = new Set<string>()
  const activeGrantIds = new Set<string>()

  function releaseWindowGrants(): void {
    for (const grantId of activeGrantIds) {
      assetGrants.release(grantId)
    }
    activeGrantIds.clear()
  }

  mainWindow.once('closed', releaseWindowGrants)

  ipcMain.removeHandler(DOCUMENTS_CLEAR_LAST_OPENED_CHANNEL)
  ipcMain.removeHandler(DOCUMENTS_CLEAR_WORKSPACE_DRAFT_CHANNEL)
  ipcMain.removeHandler(DOCUMENTS_OPEN_CHANNEL)
  ipcMain.removeHandler(DOCUMENTS_OPEN_PATH_CHANNEL)
  ipcMain.removeHandler(DOCUMENTS_RESTORE_LAST_OPENED_CHANNEL)
  ipcMain.removeHandler(DOCUMENTS_RESTORE_WORKSPACE_DRAFT_CHANNEL)
  ipcMain.removeHandler(DOCUMENTS_SAVE_CHANNEL)
  ipcMain.removeHandler(DOCUMENTS_SAVE_AS_CHANNEL)
  ipcMain.removeHandler(DOCUMENTS_SAVE_WORKSPACE_DRAFT_CHANNEL)
  ipcMain.removeHandler(DOCUMENTS_CHECK_MODIFICATION_CHANNEL)
  ipcMain.removeHandler(EDITING_INSERT_TEXT_CHANNEL)
  ipcMain.removeHandler(EXPORTS_HTML_CHANNEL)
  ipcMain.removeHandler(EXPORTS_PDF_CHANNEL)
  ipcMain.removeHandler(FOLDERS_ADD_CHANNEL)
  ipcMain.removeHandler(FOLDERS_LIST_CHANNEL)
  ipcMain.removeHandler(FOLDERS_REMOVE_CHANNEL)
  ipcMain.removeHandler(FOLDERS_RESTORE_CHANNEL)
  ipcMain.removeHandler(HTML_PREVIEW_RELEASE_ASSET_GRANT_CHANNEL)
  ipcMain.removeHandler(HTML_PREVIEW_REQUEST_ASSET_GRANT_CHANNEL)
  ipcMain.removeHandler(IMAGES_SAVE_CHANNEL)
  ipcMain.removeHandler(SHELL_OPEN_EXTERNAL_CHANNEL)

  ipcMain.handle(DOCUMENTS_CLEAR_LAST_OPENED_CHANNEL, async () =>
    clearDocumentState('lastOpenedPath'),
  )
  ipcMain.handle(DOCUMENTS_CLEAR_WORKSPACE_DRAFT_CHANNEL, async () =>
    clearDocumentState('workspaceDraft'),
  )
  ipcMain.handle(DOCUMENTS_OPEN_CHANNEL, async () =>
    openDocument(mainWindow, authorizedDocumentPaths),
  )
  ipcMain.handle(DOCUMENTS_OPEN_PATH_CHANNEL, async (_, payload) =>
    openDocumentFromFolder(folders, payload, authorizedDocumentPaths),
  )
  ipcMain.handle(DOCUMENTS_RESTORE_LAST_OPENED_CHANNEL, async () => {
    const document = await restoreLastOpenedDocument()
    if (document) authorizedDocumentPaths.add(document.path)
    return document
  })
  ipcMain.handle(DOCUMENTS_RESTORE_WORKSPACE_DRAFT_CHANNEL, async () => {
    const draft = await restoreWorkspaceDraft()
    const draftPath = draft?.activeDocument.path

    if (draftPath && (await readDocumentState()).lastOpenedPath === draftPath) {
      authorizedDocumentPaths.add(draftPath)
    }

    return draft
  })
  ipcMain.handle(DOCUMENTS_SAVE_CHANNEL, async (_, payload) =>
    saveDocument(mainWindow, payload, authorizedDocumentPaths),
  )
  ipcMain.handle(DOCUMENTS_SAVE_AS_CHANNEL, async (_, payload) =>
    saveDocumentAs(mainWindow, payload, authorizedDocumentPaths),
  )
  ipcMain.handle(DOCUMENTS_SAVE_WORKSPACE_DRAFT_CHANNEL, async (_, payload) =>
    saveWorkspaceDraft(payload),
  )
  ipcMain.handle(DOCUMENTS_CHECK_MODIFICATION_CHANNEL, async (_, payload) => {
    const input = assertDocumentCheckInput(payload)

    if (!authorizedDocumentPaths.has(input.path)) {
      throw new Error('Document modification check is not authorized for this path.')
    }

    return checkDocumentModification(input.path, input.modifiedAt)
  })
  ipcMain.handle(EDITING_INSERT_TEXT_CHANNEL, async (_, text) => {
    await mainWindow.webContents.insertText(String(text))
  })
  ipcMain.handle(EXPORTS_HTML_CHANNEL, async (_, payload) => exportHtml(mainWindow, payload))
  ipcMain.handle(EXPORTS_PDF_CHANNEL, async (_, payload) => exportPdf(mainWindow, payload))
  ipcMain.handle(FOLDERS_ADD_CHANNEL, async () => addDocumentFolder(mainWindow, folders))
  ipcMain.handle(FOLDERS_LIST_CHANNEL, async (_, payload) =>
    folders.list(assertFolderListInput(payload)),
  )
  ipcMain.handle(FOLDERS_REMOVE_CHANNEL, async (_, folderId) =>
    folders.remove(assertFolderId(folderId)),
  )
  ipcMain.handle(FOLDERS_RESTORE_CHANNEL, async () => folders.restore())
  ipcMain.handle(HTML_PREVIEW_RELEASE_ASSET_GRANT_CHANNEL, (_, payload) => {
    const grantId = assertHtmlPreviewGrantId(payload)
    activeGrantIds.delete(grantId)
    assetGrants.release(grantId)
  })
  ipcMain.handle(HTML_PREVIEW_REQUEST_ASSET_GRANT_CHANNEL, async (_, payload) => {
    const { documentPath } = assertHtmlPreviewAssetGrantRequest(payload)

    if (!authorizedDocumentPaths.has(documentPath)) {
      throw new Error('An asset grant is not authorized for this path.')
    }

    if (!isHtmlDocumentPath(documentPath)) {
      throw new Error('Asset grants are only available for an HTML Document.')
    }

    const grant = await assetGrants.create(documentPath)
    activeGrantIds.add(grant.grantId)
    return grant
  })
  ipcMain.handle(IMAGES_SAVE_CHANNEL, async (_, payload) =>
    saveImage(assertSaveImageInput(payload)),
  )
  ipcMain.handle(SHELL_OPEN_EXTERNAL_CHANNEL, (_, url) =>
    shell.openExternal(assertExternalUrl(url)),
  )
}

export async function restoreLastOpenedDocument(): Promise<DesktopDocumentHandle | null> {
  const state = await readDocumentState()
  if (!state.lastOpenedPath) {
    return null
  }

  const modifiedAt = await readDocumentModificationTime(state.lastOpenedPath)
  if (modifiedAt === null) {
    await clearDocumentState('lastOpenedPath')
    return null
  }

  try {
    const content = await readFile(state.lastOpenedPath, 'utf8')
    return { content, modifiedAt, path: state.lastOpenedPath }
  } catch {
    await clearDocumentState('lastOpenedPath')
    return null
  }
}

export async function restoreWorkspaceDraft(): Promise<DesktopWorkspaceDraft | null> {
  const state = await readDocumentState()
  return state.workspaceDraft ?? null
}

export async function saveDocument(
  mainWindow: BrowserWindow,
  payload: unknown,
  authorizedDocumentPaths?: Set<string>,
): Promise<{ path: string } | null> {
  const input = assertSaveInput(payload)

  if (input.path === null) {
    return saveDocumentAs(mainWindow, input, authorizedDocumentPaths)
  }

  try {
    await writeFile(input.path, input.content, 'utf8')
  } catch {
    throw new Error(`Failed to save file: ${input.path}`)
  }

  authorizedDocumentPaths?.add(input.path)
  await rememberLastOpenedPathSafe(input.path)
  await clearDocumentState('workspaceDraft')
  return { path: input.path }
}

export async function saveDocumentAs(
  mainWindow: BrowserWindow,
  payload: unknown,
  authorizedDocumentPaths?: Set<string>,
): Promise<{ path: string } | null> {
  const input = assertSaveAsInput(payload)

  const result = await dialog.showSaveDialog(mainWindow, {
    defaultPath: getDefaultMarkdownPath(input.suggestedPath),
    filters: MARKDOWN_FILTERS,
  })

  if (result.canceled || !result.filePath) {
    return null
  }

  try {
    await writeFile(result.filePath, input.content, 'utf8')
  } catch {
    throw new Error(`Failed to save file: ${result.filePath}`)
  }

  authorizedDocumentPaths?.add(result.filePath)
  await rememberLastOpenedPathSafe(result.filePath)
  await clearDocumentState('workspaceDraft')
  return { path: result.filePath }
}

async function addDocumentFolder(
  mainWindow: BrowserWindow,
  folders: DocumentFolderRegistry,
): Promise<DesktopDocumentFolderAddResult> {
  const result = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] })

  const selectedPath = result.filePaths[0]
  if (result.canceled || !selectedPath) {
    return { ok: false, reason: 'cancelled' }
  }

  return folders.add(selectedPath)
}

async function clearDocumentState<K extends keyof DocumentState>(key: K): Promise<void> {
  try {
    const state = await readDocumentState()
    delete state[key]
    await writeDocumentState(state)
  } catch (error) {
    console.warn(`Failed to clear document state (${key}):`, error)
  }
}

function getDocumentStatePath(): string {
  return join(app.getPath('userData'), DOCUMENT_STATE_FILE)
}

function isHtmlDocumentPath(documentPath: string): boolean {
  return /\.html?$/i.test(documentPath)
}

async function openDocumentFromFolder(
  folders: DocumentFolderRegistry,
  payload: unknown,
  authorizedDocumentPaths: Set<string>,
): Promise<DesktopDocumentHandle | null> {
  const handle = await folders.open(assertFolderListInput(payload))
  if (!handle) return null

  authorizedDocumentPaths.add(handle.path)
  await rememberLastOpenedPathSafe(handle.path)
  await clearDocumentState('workspaceDraft')
  return handle
}

async function readDocumentState(): Promise<DocumentState> {
  try {
    const raw = await readFile(getDocumentStatePath(), 'utf8')
    const parsed = JSON.parse(raw) as unknown

    if (typeof parsed !== 'object' || parsed === null) {
      return {}
    }

    const record = parsed as Record<string, unknown>
    const state: DocumentState = {}

    if ('documentFolderPaths' in record) {
      try {
        state.documentFolderPaths = assertDocumentFolderPaths(record.documentFolderPaths)
      } catch {
        state.documentFolderPaths = undefined
      }
    }

    if (typeof record.lastOpenedPath === 'string') {
      state.lastOpenedPath = record.lastOpenedPath
    }

    if ('workspaceDraft' in record) {
      try {
        state.workspaceDraft = assertWorkspaceDraft(record.workspaceDraft)
      } catch {
        state.workspaceDraft = undefined
      }
    }

    return state
  } catch {
    return {}
  }
}

async function rememberLastOpenedPath(filePath: string): Promise<void> {
  const state = await readDocumentState()
  state.lastOpenedPath = filePath
  await writeDocumentState(state)
}

async function rememberLastOpenedPathSafe(filePath: string): Promise<void> {
  try {
    await rememberLastOpenedPath(filePath)
  } catch (error) {
    console.warn('Failed to remember last opened document:', error)
  }
}

/** A cleanup failure must not replace the result of the export. */
async function removeTemporaryDirectory(path: string): Promise<void> {
  try {
    // Windows can keep a file locked for a moment after its window closes.
    await rm(path, { force: true, maxRetries: 3, recursive: true })
  } catch (error) {
    console.warn('Failed to remove the temporary export folder', error)
  }
}

async function saveWorkspaceDraft(payload: unknown): Promise<void> {
  const input = assertWorkspaceDraftInput(payload)
  const state = await readDocumentState()
  state.workspaceDraft = {
    activeDocument: input.activeDocument,
    updatedAt: new Date().toISOString(),
    version: 1,
  }
  await writeDocumentState(state)
}

async function writeDocumentState(state: DocumentState): Promise<void> {
  const statePath = getDocumentStatePath()
  await mkdir(dirname(statePath), { recursive: true })
  await writeFile(statePath, JSON.stringify(state), 'utf8')
}
