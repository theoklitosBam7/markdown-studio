import type { ActiveDocumentKind } from '@/types/document'
import type { Theme, ViewMode } from '@/types/editor'
import type { EditorWorkspaceController } from '../../types/workspace'

import { describe, expect, it, vi } from 'vite-plus/test'
import { shallowRef } from 'vue'

import { useEditorWorkspaceCommands } from '../useEditorWorkspaceCommands'

describe('useEditorWorkspaceCommands', () => {
  it('hides Markdown editing commands while an HTML Document is active', () => {
    const commands = createCommands('html')

    expect(commands).toContain('document:open')
    expect(commands).toContain('workspace:document:new')
    expect(commands).not.toContain('document:save')
    expect(commands).not.toContain('document:exportHtml')
    expect(commands).not.toContain('editor:find')
    expect(commands).not.toContain('workspace:editor:insertTable')
    expect(commands).not.toContain('workspace:editor:insertDiagram')
    expect(commands).not.toContain('workspace:preview:revealSelection')
  })

  it('offers the reveal command with a shortcut only in Split mode', () => {
    const reveal = createCommandList('markdown', undefined, 'split').find(
      ({ id }) => id === 'workspace:preview:revealSelection',
    )
    const previewOnly = createCommandList('markdown').find(
      ({ id }) => id === 'workspace:preview:revealSelection',
    )

    expect(reveal?.disabledReason).toBeNull()
    expect(reveal?.shortcut).toEqual(['Mod', 'Shift', 'L'])
    expect(reveal?.title).toBe('Reveal Live Preview Selection in Editor')
    expect(previewOnly?.disabledReason).toBe(
      'Reveal Live Preview selection is available in Split mode.',
    )
  })

  it('keeps Markdown editing commands for a Markdown Document', () => {
    const commands = createCommands('markdown')

    expect(commands).toContain('document:save')
    expect(commands).toContain('document:exportHtml')
    expect(commands).toContain('editor:find')
    expect(commands).toContain('workspace:editor:insertTable')
    expect(commands).toContain('workspace:editor:insertDiagram')
  })

  it.each([false, true])(
    'toggles Live Preview code line numbers when they are %s',
    (codeLineNumbers) => {
      const commit = vi.fn()
      const command = createCommandList('markdown', { commit, enabled: codeLineNumbers }).find(
        ({ id }) => id === 'workspace:preview:codeLineNumbers',
      )

      expect(command?.isCurrent).toBe(codeLineNumbers)
      command?.run()
      expect(commit).toHaveBeenCalledWith(!codeLineNumbers)
    },
  )
})

function createCommandList(
  documentKind: ActiveDocumentKind,
  lineNumbers = { commit: vi.fn(), enabled: false },
  viewMode: ViewMode = 'preview',
) {
  const noop = vi.fn()
  const availableModes: ViewMode[] =
    documentKind === 'html' ? ['preview'] : ['editor', 'split', 'preview']
  const workspace = {
    document: { open: noop, save: noop, saveAs: noop, startNew: noop },
    editor: { insertTable: noop, setTheme: noop, setViewMode: noop },
    examples: { open: noop },
    export: { html: noop, pdf: noop },
    find: { open: noop, openReplace: noop },
    folders: { add: noop, changeTab: noop, refresh: noop },
    preview: {
      codeLineNumbers: {
        commit: lineNumbers.commit,
        preferredValue: shallowRef(lineNumbers.enabled),
      },
      revealSelectionInEditor: noop,
    },
    state: {
      availableModes: shallowRef(availableModes),
      canExportPdf: shallowRef(true),
      canOpenDocuments: shallowRef(true),
      canSaveDocuments: shallowRef(true),
      documentKind: shallowRef(documentKind),
      isFolderBrowserAvailable: shallowRef(true),
      pdfExportUnavailableReason: shallowRef(''),
      theme: shallowRef<Theme>('light'),
      viewMode: shallowRef<ViewMode>(viewMode),
    },
  } as unknown as EditorWorkspaceController

  return useEditorWorkspaceCommands(workspace, {
    openDiagramPicker: noop,
    openEditorDisplay: noop,
  }).value
}

function createCommands(documentKind: ActiveDocumentKind): string[] {
  return createCommandList(documentKind).map((command) => command.id)
}
