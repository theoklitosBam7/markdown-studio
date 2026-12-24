// @vitest-environment node

import { chmod, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'

import type { DesktopHtmlPreviewAssetGrantResult } from '@markdown-studio/desktop-contract/types'

import {
  DOCUMENTS_CHECK_MODIFICATION_CHANNEL,
  DOCUMENTS_OPEN_CHANNEL,
  DOCUMENTS_RESTORE_LAST_OPENED_CHANNEL,
  DOCUMENTS_RESTORE_WORKSPACE_DRAFT_CHANNEL,
  DOCUMENTS_SAVE_AS_CHANNEL,
  DOCUMENTS_SAVE_WORKSPACE_DRAFT_CHANNEL,
  EXPORTS_PDF_CHANNEL,
  HTML_PREVIEW_RELEASE_ASSET_GRANT_CHANNEL,
  HTML_PREVIEW_REQUEST_ASSET_GRANT_CHANNEL,
} from '@markdown-studio/desktop-contract/channels'

const { exportPage, handlers, setUserDataPath, showOpenDialog, showSaveDialog } = vi.hoisted(
  () => ({
    exportPage: { load: vi.fn(), onBeforeRequest: vi.fn(), printToPDF: vi.fn(), windowCount: 0 },
    handlers: new Map<string, (...args: unknown[]) => unknown>(),
    setUserDataPath: vi.fn(),
    showOpenDialog: vi.fn(),
    showSaveDialog: vi.fn(),
  }),
)

vi.mock('electron', () => ({
  app: { getPath: () => setUserDataPath() },
  BrowserWindow: class {
    webContents = {
      id: ++exportPage.windowCount,
      printToPDF: exportPage.printToPDF,
      session: { webRequest: { onBeforeRequest: exportPage.onBeforeRequest } },
    }
    destroy() {}
    isDestroyed() {
      return false
    }
    loadFile(path: string) {
      return exportPage.load(path, this.webContents.id)
    }
  },
  dialog: { showOpenDialog, showSaveDialog },
  ipcMain: {
    handle: (channel: string, handler: (...args: unknown[]) => unknown) => {
      handlers.set(channel, handler)
    },
    removeHandler: (channel: string) => {
      handlers.delete(channel)
    },
  },
  shell: { openExternal: vi.fn() },
}))

import { registerDesktopIpc } from './documents'
import { createHtmlPreviewAssetGrants } from '../html-asset-protocol'

let assetGrants: ReturnType<typeof createHtmlPreviewAssetGrants>
let temporaryDirectory: string
let windowListeners: Map<string, () => void>
let mainWindow: { once: (event: string, listener: () => void) => unknown; webContents: unknown }

beforeEach(async () => {
  temporaryDirectory = await mkdtemp(join(tmpdir(), 'markdown-studio-ipc-'))
  assetGrants = createHtmlPreviewAssetGrants()
  setUserDataPath.mockReturnValue(temporaryDirectory)
  handlers.clear()
  showOpenDialog.mockReset()
  showSaveDialog.mockReset()
  windowListeners = new Map()
  mainWindow = {
    once(event: string, listener: () => void) {
      windowListeners.set(event, listener)
      return mainWindow
    },
    webContents: { insertText: vi.fn() },
  }
  registerDesktopIpc(mainWindow as never, assetGrants)
})

afterEach(async () => {
  await rm(temporaryDirectory, { force: true, recursive: true })
})

describe('document modification IPC', () => {
  it('refuses to check an arbitrary renderer-supplied path', async () => {
    const unauthorizedPath = join(temporaryDirectory, 'private.md')
    await writeFile(unauthorizedPath, '# Private')
    const checkModification = handlers.get(DOCUMENTS_CHECK_MODIFICATION_CHANNEL)

    await expect(
      checkModification?.({}, { modifiedAt: 0, path: unauthorizedPath }),
    ).rejects.toThrow('not authorized')
  })

  it('checks a document saved through Save As', async () => {
    const savedPath = join(temporaryDirectory, 'saved-as.md')
    showSaveDialog.mockResolvedValue({ canceled: false, filePath: savedPath })
    await handlers.get(DOCUMENTS_SAVE_AS_CHANNEL)?.(
      {},
      {
        content: '# Saved',
        suggestedPath: 'saved-as.md',
      },
    )
    const checkModification = handlers.get(DOCUMENTS_CHECK_MODIFICATION_CHANNEL)

    const check = await checkModification?.({}, { modifiedAt: 0, path: savedPath })

    expect(check).toMatchObject({
      document: { content: '# Saved', path: savedPath },
      status: 'changed',
    })
  })

  it('does not authorize a path from a saved Workspace Draft', async () => {
    const draftPath = join(temporaryDirectory, 'draft-path.md')
    await writeFile(draftPath, '# Draft path')
    await handlers.get(DOCUMENTS_SAVE_WORKSPACE_DRAFT_CHANNEL)?.(
      {},
      {
        activeDocument: {
          content: '# Draft path',
          label: 'draft-path.md',
          path: draftPath,
          savedContent: '# Draft path',
        },
      },
    )
    const checkModification = handlers.get(DOCUMENTS_CHECK_MODIFICATION_CHANNEL)

    await expect(checkModification?.({}, { modifiedAt: 0, path: draftPath })).rejects.toThrow(
      'not authorized',
    )
  })

  it('checks a restored Workspace Draft when its path matches trusted last-opened state', async () => {
    const selectedPath = join(temporaryDirectory, 'draft-restored.md')
    await writeFile(selectedPath, '# Draft restored')
    showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [selectedPath] })
    await handlers.get(DOCUMENTS_OPEN_CHANNEL)?.({})
    await handlers.get(DOCUMENTS_SAVE_WORKSPACE_DRAFT_CHANNEL)?.(
      {},
      {
        activeDocument: {
          content: '# Draft restored with edits',
          label: 'draft-restored.md',
          path: selectedPath,
          savedContent: '# Draft restored',
        },
      },
    )

    handlers.clear()
    registerDesktopIpc(mainWindow as never, assetGrants)
    const restoreDraft = handlers.get(DOCUMENTS_RESTORE_WORKSPACE_DRAFT_CHANNEL)
    const checkModification = handlers.get(DOCUMENTS_CHECK_MODIFICATION_CHANNEL)

    const draft = await restoreDraft?.({})
    const check = await checkModification?.({}, { modifiedAt: 0, path: selectedPath })

    expect(draft).toMatchObject({ activeDocument: { path: selectedPath } })
    expect(check).toMatchObject({ document: { path: selectedPath }, status: 'changed' })
  })

  it('does not authorize a restored Workspace Draft with a path different from last-opened state', async () => {
    const selectedPath = join(temporaryDirectory, 'last-opened.md')
    const draftPath = join(temporaryDirectory, 'mismatched-draft.md')
    await writeFile(selectedPath, '# Last opened')
    await writeFile(draftPath, '# Mismatched draft')
    showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [selectedPath] })
    await handlers.get(DOCUMENTS_OPEN_CHANNEL)?.({})
    await handlers.get(DOCUMENTS_SAVE_WORKSPACE_DRAFT_CHANNEL)?.(
      {},
      {
        activeDocument: {
          content: '# Mismatched draft',
          label: 'mismatched-draft.md',
          path: draftPath,
          savedContent: '# Mismatched draft',
        },
      },
    )

    handlers.clear()
    registerDesktopIpc(mainWindow as never, assetGrants)
    await handlers.get(DOCUMENTS_RESTORE_WORKSPACE_DRAFT_CHANNEL)?.({})
    const checkModification = handlers.get(DOCUMENTS_CHECK_MODIFICATION_CHANNEL)

    await expect(checkModification?.({}, { modifiedAt: 0, path: draftPath })).rejects.toThrow(
      'not authorized',
    )
  })

  it('checks a restored document previously opened outside Document Folders', async () => {
    const selectedPath = join(temporaryDirectory, 'restored.md')
    await writeFile(selectedPath, '# Restored')
    showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [selectedPath] })
    await handlers.get(DOCUMENTS_OPEN_CHANNEL)?.({})

    handlers.clear()
    registerDesktopIpc(mainWindow as never, assetGrants)
    const restoreDocument = handlers.get(DOCUMENTS_RESTORE_LAST_OPENED_CHANNEL)
    const checkModification = handlers.get(DOCUMENTS_CHECK_MODIFICATION_CHANNEL)

    const restored = await restoreDocument?.({})
    const check = await checkModification?.({}, { modifiedAt: 0, path: selectedPath })

    expect(restored).toMatchObject({ content: '# Restored', path: selectedPath })
    expect(check).toMatchObject({ document: { path: selectedPath }, status: 'changed' })
  })

  it('checks a document selected through Open outside Document Folders', async () => {
    const selectedPath = join(temporaryDirectory, 'outside-roots.md')
    await writeFile(selectedPath, '# Opened')
    showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [selectedPath] })
    const openDocument = handlers.get(DOCUMENTS_OPEN_CHANNEL)
    const checkModification = handlers.get(DOCUMENTS_CHECK_MODIFICATION_CHANNEL)

    const opened = await openDocument?.({})
    const check = await checkModification?.({}, { modifiedAt: 0, path: selectedPath })

    expect(opened).toMatchObject({ content: '# Opened', path: selectedPath })
    expect(check).toMatchObject({
      document: { content: '# Opened', path: selectedPath },
      status: 'changed',
    })
  })

  it('offers HTML in the Open dialog but not in Save As', async () => {
    const htmlPath = join(temporaryDirectory, 'page.html')
    await writeFile(htmlPath, '<p>Page</p>')
    showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [htmlPath] })

    const opened = await handlers.get(DOCUMENTS_OPEN_CHANNEL)?.({})

    expect(opened).toMatchObject({ content: '<p>Page</p>', path: htmlPath })
    expect(showOpenDialog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        filters: expect.arrayContaining([{ extensions: ['html', 'htm'], name: 'HTML Documents' }]),
      }),
    )

    showSaveDialog.mockResolvedValue({
      canceled: false,
      filePath: join(temporaryDirectory, 'copy.md'),
    })
    await handlers.get(DOCUMENTS_SAVE_AS_CHANNEL)?.({}, { content: '<p>Page</p>' })

    expect(showSaveDialog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        filters: expect.not.arrayContaining([
          { extensions: ['html', 'htm'], name: 'HTML Documents' },
        ]),
      }),
    )
  })
})

describe('HTML preview asset grant IPC', () => {
  async function requestGrant(documentPath: string): Promise<DesktopHtmlPreviewAssetGrantResult> {
    return (await handlers.get(HTML_PREVIEW_REQUEST_ASSET_GRANT_CHANNEL)?.(
      {},
      { documentPath },
    )) as DesktopHtmlPreviewAssetGrantResult
  }

  it('grants access to the sibling files of an opened HTML Document', async () => {
    const htmlPath = join(temporaryDirectory, 'report.html')
    await writeFile(htmlPath, '<html></html>')
    await writeFile(join(temporaryDirectory, 'site.css'), 'body {}')
    showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [htmlPath] })
    await handlers.get(DOCUMENTS_OPEN_CHANNEL)?.({})

    const grant = await requestGrant(htmlPath)
    const url = new URL(grant.assetBaseUrl)
    url.pathname = `${url.pathname}site.css`
    const response = await assetGrants.handleRequest(new Request(url))

    expect(await response.text()).toBe('body {}')
  })

  it('refuses to grant access to a path that was never opened', async () => {
    const htmlPath = join(temporaryDirectory, 'private.html')
    await writeFile(htmlPath, '<html></html>')

    await expect(requestGrant(htmlPath)).rejects.toThrow('not authorized')
  })

  it('refuses to grant access to an opened Markdown Document', async () => {
    const markdownPath = join(temporaryDirectory, 'notes.md')
    await writeFile(markdownPath, '# Notes')
    showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [markdownPath] })
    await handlers.get(DOCUMENTS_OPEN_CHANNEL)?.({})

    await expect(requestGrant(markdownPath)).rejects.toThrow('HTML Document')
  })

  it('revokes a grant when the renderer releases it', async () => {
    const htmlPath = join(temporaryDirectory, 'report.html')
    await writeFile(htmlPath, '<html></html>')
    await writeFile(join(temporaryDirectory, 'site.css'), 'body {}')
    showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [htmlPath] })
    await handlers.get(DOCUMENTS_OPEN_CHANNEL)?.({})
    const grant = await requestGrant(htmlPath)

    await handlers.get(HTML_PREVIEW_RELEASE_ASSET_GRANT_CHANNEL)?.({}, grant.grantId)

    const url = new URL(grant.assetBaseUrl)
    url.pathname = `${url.pathname}site.css`
    const response = await assetGrants.handleRequest(new Request(url))
    expect(response.status).toBe(404)
  })

  it('revokes all window grants when the desktop window closes', async () => {
    const htmlPath = join(temporaryDirectory, 'report.html')
    await writeFile(htmlPath, '<html></html>')
    await writeFile(join(temporaryDirectory, 'site.css'), 'body {}')
    showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [htmlPath] })
    await handlers.get(DOCUMENTS_OPEN_CHANNEL)?.({})
    const grant = await requestGrant(htmlPath)

    windowListeners.get('closed')?.()

    const url = new URL(grant.assetBaseUrl)
    url.pathname = `${url.pathname}site.css`
    const response = await assetGrants.handleRequest(new Request(url))
    expect(response.status).toBe(404)
  })
})

describe('PDF Export IPC', () => {
  const documentHtml = `<!DOCTYPE html><p>${'x'.repeat(3 * 1024 * 1024)}</p>`
  let loadedPath: string

  async function exportDocument() {
    return (await handlers.get(EXPORTS_PDF_CHANNEL)?.(
      {},
      { documentHtml, documentTitle: 'Large', suggestedPath: 'large.pdf' },
    )) as { path: string }
  }

  beforeEach(() => {
    exportPage.onBeforeRequest.mockReset()
    exportPage.printToPDF.mockReset().mockResolvedValue(Buffer.from('%PDF'))
    exportPage.load.mockReset().mockImplementation(async (path: string) => {
      loadedPath = path
    })
    showSaveDialog.mockResolvedValue({
      canceled: false,
      filePath: join(temporaryDirectory, 'large.pdf'),
    })
  })

  // Chromium rejects a data: URL above 2 MB, so the page must load from a file.
  it('prints a document above 2 MB and removes its temporary file', async () => {
    let loadedHtml = ''
    exportPage.load.mockImplementation(async (path: string) => {
      loadedPath = path
      loadedHtml = await readFile(path, 'utf8')
    })

    await expect(exportDocument()).resolves.toEqual({ path: join(temporaryDirectory, 'large.pdf') })

    expect(loadedHtml === documentHtml).toBe(true)
    await expect(readFile(loadedPath)).rejects.toThrow('ENOENT')
    expect(await readdir(temporaryDirectory)).toEqual(['large.pdf'])
  })

  it('removes the temporary file after a failed export', async () => {
    exportPage.printToPDF.mockRejectedValue(new Error('Printing failed'))

    await expect(exportDocument()).rejects.toThrow('Failed to export PDF')

    await expect(readFile(loadedPath)).rejects.toThrow('ENOENT')
    expect(await readdir(temporaryDirectory)).toEqual([])
  })

  it.each([
    ['a finished', undefined, 'large.pdf'],
    ['a failed', new Error('Printing failed'), 'Failed to export PDF'],
  ])('keeps the result of %s export when cleanup fails', async (_, printError, expected) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    if (printError) exportPage.printToPDF.mockRejectedValue(printError)
    exportPage.load.mockImplementation(async (path: string) => {
      loadedPath = path
      // A read-only folder keeps its file, so the cleanup cannot remove it.
      await chmod(dirname(path), 0o500)
    })

    const result = await exportDocument()
      .then(({ path }) => basename(path))
      .catch((error: Error) => error.message)
    await chmod(dirname(loadedPath), 0o700)

    expect(result).toContain(expected)
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it('stops each exported page from reading other local files while another export runs', async () => {
    const mainWindowId = 0
    const pages: { finish: () => void; id: number; url: string }[] = []
    exportPage.load.mockImplementation(
      (path: string, id: number) =>
        new Promise<void>((finish) => {
          pages.push({ finish, id, url: pathToFileURL(path).href })
        }),
    )
    // Electron keeps only the last listener of a session.
    const isBlocked = (url: string, webContentsId: number) => {
      const listener = exportPage.onBeforeRequest.mock.lastCall?.at(-1)
      const callback = vi.fn()
      listener?.({ url, webContentsId }, callback)
      return callback.mock.calls[0]?.[0].cancel ?? false
    }

    const firstExport = exportDocument()
    await vi.waitFor(() => expect(pages).toHaveLength(1))
    const secondExport = exportDocument()
    await vi.waitFor(() => expect(pages).toHaveLength(2))

    for (const { id, url } of pages) {
      expect(isBlocked(url, id)).toBe(false)
      expect(isBlocked('file:///etc/hosts', id)).toBe(true)
      expect(isBlocked('file://host/share/a.png', id)).toBe(true)
    }
    expect(isBlocked('file:///app/index.js', mainWindowId)).toBe(false)

    pages[1]?.finish()
    await secondExport
    expect(isBlocked('file:///etc/hosts', pages[0]!.id)).toBe(true)

    pages[0]?.finish()
    await firstExport
    expect(isBlocked('file:///app/index.js', mainWindowId)).toBe(false)
  })
})
