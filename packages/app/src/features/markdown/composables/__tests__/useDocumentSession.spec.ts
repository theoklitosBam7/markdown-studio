import type {
  DesktopDocumentCheck,
  DesktopDocumentCheckInput,
  DesktopDocumentHandle,
} from '@markdown-studio/desktop-contract/types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { nextTick, shallowRef } from 'vue'

import type { AppWindow } from '../../../../browser-window'

import { captureVueWarning } from '@/__tests__/testEnvironment'

import { resetBrowserDocumentSessionForTests } from '../useDocumentActions'
import { useDocumentSession } from '../useDocumentSession'

const desktopMock = {
  commands: {
    onAppCommand: vi.fn(() => () => undefined),
  },
  documents: {
    checkModification: vi.fn(
      async (_input: DesktopDocumentCheckInput): Promise<DesktopDocumentCheck> => ({
        status: 'unchanged',
      }),
    ),
    clearLastOpened: vi.fn(async () => undefined),
    clearWorkspaceDraft: vi.fn(async () => undefined),
    open: vi.fn(async () => ({ content: '# Loaded', modifiedAt: 0, path: '/tmp/loaded.md' })),
    restoreLastOpened: vi.fn<() => Promise<DesktopDocumentHandle | null>>(async () => null),
    restoreWorkspaceDraft: vi.fn(async () => null),
    save: vi.fn(async ({ path }: { path: null | string }) => ({ path: path ?? '/tmp/saved.md' })),
    saveAs: vi.fn(async () => ({ path: '/tmp/saved-as.md' })),
    saveWorkspaceDraft: vi.fn(async () => undefined),
  },
  editing: {
    insertText: vi.fn(async () => undefined),
  },
  exports: {
    exportHtml: vi.fn(async () => ({ path: '/tmp/exported.html' })),
    exportPdf: vi.fn(async () => ({ path: '/tmp/exported.pdf' })),
  },
  install: {
    isHomebrew: async () => false,
  },
  isDesktop: true,
  shell: {
    openExternal: vi.fn(async () => undefined),
  },
}

function createSession(initialContent = '# Draft') {
  const content = shallowRef(initialContent)
  const session = useDocumentSession({
    content,
    replaceContent: (value) => {
      content.value = value
    },
  })

  return { content, session }
}

describe('useDocumentSession', () => {
  const appWindow = window as AppWindow
  const originalDesktop = appWindow.desktop
  const originalConfirm = window.confirm
  const originalCreateObjectURL = URL.createObjectURL
  const originalRevokeObjectURL = URL.revokeObjectURL
  const originalShowSaveFilePicker = appWindow.showSaveFilePicker
  let consoleWarnSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    resetBrowserDocumentSessionForTests()
    appWindow.desktop = desktopMock
    window.confirm = vi.fn(() => true)
    vi.clearAllMocks()
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(captureVueWarning)
  })

  afterEach(() => {
    resetBrowserDocumentSessionForTests()
    consoleWarnSpy.mockRestore()
    appWindow.desktop = originalDesktop
    window.confirm = originalConfirm
    appWindow.showSaveFilePicker = originalShowSaveFilePicker
    URL.createObjectURL = originalCreateObjectURL
    URL.revokeObjectURL = originalRevokeObjectURL
    vi.restoreAllMocks()
  })

  it('opens and replaces the current document content in desktop mode', async () => {
    const { content, session } = createSession()

    await session.openDocument()
    await nextTick()

    expect(content.value).toBe('# Loaded')
    expect(session.currentPath.value).toBe('/tmp/loaded.md')
    expect(session.isDirty.value).toBe(false)
    expect(session.canOpenDocuments.value).toBe(true)
    expect(session.canSaveDocuments.value).toBe(true)
  })

  it('opens a Markdown Document from a Document Folder after the discard-changes confirm', async () => {
    const { content, session } = createSession()

    await session.openDocumentHandle(async () => ({
      content: '# From folder',
      modifiedAt: 42,
      path: '/tmp/notes/from-folder.md',
    }))
    await nextTick()

    expect(window.confirm).not.toHaveBeenCalled()
    expect(content.value).toBe('# From folder')
    expect(session.currentPath.value).toBe('/tmp/notes/from-folder.md')
    expect(session.isDirty.value).toBe(false)
    expect(session.statusText.value).toBe('Opened from-folder.md')
  })

  it('asks before replacing unsaved work when a Document Folder file is opened', async () => {
    window.confirm = vi.fn(() => false)
    const { content, session } = createSession()
    content.value = '# Unsaved'

    await session.openDocumentHandle(async () => ({
      content: '# From folder',
      modifiedAt: 42,
      path: '/tmp/notes/from-folder.md',
    }))

    expect(window.confirm).toHaveBeenCalledTimes(1)
    expect(content.value).toBe('# Unsaved')
  })

  it('reloads a clean document that changed on disk', async () => {
    desktopMock.documents.checkModification.mockResolvedValueOnce({
      document: { content: '# Changed elsewhere', modifiedAt: 99, path: '/tmp/loaded.md' },
      status: 'changed',
    })
    const { content, session } = createSession()
    await session.openDocument()

    await session.checkForDiskChanges()
    await nextTick()

    expect(content.value).toBe('# Changed elsewhere')
    expect(session.isDirty.value).toBe(false)
    expect(session.statusText.value).toBe('Reloaded from disk')
  })

  it('warns instead of reloading a dirty document that changed on disk', async () => {
    desktopMock.documents.checkModification.mockResolvedValueOnce({
      document: { content: '# Changed elsewhere', modifiedAt: 99, path: '/tmp/loaded.md' },
      status: 'changed',
    })
    const { content, session } = createSession()
    await session.openDocument()
    content.value = '# My unsaved edit'

    await session.checkForDiskChanges()
    await nextTick()

    expect(content.value).toBe('# My unsaved edit')
    expect(session.isDirty.value).toBe(true)
    expect(session.statusText.value).toBe(
      'This file changed on disk. Saving will overwrite it. • Edited',
    )
  })

  it('reports a document that no longer exists on disk', async () => {
    desktopMock.documents.checkModification.mockResolvedValueOnce({ status: 'missing' })
    const { content, session } = createSession()
    await session.openDocument()

    await session.checkForDiskChanges()
    await nextTick()

    expect(content.value).toBe('# Loaded')
    expect(session.statusText.value).toBe('This file no longer exists on disk.')
  })

  it('restores the last opened desktop document as clean saved work', async () => {
    desktopMock.documents.restoreLastOpened.mockResolvedValueOnce({
      content: '# Restored file',
      modifiedAt: 42,
      path: '/tmp/restored.md',
    })
    const { content, session } = createSession()

    await session.restoreLastOpenedDocument()
    await nextTick()

    expect(content.value).toBe('# Restored file')
    expect(session.currentPath.value).toBe('/tmp/restored.md')
    expect(session.displayName.value).toBe('restored.md')
    expect(session.isDirty.value).toBe(false)
    expect(session.statusText.value).toBe('Restored restored.md')

    content.value = '# Edited restored file'
    await session.saveDocument()

    expect(desktopMock.documents.checkModification).toHaveBeenCalledWith({
      modifiedAt: 42,
      path: '/tmp/restored.md',
    })
    expect(desktopMock.documents.save).toHaveBeenCalledWith({
      content: '# Edited restored file',
      path: '/tmp/restored.md',
    })
  })

  it('restores a saved web draft as unsaved work', async () => {
    const { content, session } = createSession()

    await session.restoreDraft({
      content: '# Restored draft',
      label: 'notes.md',
    })
    await nextTick()

    expect(content.value).toBe('# Restored draft')
    expect(session.currentPath.value).toBe(null)
    expect(session.displayName.value).toBe('notes.md')
    expect(session.isDirty.value).toBe(true)
    expect(session.statusText.value).toContain('Restored local draft')
  })

  it('restores a desktop workspace draft against its saved baseline', async () => {
    const { content, session } = createSession()

    await session.restoreWorkspaceDraft({
      content: '# Unsaved desktop edit',
      label: 'notes.md',
      path: '/tmp/notes.md',
      savedContent: '# Saved file',
    })
    await nextTick()

    expect(content.value).toBe('# Unsaved desktop edit')
    expect(session.currentPath.value).toBe('/tmp/notes.md')
    expect(session.displayName.value).toBe('notes.md')
    expect(session.isDirty.value).toBe(true)
    expect(session.statusText.value).toContain('Restored unsaved changes')
  })

  it('keeps a dirty draft and disk content when the user cancels an overwrite', async () => {
    const diskContent = '# Changed elsewhere'
    desktopMock.documents.checkModification.mockResolvedValueOnce({
      document: { content: diskContent, modifiedAt: 99, path: '/tmp/loaded.md' },
      status: 'changed',
    })
    window.confirm = vi.fn(() => false)
    const { content, session } = createSession()
    await session.openDocument()
    content.value = '# My unsaved edit'

    await session.saveDocument()

    expect(window.confirm).toHaveBeenCalledWith(
      'This file changed on disk. Saving will overwrite it.',
    )
    expect(desktopMock.documents.save).not.toHaveBeenCalled()
    expect(content.value).toBe('# My unsaved edit')
    expect(session.isDirty.value).toBe(true)
    expect(session.statusText.value).toBe(
      'This file changed on disk. Saving will overwrite it. • Edited',
    )
  })

  it('reloads clean content changed on disk instead of saving a stale buffer', async () => {
    desktopMock.documents.checkModification.mockResolvedValueOnce({
      document: { content: '# Changed elsewhere', modifiedAt: 99, path: '/tmp/loaded.md' },
      status: 'changed',
    })
    const { content, session } = createSession()
    await session.openDocument()

    await session.saveDocument()

    expect(content.value).toBe('# Changed elsewhere')
    expect(desktopMock.documents.save).not.toHaveBeenCalled()
    expect(session.isDirty.value).toBe(false)
    expect(session.statusText.value).toBe('Reloaded from disk')
  })

  it('overwrites changed disk content only after explicit confirmation', async () => {
    desktopMock.documents.checkModification.mockResolvedValueOnce({
      document: { content: '# Changed elsewhere', modifiedAt: 99, path: '/tmp/loaded.md' },
      status: 'changed',
    })
    window.confirm = vi.fn(() => true)
    const { content, session } = createSession()
    await session.openDocument()
    content.value = '# My unsaved edit'

    await session.saveDocument()

    expect(window.confirm).toHaveBeenCalledWith(
      'This file changed on disk. Saving will overwrite it.',
    )
    expect(desktopMock.documents.save).toHaveBeenCalledWith({
      content: '# My unsaved edit',
      path: '/tmp/loaded.md',
    })
    expect(session.isDirty.value).toBe(false)
  })

  it('recreates a file that is missing when Save is used', async () => {
    desktopMock.documents.checkModification.mockResolvedValueOnce({ status: 'missing' })
    const { content, session } = createSession()
    await session.openDocument()
    content.value = '# Recreate this file'

    await session.saveDocument()

    expect(desktopMock.documents.save).toHaveBeenCalledWith({
      content: '# Recreate this file',
      path: '/tmp/loaded.md',
    })
    expect(session.isDirty.value).toBe(false)
  })

  it('uses the saved baseline when a restored draft has no disk timestamp', async () => {
    desktopMock.documents.open.mockResolvedValueOnce({
      content: '# Previous file',
      modifiedAt: 42,
      path: '/tmp/previous.md',
    })
    desktopMock.documents.checkModification.mockResolvedValueOnce({
      document: { content: '# Saved file', modifiedAt: 99, path: '/tmp/notes.md' },
      status: 'changed',
    })
    const { session } = createSession()
    await session.openDocument()
    await session.restoreWorkspaceDraft({
      content: '# Unsaved desktop edit',
      label: 'notes.md',
      path: '/tmp/notes.md',
      savedContent: '# Saved file',
    })

    await session.saveDocument()

    expect(window.confirm).not.toHaveBeenCalled()
    expect(desktopMock.documents.checkModification).toHaveBeenCalledWith({
      modifiedAt: 0,
      path: '/tmp/notes.md',
    })
    expect(desktopMock.documents.save).toHaveBeenCalledWith({
      content: '# Unsaved desktop edit',
      path: '/tmp/notes.md',
    })
    expect(session.isDirty.value).toBe(false)
  })

  it('tracks dirty state and save branching in desktop mode', async () => {
    const { content, session } = createSession()

    content.value = '# Draft updated'
    await nextTick()

    expect(session.isDirty.value).toBe(true)

    await session.saveDocument()

    expect(desktopMock.documents.save).toHaveBeenCalledWith({
      content: '# Draft updated',
      path: null,
    })
    expect(session.currentPath.value).toBe('/tmp/saved.md')
    expect(session.isDirty.value).toBe(false)
  })

  it('clears previous file and edited state when loading an example', async () => {
    const { content, session } = createSession()

    await session.openDocument()
    content.value = '# Edited loaded file'
    await nextTick()

    expect(session.currentPath.value).toBe('/tmp/loaded.md')
    expect(session.isDirty.value).toBe(true)
    expect(session.statusText.value).toContain('Edited')

    await session.loadExampleDocument({
      content: '# Example content',
      title: 'Flowchart diagram',
    })
    await nextTick()

    expect(content.value).toBe('# Example content')
    expect(session.currentPath.value).toBe(null)
    expect(session.displayName.value).toBe('Untitled.md')
    expect(session.isDirty.value).toBe(false)
    expect(session.statusText.value).toBe('Loaded example: Flowchart diagram')
    expect(desktopMock.documents.clearLastOpened).toHaveBeenCalled()
  })

  it.each([
    ['CRLF', '\r\n'],
    ['CR', '\r'],
  ])('edits LF text and saves the %s line endings of the file', async (_, lineEnding) => {
    desktopMock.documents.open.mockResolvedValueOnce({
      content: `One${lineEnding}Two${lineEnding}`,
      modifiedAt: 0,
      path: '/tmp/windows.md',
    })
    const { content, session } = createSession()

    await session.openDocument()
    expect(content.value).toBe('One\nTwo\n')
    expect(session.isDirty.value).toBe(false)

    content.value = 'One\nTwo\nThree\n'
    await session.saveDocument()

    expect(desktopMock.documents.save).toHaveBeenCalledWith({
      content: `One${lineEnding}Two${lineEnding}Three${lineEnding}`,
      path: '/tmp/windows.md',
    })
    expect(content.value).toBe('One\nTwo\nThree\n')
    expect(session.isDirty.value).toBe(false)
  })

  it('saves an unedited file with mixed line endings without a change', async () => {
    const mixed = 'One\r\nTwo\nThree\r\n'
    desktopMock.documents.open.mockResolvedValueOnce({
      content: mixed,
      modifiedAt: 0,
      path: '/tmp/mixed.md',
    })
    const { session } = createSession()

    await session.openDocument()
    await session.saveDocument()

    expect(desktopMock.documents.save).toHaveBeenCalledWith({
      content: mixed,
      path: '/tmp/mixed.md',
    })
  })

  it.each([
    ['the most frequent line ending', 'One\nTwo\r\nThree\r\n', 'One\r\nTwo\r\nThree\r\nFour'],
    ['the first line ending when the counts are equal', 'One\r\nTwo\n', 'One\r\nTwo\r\nFour'],
  ])('saves an edited file with mixed line endings with %s', async (_, fileText, savedText) => {
    desktopMock.documents.open.mockResolvedValueOnce({
      content: fileText,
      modifiedAt: 0,
      path: '/tmp/mixed.md',
    })
    const { content, session } = createSession()

    await session.openDocument()
    content.value += 'Four'
    await session.saveDocument()

    expect(desktopMock.documents.save).toHaveBeenCalledWith({
      content: savedText,
      path: '/tmp/mixed.md',
    })
  })

  it.each([
    ['a draft with the line endings of the file', 'One\r\nEdited\r\n'],
    ['a draft from a version that stored LF text', 'One\nEdited\n'],
  ])('keeps the line endings of the file after it restores %s', async (_, draftContent) => {
    const { content, session } = createSession()

    await session.restoreWorkspaceDraft({
      content: draftContent,
      label: 'windows.md',
      path: '/tmp/windows.md',
      savedContent: 'One\r\n',
    })

    expect(content.value).toBe('One\nEdited\n')
    expect(session.isDirty.value).toBe(true)
    await session.saveDocument()
    expect(desktopMock.documents.save).toHaveBeenCalledWith({
      content: 'One\r\nEdited\r\n',
      path: '/tmp/windows.md',
    })
  })

  it('uses LF again for a new document after a CRLF file', async () => {
    desktopMock.documents.open.mockResolvedValueOnce({
      content: 'One\r\n',
      modifiedAt: 0,
      path: '/tmp/windows.md',
    })
    const { content, session } = createSession()

    await session.openDocument()
    await session.startNewDocument()
    content.value = 'New\nText\n'
    await session.saveDocumentAs()

    expect(desktopMock.documents.saveAs).toHaveBeenCalledWith({
      content: 'New\nText\n',
      suggestedPath: 'Untitled.md',
    })
  })

  it('uses the new line endings of a file that changed on disk', async () => {
    const { content, session } = createSession()
    await session.openDocument()
    desktopMock.documents.checkModification.mockResolvedValueOnce({
      document: { content: 'One\r\nTwo', modifiedAt: 99, path: '/tmp/loaded.md' },
      status: 'changed',
    })

    await session.checkForDiskChanges()
    expect(content.value).toBe('One\nTwo')
    expect(session.isDirty.value).toBe(false)

    content.value = 'One\nTwo\n'
    await session.saveDocument()
    expect(desktopMock.documents.save).toHaveBeenCalledWith({
      content: 'One\r\nTwo\r\n',
      path: '/tmp/loaded.md',
    })
  })

  it('handles app command routing', async () => {
    const { session } = createSession()

    await session.handleAppCommand('document:saveAs')

    expect(desktopMock.documents.saveAs).toHaveBeenCalled()
    expect(session.currentPath.value).toBe('/tmp/saved-as.md')
  })

  it('ignores unrelated app commands without saving', async () => {
    const { session } = createSession()

    await session.handleAppCommand('document:new' as never)

    expect(desktopMock.documents.saveAs).not.toHaveBeenCalled()
    expect(consoleWarnSpy).toHaveBeenCalledWith('Unhandled app command: document:new')
  })

  it('opens a browser document and clears dirty state in web mode', async () => {
    appWindow.desktop = undefined

    const { content, session } = createSession()
    const file = new File(['# Web Loaded'], 'notes.md', { type: 'text/markdown' })
    const clickSpy = vi
      .spyOn(HTMLInputElement.prototype, 'click')
      .mockImplementation(function mockClick(this: HTMLInputElement) {
        Object.defineProperty(this, 'files', {
          configurable: true,
          value: [file],
        })
        this.dispatchEvent(new Event('change'))
      })

    content.value = '# Edited'
    await nextTick()

    await session.openDocument()
    await nextTick()

    expect(clickSpy).toHaveBeenCalled()
    expect(content.value).toBe('# Web Loaded')
    expect(session.currentPath.value).toBe('notes.md')
    expect(session.isDirty.value).toBe(false)
  })

  it('downloads the current content when saving on the web without a persistent handle', async () => {
    appWindow.desktop = undefined
    appWindow.showSaveFilePicker = undefined

    const { session } = createSession('# Download me')
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined)
    const createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:markdown-studio')
    const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)

    vi.useFakeTimers()
    try {
      await session.saveDocument()

      expect(createObjectUrlSpy).toHaveBeenCalled()
      expect(anchorClickSpy).toHaveBeenCalled()
      expect(revokeObjectUrlSpy).not.toHaveBeenCalled()

      await vi.advanceTimersByTimeAsync(1000)

      expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:markdown-studio')
      expect(session.currentPath.value).toBe('Untitled.md')
      expect(session.isDirty.value).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('writes in place on the web after a persistent file handle is acquired', async () => {
    appWindow.desktop = undefined

    const writes: string[] = []
    const close = vi.fn(async () => undefined)
    const write = vi.fn(async (value: string) => {
      writes.push(value)
    })
    const createWritable = vi.fn(
      async () =>
        ({
          close,
          write,
        }) as unknown as FileSystemWritableFileStream,
    )
    const fileHandle = {
      createWritable,
      kind: 'file',
      name: 'saved-from-web.md',
    } as unknown as FileSystemFileHandle
    const showSaveFilePicker = vi.fn(async () => fileHandle)
    appWindow.showSaveFilePicker = showSaveFilePicker

    const { content, session } = createSession('# First pass')

    await session.saveDocumentAs()

    content.value = '# Second pass'
    await nextTick()

    await session.saveDocument()

    expect(showSaveFilePicker).toHaveBeenCalledTimes(1)
    expect(createWritable).toHaveBeenCalledTimes(2)
    expect(writes).toEqual(['# First pass', '# Second pass'])
    expect(session.currentPath.value).toBe('saved-from-web.md')
    expect(session.isDirty.value).toBe(false)
  })

  it('leaves the session unchanged when browser open or save is canceled', async () => {
    appWindow.desktop = undefined

    const { content, session } = createSession('# Draft')
    const clickSpy = vi
      .spyOn(HTMLInputElement.prototype, 'click')
      .mockImplementation(function mockClick(this: HTMLInputElement) {
        Object.defineProperty(this, 'files', {
          configurable: true,
          value: [],
        })
        this.dispatchEvent(new Event('change'))
      })
    appWindow.showSaveFilePicker = vi.fn(async () => {
      throw new DOMException('Canceled', 'AbortError')
    })

    await session.openDocument()
    await session.saveDocument()

    expect(clickSpy).toHaveBeenCalled()
    expect(content.value).toBe('# Draft')
    expect(session.currentPath.value).toBe(null)
    expect(session.isDirty.value).toBe(false)
  })

  it('tracks an HTML file as a read-only document and returns to Markdown for a new document', async () => {
    desktopMock.documents.open.mockResolvedValueOnce({
      content: '<p>Page</p>',
      modifiedAt: 42,
      path: '/tmp/page.html',
    })
    const { content, session } = createSession()

    await session.openDocument()
    await nextTick()

    expect(content.value).toBe('<p>Page</p>')
    expect(session.documentKind.value).toBe('html')
    expect(session.displayName.value).toBe('page.html')
    expect(session.statusText.value).toContain('Opened page.html')

    await session.saveDocument()

    expect(desktopMock.documents.save).not.toHaveBeenCalled()

    await session.startNewDocument({ discardConfirmed: true })

    expect(session.documentKind.value).toBe('markdown')
  })

  it('detects an HTML file restored from the last opened desktop path', async () => {
    desktopMock.documents.restoreLastOpened.mockResolvedValueOnce({
      content: '<p>Restored</p>',
      modifiedAt: 7,
      path: '/tmp/restored.htm',
    })
    const { session } = createSession()

    await session.restoreLastOpenedDocument()

    expect(session.documentKind.value).toBe('html')
    expect(session.displayName.value).toBe('restored.htm')
  })
})
