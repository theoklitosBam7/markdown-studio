import type {
  DesktopApi,
  DesktopDocumentFolderRestore,
  DesktopWorkspaceDraft,
} from '@markdown-studio/desktop-contract/types'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import type { AppWindow } from '@/browser-window'
import type {
  EditorPaneAdapter,
  EditorWorkspaceController,
  PreviewPaneAdapter,
} from '@/features/markdown/types'

import {
  captureVueWarning,
  trackMountedWrapper,
  unmountTrackedWrappers,
} from '@/__tests__/testEnvironment'
import { resetPwaStateForTests } from '@/composables/usePwa'

import * as renderedDocument from '../../rendered-document'
import { resetBrowserDocumentSessionForTests } from '../useDocumentActions'
import { useEditorWorkspaceController } from '../useEditorWorkspaceController'

function createDesktopApi(): DesktopApi {
  return {
    commands: { onAppCommand: vi.fn(() => () => undefined) },
    documents: {
      clearLastOpened: vi.fn(async () => undefined),
      clearWorkspaceDraft: vi.fn(async () => undefined),
      open: vi.fn(async () => null),
      restoreLastOpened: vi.fn(async () => null),
      restoreWorkspaceDraft: vi.fn(async () => null),
      save: vi.fn(async () => null),
      saveAs: vi.fn(async () => null),
      saveWorkspaceDraft: vi.fn(async () => undefined),
    },
    editing: { insertText: vi.fn(async () => undefined) },
    exports: {
      exportHtml: vi.fn(async () => null),
      exportPdf: vi.fn(async () => null),
    },
    install: { isHomebrew: async () => false },
    isDesktop: true,
    shell: { openExternal: vi.fn(async () => undefined) },
  }
}

function createEditorAdapter(): EditorPaneAdapter {
  return {
    flashSelection: vi.fn(),
    focus: vi.fn(),
    focusAtOffset: vi.fn(async () => undefined),
    focusFindQuery: vi.fn(),
    getScrollState: vi.fn(() => null),
    insertText: vi.fn(async () => undefined),
    replaceAllContent: vi.fn(async () => undefined),
    replaceRange: vi.fn(async () => undefined),
    setSelectionRange: vi.fn(async () => undefined),
  }
}

function createPreviewAdapter(): PreviewPaneAdapter {
  return {
    revealSelectionInEditor: vi.fn(),
    scrollToSourceOffset: vi.fn(),
  }
}

function createRouterForTest() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { component: { render: () => h('div') }, name: 'home', path: '/' },
      { component: { render: () => h('div') }, name: 'print-export', path: '/export/print' },
    ],
  })
}

async function mountWorkspace() {
  let workspace: EditorWorkspaceController | undefined

  const Harness = defineComponent({
    setup() {
      workspace = useEditorWorkspaceController()
      return () => h('div')
    },
  })

  const router = createRouterForTest()
  await router.push('/')
  await router.isReady()

  const wrapper = mount(Harness, {
    global: {
      plugins: [router],
    },
  })

  if (!workspace) {
    throw new Error('Workspace controller was not created.')
  }

  return {
    router,
    workspace,
    wrapper,
  }
}

describe('useEditorWorkspaceController', () => {
  const appWindow = window as AppWindow
  const originalDesktop = appWindow.desktop
  const originalConfirm = window.confirm

  beforeEach(() => {
    resetBrowserDocumentSessionForTests()
    resetPwaStateForTests()
    appWindow.desktop = undefined
    window.confirm = vi.fn(() => true)
    window.localStorage.clear()
    window.sessionStorage.clear()
    vi.clearAllMocks()
  })

  afterEach(() => {
    unmountTrackedWrappers()
    resetBrowserDocumentSessionForTests()
    resetPwaStateForTests()
    appWindow.desktop = originalDesktop
    window.confirm = originalConfirm
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('pauses transitions only through the first desktop paint', async () => {
    vi.useFakeTimers()
    appWindow.desktop = createDesktopApi()
    const { wrapper } = await mountWorkspace()
    trackMountedWrapper(wrapper)

    const classes = document.documentElement.classList
    expect(classes.contains('theme-transitioning')).toBe(true)
    vi.advanceTimersToNextFrame()
    expect(classes.contains('theme-transitioning')).toBe(true)
    vi.advanceTimersToNextFrame()
    expect(classes.contains('theme-transitioning')).toBe(false)
  })

  it('keeps Live Preview decoration paused until desktop startup restore finishes', async () => {
    let finishRestore = () => {}
    const restoreWorkspaceDraft = vi.fn(
      () =>
        new Promise<DesktopWorkspaceDraft | null>((resolve) => {
          finishRestore = () =>
            resolve({
              activeDocument: {
                content: '# Plain document',
                label: 'notes.md',
                path: null,
                savedContent: '# Plain document',
              },
              updatedAt: '2026-01-01T00:00:00.000Z',
              version: 1,
            })
        }),
    )
    appWindow.desktop = createDesktopApi()
    appWindow.desktop.documents.restoreWorkspaceDraft = restoreWorkspaceDraft

    const { workspace, wrapper } = await mountWorkspace()
    trackMountedWrapper(wrapper)

    expect(workspace.state.isPreviewReady.value).toBe(false)

    finishRestore()
    await flushPromises()

    expect(workspace.state.isPreviewReady.value).toBe(true)
    expect(workspace.state.content.value).toBe('# Plain document')
  })

  it('accepts desktop commands while Live Preview waits for renderers', async () => {
    const api = createDesktopApi()
    appWindow.desktop = api
    let finishLoading = () => {}
    vi.spyOn(renderedDocument, 'prepareMarkdownRenderers').mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishLoading = () => resolve({ failures: [], loadedAny: false })
        }),
    )

    const { workspace, wrapper } = await mountWorkspace()
    trackMountedWrapper(wrapper)
    await flushPromises()
    try {
      expect(workspace.state.isPreviewReady.value).toBe(false)
      expect(api.commands.onAppCommand).toHaveBeenCalledOnce()
    } finally {
      finishLoading()
      await flushPromises()
    }
    expect(workspace.state.isPreviewReady.value).toBe(true)
  })

  it('marks Live Preview ready without waiting for Document Folder restore', async () => {
    let finishFolders = () => {}
    const api = createDesktopApi()
    api.documents.restoreWorkspaceDraft = vi.fn(async () => ({
      activeDocument: {
        content: '# Plain document',
        label: 'notes.md',
        path: null,
        savedContent: '# Plain document',
      },
      updatedAt: '2026-01-01T00:00:00.000Z',
      version: 1 as const,
    }))
    api.folders = {
      add: vi.fn(async () => ({ ok: false as const, reason: 'cancelled' as const })),
      list: vi.fn(async () => ({ entries: [], ok: true as const })),
      remove: vi.fn(async () => undefined),
      restore: vi.fn(
        () =>
          new Promise<DesktopDocumentFolderRestore>((resolve) => {
            finishFolders = () => resolve({ folders: [], removedCount: 0 })
          }),
      ),
    }
    appWindow.desktop = api

    const { workspace, wrapper } = await mountWorkspace()
    trackMountedWrapper(wrapper)

    await vi.waitFor(() => expect(workspace.state.isPreviewReady.value).toBe(true))
    expect(workspace.state.content.value).toBe('# Plain document')

    finishFolders()
    await flushPromises()
  })

  it('replaces the current match through the editor adapter and restores editor focus', async () => {
    const { workspace, wrapper } = await mountWorkspace()
    const editor = createEditorAdapter()
    workspace.attach.editor(editor)
    await flushPromises()
    vi.mocked(editor.focus).mockClear()

    workspace.editor.updateContent('cat dog cat')
    workspace.find.setQuery('cat')
    workspace.find.setReplaceText('fox')

    await workspace.find.replaceCurrent()

    expect(editor.replaceRange).toHaveBeenCalledWith(0, 3, 'fox')
    expect(editor.focus).toHaveBeenCalledTimes(1)
    expect(workspace.find.state.value.activeMatchIndex).toBe(0)

    wrapper.unmount()
  })

  it('syncs preview position from editor scroll only in split mode', async () => {
    const { workspace, wrapper } = await mountWorkspace()
    const preview = createPreviewAdapter()
    workspace.attach.preview(preview)

    workspace.editor.updateContent('one\ntwo\nthree\nfour')
    workspace.editor.setViewMode('split')
    workspace.editor.syncPreviewToEditorPosition({
      firstVisibleSourceOffset: 8,
      scrollTop: 40,
    })

    expect(preview.scrollToSourceOffset).toHaveBeenCalledWith(8)

    vi.mocked(preview.scrollToSourceOffset).mockClear()
    workspace.editor.setViewMode('preview')
    workspace.editor.syncPreviewToEditorPosition({
      firstVisibleSourceOffset: 8,
      scrollTop: 40,
    })

    expect(preview.scrollToSourceOffset).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  it('tracks outline visibility and the active heading from editor scrolling', async () => {
    const { workspace, wrapper } = await mountWorkspace()
    const content = '# Introduction\nBody\n## Details\nMore'

    workspace.editor.updateContent(content)
    workspace.outline.toggle()
    workspace.editor.syncPreviewToEditorPosition({
      firstVisibleSourceOffset: 20,
      scrollTop: 40,
    })

    expect(workspace.state.isOutlineOpen.value).toBe(true)
    expect(
      workspace.state.outlineHeadings.value.map(({ depth, text }) => ({ depth, text })),
    ).toEqual([
      { depth: 1, text: 'Introduction' },
      { depth: 2, text: 'Details' },
    ])
    expect(workspace.state.activeOutlineHeadingId.value).toBe(
      workspace.state.outlineHeadings.value[1]?.id,
    )

    wrapper.unmount()
  })

  it('navigates from the mobile outline without changing the Workspace View Mode', async () => {
    const { workspace, wrapper } = await mountWorkspace()
    const editor = createEditorAdapter()
    const preview = createPreviewAdapter()
    workspace.attach.editor(editor)
    workspace.attach.preview(preview)
    workspace.system.handleViewportResize(640)
    workspace.editor.setViewMode('preview')
    workspace.outline.toggle()

    await workspace.outline.navigate(18)

    expect(editor.focusAtOffset).toHaveBeenCalledWith(18)
    expect(preview.scrollToSourceOffset).toHaveBeenCalledWith(18)
    expect(workspace.state.viewMode.value).toBe('preview')
    expect(workspace.state.isOutlineOpen.value).toBe(false)

    wrapper.unmount()
  })

  it('jumps from preview to editor offsets only while split view is active', async () => {
    const { workspace, wrapper } = await mountWorkspace()
    const editor = createEditorAdapter()
    workspace.attach.editor(editor)

    workspace.editor.setViewMode('split')
    await workspace.preview.jumpToOffset(12)
    expect(editor.focusAtOffset).toHaveBeenCalledWith(12)

    vi.mocked(editor.focusAtOffset).mockClear()
    workspace.editor.setViewMode('editor')
    await workspace.preview.jumpToOffset(24)
    expect(editor.focusAtOffset).not.toHaveBeenCalled()

    workspace.editor.setViewMode('split')
    workspace.system.handleViewportResize(640)
    await workspace.preview.jumpToOffset(32)
    expect(editor.focusAtOffset).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  it('tracks the active source block from the editor caret', async () => {
    const { workspace, wrapper } = await mountWorkspace()
    const content = '# Heading\n\nFirst paragraph\n\nSecond paragraph'
    workspace.editor.updateContent(content)
    workspace.editor.setViewMode('split')

    const heading = workspace.state.sourceMap.value.find((entry) => entry.type === 'heading')
    const secondParagraph = workspace.state.sourceMap.value.find(
      (entry) => entry.start === content.indexOf('Second paragraph'),
    )

    workspace.editor.updateCaretOffset(content.indexOf('Second paragraph') + 3)
    expect(workspace.state.activeSourceId.value).toBe(secondParagraph?.id)

    workspace.editor.updateCaretOffset(0)
    expect(workspace.state.activeSourceId.value).toBe(heading?.id)

    wrapper.unmount()
  })

  it('selects and flashes a preview word range in the editor', async () => {
    const { workspace, wrapper } = await mountWorkspace()
    const editor = createEditorAdapter()
    workspace.attach.editor(editor)
    workspace.editor.setViewMode('split')

    await workspace.preview.jumpToOffset(6, 10)

    expect(editor.setSelectionRange).toHaveBeenCalledWith(6, 10, true)
    expect(editor.flashSelection).toHaveBeenCalledWith(6, 10)

    wrapper.unmount()
  })

  it('reveals the Live Preview selection in the editor only in Split mode', async () => {
    const { workspace, wrapper } = await mountWorkspace()
    const preview = createPreviewAdapter()
    workspace.attach.preview(preview)
    workspace.editor.setViewMode('split')

    workspace.preview.revealSelectionInEditor()
    expect(preview.revealSelectionInEditor).toHaveBeenCalledOnce()

    vi.mocked(preview.revealSelectionInEditor).mockClear()
    workspace.editor.setViewMode('preview')
    workspace.preview.revealSelectionInEditor()
    expect(preview.revealSelectionInEditor).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  it('handles all supported find actions without throwing', async () => {
    const { workspace, wrapper } = await mountWorkspace()
    const editor = createEditorAdapter()
    workspace.attach.editor(editor)

    workspace.editor.updateContent('cat dog cat')

    workspace.find.open()
    expect(workspace.find.state.value.isOpen).toBe(true)

    workspace.find.openReplace()
    expect(workspace.find.state.value.showReplace).toBe(true)

    workspace.find.close()
    expect(workspace.find.state.value.isOpen).toBe(false)

    workspace.find.setQuery('cat')
    expect(workspace.find.state.value.query).toBe('cat')

    workspace.find.setMatchCase(true)
    expect(workspace.find.state.value.matchCase).toBe(true)

    workspace.find.setReplaceText('fox')
    expect(workspace.find.state.value.replaceText).toBe('fox')

    workspace.find.open()
    workspace.find.next()
    expect(workspace.find.state.value.activeMatchIndex).toBe(1)

    workspace.find.previous()
    expect(workspace.find.state.value.activeMatchIndex).toBe(0)

    workspace.find.setReplaceText('fox')
    await workspace.find.replaceCurrent()
    await workspace.find.replaceAll()

    wrapper.unmount()
  })

  it('loads an example by id through the document api and restores editor focus', async () => {
    const { workspace, wrapper } = await mountWorkspace()
    const editor = createEditorAdapter()
    workspace.attach.editor(editor)
    await flushPromises()
    vi.mocked(editor.focus).mockClear()

    await workspace.document.loadExample('flowchart-diagram')

    expect(workspace.state.content.value).toContain('# Git Feature Branch Workflow')
    expect(workspace.state.statusText.value).toContain('Loaded example: Flowchart diagram')
    expect(editor.focus).toHaveBeenCalledTimes(1)

    wrapper.unmount()
  })

  it('warns and keeps the editor unchanged when an unknown example id is requested', async () => {
    const { workspace, wrapper } = await mountWorkspace()
    const editor = createEditorAdapter()
    const warningSpy = vi.spyOn(console, 'warn').mockImplementation(captureVueWarning)
    workspace.attach.editor(editor)
    workspace.editor.updateContent('# Existing content')
    await flushPromises()
    vi.mocked(editor.focus).mockClear()

    await workspace.document.loadExample('unknown-example-id')

    expect(workspace.state.content.value).toBe('# Existing content')
    expect(editor.focus).not.toHaveBeenCalled()
    expect(warningSpy).toHaveBeenCalledWith('Unknown example id received: unknown-example-id')

    wrapper.unmount()
  })

  it('collapses split view to editor mode on mobile viewport changes', async () => {
    const { workspace, wrapper } = await mountWorkspace()

    workspace.editor.setViewMode('split')
    workspace.system.handleViewportResize(640)

    expect(workspace.state.isMobile.value).toBe(true)
    expect(workspace.state.viewMode.value).toBe('editor')
    expect(workspace.state.availableModes.value).toEqual(['editor', 'preview'])

    wrapper.unmount()
  })

  it('treats a landscape phone viewport as mobile', async () => {
    const { workspace, wrapper } = await mountWorkspace()

    workspace.system.handleViewportResize(844, 390)

    expect(workspace.state.isMobile.value).toBe(true)
    expect(workspace.state.availableModes.value).toEqual(['editor', 'preview'])

    wrapper.unmount()
  })

  it('keeps a desktop viewport out of mobile mode', async () => {
    const { workspace, wrapper } = await mountWorkspace()

    workspace.system.handleViewportResize(1280, 800)

    expect(workspace.state.isMobile.value).toBe(false)
    expect(workspace.state.availableModes.value).toEqual(['editor', 'split', 'preview'])

    wrapper.unmount()
  })

  it('restores a stored draft during startup on the web', async () => {
    vi.useFakeTimers()
    window.localStorage.setItem(
      'markdown-studio:web-draft',
      JSON.stringify({
        content: '# Restored draft',
        label: 'notes.md',
      }),
    )

    const { workspace, wrapper } = await mountWorkspace()
    await flushPromises()

    expect(workspace.state.content.value).toBe('# Restored draft')
    expect(workspace.state.displayName.value).toBe('notes.md')
    expect(workspace.state.isDirty.value).toBe(true)

    wrapper.unmount()
  })

  it('restores the last opened desktop document during startup', async () => {
    const restoreLastOpened = vi.fn(async () => ({
      content: '# Desktop restored',
      modifiedAt: 0,
      path: '/tmp/desktop-restored.md',
    }))

    window.localStorage.setItem(
      'markdown-studio:web-draft',
      JSON.stringify({
        content: '# Web draft should be ignored',
        label: 'draft.md',
      }),
    )
    appWindow.desktop = {
      commands: {
        onAppCommand: vi.fn(() => () => undefined),
      },
      documents: {
        clearLastOpened: async () => undefined,
        clearWorkspaceDraft: async () => undefined,
        open: async () => null,
        restoreLastOpened,
        restoreWorkspaceDraft: async () => null,
        save: async () => null,
        saveAs: async () => null,
        saveWorkspaceDraft: async () => undefined,
      },
      editing: {
        insertText: async () => undefined,
      },
      exports: {
        exportHtml: async () => null,
        exportPdf: async () => null,
      },
      install: {
        isHomebrew: async () => false,
      },
      isDesktop: true,
      shell: {
        openExternal: async () => undefined,
      },
    }

    const { workspace, wrapper } = await mountWorkspace()
    await flushPromises()

    expect(restoreLastOpened).toHaveBeenCalledTimes(1)
    expect(workspace.state.content.value).toBe('# Desktop restored')
    expect(workspace.state.displayName.value).toBe('desktop-restored.md')
    expect(workspace.state.isDirty.value).toBe(false)

    wrapper.unmount()
  })

  it('shows the restored desktop document in its Document Folder during startup', async () => {
    appWindow.desktop = {
      commands: { onAppCommand: vi.fn(() => () => undefined) },
      documents: {
        clearLastOpened: async () => undefined,
        clearWorkspaceDraft: async () => undefined,
        open: async () => null,
        restoreLastOpened: async () => ({
          content: '# Restored',
          modifiedAt: 0,
          path: '/tmp/notes/current.md',
        }),
        restoreWorkspaceDraft: async () => null,
        save: async () => null,
        saveAs: async () => null,
        saveWorkspaceDraft: async () => undefined,
      },
      editing: { insertText: async () => undefined },
      exports: { exportHtml: async () => null, exportPdf: async () => null },
      folders: {
        add: async () => ({ ok: false as const, reason: 'cancelled' as const }),
        list: async ({ relativePath }) => ({
          entries:
            relativePath === '.'
              ? [{ kind: 'file' as const, name: 'current.md', relativePath: 'current.md' }]
              : [],
          ok: true as const,
        }),
        remove: async () => undefined,
        restore: async () => ({
          folders: [{ id: 'folder-1', name: 'notes', path: '/tmp/notes' }],
          removedCount: 0,
        }),
      },
      install: { isHomebrew: async () => false },
      isDesktop: true,
      shell: { openExternal: async () => undefined },
    }

    const { workspace, wrapper } = await mountWorkspace()
    await flushPromises()

    expect(workspace.state.currentPath.value).toBe('/tmp/notes/current.md')
    expect(workspace.state.folderNodes.value.map((node) => node.path)).toEqual([
      '/tmp/notes',
      '/tmp/notes/current.md',
    ])

    wrapper.unmount()
  })

  it('restores an unsaved desktop draft before the last opened document during startup', async () => {
    const restoreLastOpened = vi.fn(async () => ({
      content: '# Saved file',
      modifiedAt: 0,
      path: '/tmp/saved-file.md',
    }))
    const restoreWorkspaceDraft = vi.fn(async () => ({
      activeDocument: {
        content: '# Unsaved desktop edit',
        label: 'saved-file.md',
        path: '/tmp/saved-file.md',
        savedContent: '# Saved file',
      },
      updatedAt: '2026-04-30T00:00:00.000Z',
      version: 1 as const,
    }))

    appWindow.desktop = {
      commands: {
        onAppCommand: vi.fn(() => () => undefined),
      },
      documents: {
        clearLastOpened: async () => undefined,
        clearWorkspaceDraft: async () => undefined,
        open: async () => null,
        restoreLastOpened,
        restoreWorkspaceDraft,
        save: async () => null,
        saveAs: async () => null,
        saveWorkspaceDraft: async () => undefined,
      },
      editing: {
        insertText: async () => undefined,
      },
      exports: {
        exportHtml: async () => null,
        exportPdf: async () => null,
      },
      install: {
        isHomebrew: async () => false,
      },
      isDesktop: true,
      shell: {
        openExternal: async () => undefined,
      },
    }

    const { workspace, wrapper } = await mountWorkspace()
    await flushPromises()

    expect(restoreWorkspaceDraft).toHaveBeenCalledTimes(1)
    expect(restoreLastOpened).not.toHaveBeenCalled()
    expect(workspace.state.content.value).toBe('# Unsaved desktop edit')
    expect(workspace.state.displayName.value).toBe('saved-file.md')
    expect(workspace.state.isDirty.value).toBe(true)
    expect(workspace.state.statusText.value).toContain('Restored unsaved changes')

    wrapper.unmount()
  })

  it('does not fall back to web draft storage during desktop startup', async () => {
    const restoreLastOpened = vi.fn(async () => null)

    window.localStorage.setItem(
      'markdown-studio:web-draft',
      JSON.stringify({
        content: '# Web draft should be ignored',
        label: 'draft.md',
      }),
    )
    appWindow.desktop = {
      commands: {
        onAppCommand: vi.fn(() => () => undefined),
      },
      documents: {
        clearLastOpened: async () => undefined,
        clearWorkspaceDraft: async () => undefined,
        open: async () => null,
        restoreLastOpened,
        restoreWorkspaceDraft: async () => null,
        save: async () => null,
        saveAs: async () => null,
        saveWorkspaceDraft: async () => undefined,
      },
      editing: {
        insertText: async () => undefined,
      },
      exports: {
        exportHtml: async () => null,
        exportPdf: async () => null,
      },
      install: {
        isHomebrew: async () => false,
      },
      isDesktop: true,
      shell: {
        openExternal: async () => undefined,
      },
    }

    const { workspace, wrapper } = await mountWorkspace()
    await flushPromises()

    expect(restoreLastOpened).toHaveBeenCalledTimes(1)
    expect(workspace.state.content.value).not.toBe('# Web draft should be ignored')
    expect(workspace.state.displayName.value).toBe('Untitled.md')
    expect(workspace.state.isDirty.value).toBe(false)

    wrapper.unmount()
  })

  it('restores editor focus after every document lifecycle action', async () => {
    const open = vi.fn(async () => ({ content: '# Opened', modifiedAt: 0, path: 'opened.md' }))
    const save = vi.fn(async () => ({ path: 'saved.md' }))

    appWindow.desktop = {
      commands: {
        onAppCommand: vi.fn(() => () => undefined),
      },
      documents: {
        clearLastOpened: async () => undefined,
        clearWorkspaceDraft: async () => undefined,
        open,
        restoreLastOpened: async () => null,
        restoreWorkspaceDraft: async () => null,
        save,
        saveAs: async () => null,
        saveWorkspaceDraft: async () => undefined,
      },
      editing: {
        insertText: async () => undefined,
      },
      exports: {
        exportHtml: async () => null,
        exportPdf: async () => null,
      },
      install: {
        isHomebrew: async () => false,
      },
      isDesktop: true,
      shell: {
        openExternal: async () => undefined,
      },
    }

    const { workspace, wrapper } = await mountWorkspace()
    const editor = createEditorAdapter()
    workspace.attach.editor(editor)
    await flushPromises()
    vi.mocked(editor.focus).mockClear()

    await workspace.document.open()
    await workspace.document.save()
    await workspace.document.startNew()

    window.localStorage.setItem(
      'markdown-studio:web-draft',
      JSON.stringify({
        content: '# Restored from storage',
        label: 'draft.md',
      }),
    )

    await workspace.document.restoreDraft()
    await workspace.document.loadExample('flowchart-diagram')

    expect(open).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledTimes(1)
    expect(editor.focus).toHaveBeenCalledTimes(5)

    wrapper.unmount()
  })

  it('opens the table dimension picker with a 3x3 default when insertTable is invoked', async () => {
    const { workspace, wrapper } = await mountWorkspace()
    const editor = createEditorAdapter()
    workspace.attach.editor(editor)
    await flushPromises()

    await workspace.editor.insertTable()

    expect(workspace.state.isTableDimensionPickerOpen.value).toBe(true)
    expect(workspace.state.tableDimensions.value).toEqual({ columns: 3, rows: 3 })
    expect(editor.insertText).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  it('inserts a table with the chosen dimensions when table insertion is confirmed', async () => {
    const { workspace, wrapper } = await mountWorkspace()
    const editor = createEditorAdapter()
    workspace.attach.editor(editor)
    await flushPromises()

    await workspace.editor.insertTable()
    workspace.editor.setTableDimensions({ columns: 2, rows: 4 })
    await workspace.editor.confirmTableInsertion()

    expect(editor.insertText).toHaveBeenCalledWith(
      ['| Header 1 | Header 2 |', '| --- | --- |', '|  |  |', '|  |  |', '|  |  |'].join('\n'),
    )
    expect(editor.focus).toHaveBeenCalled()
    expect(workspace.state.isTableDimensionPickerOpen.value).toBe(false)

    wrapper.unmount()
  })

  it('closes the table dimension picker without inserting when cancelled', async () => {
    const { workspace, wrapper } = await mountWorkspace()
    const editor = createEditorAdapter()
    workspace.attach.editor(editor)
    await flushPromises()

    await workspace.editor.insertTable()
    workspace.editor.cancelTableInsertion()

    expect(workspace.state.isTableDimensionPickerOpen.value).toBe(false)
    expect(editor.insertText).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  it('auto-starts on mount and stops desktop command subscriptions on unmount', async () => {
    const removeDesktopCommandListener = vi.fn()
    const onAppCommand = vi.fn(() => removeDesktopCommandListener)

    appWindow.desktop = createDesktopApi()
    appWindow.desktop.commands.onAppCommand = onAppCommand

    const { workspace, wrapper } = await mountWorkspace()
    await flushPromises()

    expect(onAppCommand).toHaveBeenCalledTimes(1)
    expect(workspace.state.isDesktop.value).toBe(true)

    // Verify idempotency: calling start() again should not re-register listeners
    await workspace.system.start()
    expect(onAppCommand).toHaveBeenCalledTimes(1) // Still only called once from the first start

    wrapper.unmount()

    expect(removeDesktopCommandListener).toHaveBeenCalledTimes(1)
  })

  it.each(['document:exportHtml', 'document:exportPdf'] as const)(
    'keeps the open Export settings when the desktop menu sends %s',
    async (command) => {
      appWindow.desktop = createDesktopApi()
      const { workspace, wrapper } = await mountWorkspace()
      trackMountedWrapper(wrapper)
      await flushPromises()
      await workspace.export.pdf()
      workspace.export.setTitle('Typed title')

      await workspace.document.handleAppCommand(command)

      expect(workspace.export.session.value).toMatchObject({
        format: 'pdf',
        status: 'ready',
        title: 'Typed title',
      })
    },
  )

  it.each(['html', 'pdf'] as const)(
    'opens the Export settings from the desktop menu and exports %s only after confirmation',
    async (format) => {
      appWindow.desktop = createDesktopApi()
      const { exportHtml, exportPdf } = appWindow.desktop.exports
      const { workspace, wrapper } = await mountWorkspace()
      trackMountedWrapper(wrapper)
      await flushPromises()
      workspace.editor.updateContent('# Notes')

      await workspace.document.handleAppCommand(
        format === 'html' ? 'document:exportHtml' : 'document:exportPdf',
      )

      expect(workspace.export.session.value).toMatchObject({ format, status: 'ready' })
      expect(exportHtml).not.toHaveBeenCalled()
      expect(exportPdf).not.toHaveBeenCalled()

      await workspace.export.confirm()

      expect(exportHtml).toHaveBeenCalledTimes(format === 'html' ? 1 : 0)
      expect(exportPdf).toHaveBeenCalledTimes(format === 'pdf' ? 1 : 0)
    },
  )

  it.each([
    { expectedMode: 'split', initialMode: 'split', width: 1280 },
    { expectedMode: 'editor', initialMode: 'editor', width: 1280 },
    { expectedMode: 'preview', initialMode: 'preview', width: 1280 },
    { expectedMode: 'editor', initialMode: 'split', width: 640 },
    { expectedMode: 'preview', initialMode: 'preview', width: 640 },
  ] as const)(
    'restores $initialMode as $expectedMode after HTML at width $width and blocks HTML editing',
    async ({ expectedMode, initialMode, width }) => {
      appWindow.desktop = createDesktopApi()
      vi.mocked(appWindow.desktop.documents.open).mockResolvedValueOnce({
        content: '<p>Page</p>',
        modifiedAt: 1,
        path: '/tmp/page.html',
      })
      const save = appWindow.desktop.documents.save

      const { workspace, wrapper } = await mountWorkspace()
      await flushPromises()
      workspace.system.handleViewportResize(1280, 900)
      workspace.editor.setViewMode(initialMode)
      await workspace.document.open()
      await flushPromises()

      expect(workspace.state.documentKind.value).toBe('html')
      expect(workspace.state.availableModes.value).toEqual(['preview'])
      expect(workspace.state.viewMode.value).toBe('preview')

      await workspace.document.save()
      await workspace.export.html()
      await workspace.document.handleAppCommand('document:exportHtml')
      workspace.find.open()
      await workspace.editor.insertTable()

      expect(save).not.toHaveBeenCalled()
      expect(workspace.export.session.value).toBeNull()
      expect(workspace.find.state.value.isOpen).toBe(false)
      expect(workspace.state.isTableDimensionPickerOpen.value).toBe(false)

      workspace.system.handleViewportResize(width, 900)
      vi.mocked(appWindow.desktop.documents.open).mockResolvedValueOnce({
        content: '# Markdown again',
        modifiedAt: 2,
        path: '/tmp/notes.md',
      })
      await workspace.document.open()
      await flushPromises()

      expect(workspace.state.documentKind.value).toBe('markdown')
      expect(workspace.state.viewMode.value).toBe(expectedMode)
      expect(workspace.state.availableModes.value).toContain(expectedMode)

      wrapper.unmount()
    },
  )
})
