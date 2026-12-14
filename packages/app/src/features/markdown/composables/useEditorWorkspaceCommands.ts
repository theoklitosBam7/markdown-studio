import { computed, type ComputedRef } from 'vue'

import type { EditorWorkspaceCommand } from '../types/commands'
import type { EditorWorkspaceController } from '../types/workspace'

const HTML_PREVIEW_EXCLUDED_COMMANDS = new Set([
  'document:exportHtml',
  'document:exportPdf',
  'document:save',
  'document:saveAs',
  'editor:find',
  'editor:replace',
  'workspace:editor:display',
  'workspace:editor:insertDiagram',
  'workspace:editor:insertTable',
  'workspace:examples:open',
  'workspace:preview:codeLineNumbers',
  'workspace:preview:revealSelection',
])

export function useEditorWorkspaceCommands(
  workspace: EditorWorkspaceController,
  options: { openDiagramPicker: () => void; openEditorDisplay: () => void },
): ComputedRef<EditorWorkspaceCommand[]> {
  return computed(() => {
    const state = workspace.state
    const canOpenDocuments = state.canOpenDocuments.value
    const canSaveDocuments = state.canSaveDocuments.value
    const canExportPdf = state.canExportPdf.value
    const pdfExportUnavailableReason = state.pdfExportUnavailableReason.value
    const availableModes = state.availableModes.value
    const viewMode = state.viewMode.value
    const theme = state.theme.value
    const isFolderBrowserAvailable = state.isFolderBrowserAvailable.value
    const documentKind = state.documentKind.value
    const codeLineNumbers = workspace.preview.codeLineNumbers.preferredValue.value
    const canRevealSource = viewMode === 'split'

    const commands: EditorWorkspaceCommand[] = [
      {
        disabledReason: null,
        group: 'View',
        id: 'workspace:editor:display',
        keywords: ['font', 'size', 'line height', 'wrap', 'tabs', 'column width'],
        run: options.openEditorDisplay,
        title: 'Editor display settings...',
      },
      {
        disabledReason: null,
        group: 'Document',
        id: 'workspace:document:new',
        keywords: ['clear', 'blank', 'new file'],
        run: workspace.document.startNew,
        title: 'New Markdown Document',
      },
      {
        disabledReason: canOpenDocuments ? null : 'Open is available in the desktop app.',
        group: 'Document',
        id: 'document:open',
        keywords: ['file', 'load'],
        run: workspace.document.open,
        shortcut: ['Mod', 'O'],
        title: 'Open Document...',
      },
      {
        disabledReason: isFolderBrowserAvailable
          ? null
          : 'Document Folders are available in the desktop app.',
        group: 'Document',
        id: 'workspace:folders:add',
        keywords: ['folder', 'directory', 'browse'],
        run: workspace.folders.add,
        shortcut: ['Mod', 'Shift', 'O'],
        title: 'Add Folder...',
      },
      {
        disabledReason: isFolderBrowserAvailable
          ? null
          : 'Document Folders are available in the desktop app.',
        group: 'Document',
        id: 'workspace:folders:refresh',
        keywords: ['folder', 'reload', 'refresh'],
        run: workspace.folders.refresh,
        title: 'Refresh Folders',
      },
      {
        disabledReason: canSaveDocuments ? null : 'Save is available in the desktop app.',
        group: 'Document',
        id: 'document:save',
        keywords: ['write', 'file'],
        run: workspace.document.save,
        shortcut: ['Mod', 'S'],
        title: 'Save Document',
      },
      {
        disabledReason: canSaveDocuments ? null : 'Save As is available in the desktop app.',
        group: 'Document',
        id: 'document:saveAs',
        keywords: ['rename', 'copy', 'file'],
        run: workspace.document.saveAs,
        shortcut: ['Mod', 'Shift', 'S'],
        title: 'Save Document As...',
      },
      {
        disabledReason: null,
        group: 'Document',
        id: 'document:exportHtml',
        keywords: ['download', 'html'],
        run: workspace.export.html,
        title: 'Export HTML...',
      },
      {
        disabledReason: canExportPdf
          ? null
          : pdfExportUnavailableReason || 'PDF export is unavailable.',
        group: 'Document',
        id: 'document:exportPdf',
        keywords: ['download', 'pdf', 'print'],
        run: workspace.export.pdf,
        title: 'Export PDF...',
      },
      {
        disabledReason: isFolderBrowserAvailable
          ? null
          : 'Document Folders are available in the desktop app.',
        group: 'View',
        id: 'workspace:view:folders',
        keywords: ['sidebar', 'browse', 'panel'],
        run: () => workspace.folders.changeTab('folders'),
        shortcut: ['Mod', 'Shift', 'E'],
        title: 'Show Folders',
      },
      {
        disabledReason: null,
        group: 'View',
        id: 'workspace:view:outline',
        keywords: ['sidebar', 'headings', 'panel'],
        run: () => workspace.folders.changeTab('outline'),
        title: 'Show Outline',
      },
      {
        disabledReason: null,
        group: 'Editor',
        id: 'editor:find',
        keywords: ['search'],
        run: workspace.find.open,
        shortcut: ['Mod', 'F'],
        title: 'Find',
      },
      {
        disabledReason: null,
        group: 'Editor',
        id: 'editor:replace',
        keywords: ['search', 'substitute'],
        run: workspace.find.openReplace,
        shortcut: ['Mod', 'H'],
        title: 'Replace',
      },
      {
        disabledReason: null,
        group: 'Editor',
        id: 'workspace:editor:insertDiagram',
        keywords: [
          'mermaid',
          'flowchart',
          'sequence',
          'entity relationship',
          'state',
          'gantt',
          'mind map',
        ],
        run: options.openDiagramPicker,
        title: 'Insert Diagram',
      },
      {
        disabledReason: null,
        group: 'Editor',
        id: 'workspace:editor:insertTable',
        keywords: ['table', 'insert', 'grid'],
        run: workspace.editor.insertTable,
        title: 'Insert Table',
      },
      {
        disabledReason: null,
        group: 'View',
        id: 'workspace:view:editor',
        isCurrent: viewMode === 'editor',
        keywords: ['markdown', 'write'],
        run: () => workspace.editor.setViewMode('editor'),
        title: 'Show Editor',
      },
      {
        disabledReason: null,
        group: 'View',
        id: 'workspace:view:split',
        isCurrent: viewMode === 'split',
        keywords: ['preview', 'split', 'side by side'],
        run: () => workspace.editor.setViewMode('split'),
        title: 'Show Editor and Live Preview',
      },
      {
        disabledReason: null,
        group: 'View',
        id: 'workspace:view:preview',
        isCurrent: viewMode === 'preview',
        keywords: ['rendered', 'preview'],
        run: () => workspace.editor.setViewMode('preview'),
        title: 'Show Live Preview',
      },
      {
        disabledReason: null,
        group: 'View',
        id: 'workspace:theme:light',
        isCurrent: theme === 'light',
        keywords: ['light mode'],
        run: () => workspace.editor.setTheme({ theme: 'light' }),
        title: 'Use Light Theme',
      },
      {
        disabledReason: null,
        group: 'View',
        id: 'workspace:theme:dark',
        isCurrent: theme === 'dark',
        keywords: ['dark mode'],
        run: () => workspace.editor.setTheme({ theme: 'dark' }),
        title: 'Use Dark Theme',
      },
      {
        disabledReason: null,
        group: 'View',
        id: 'workspace:preview:codeLineNumbers',
        isCurrent: codeLineNumbers,
        keywords: ['code', 'line numbers', 'gutter', 'live preview'],
        run: () => {
          workspace.preview.codeLineNumbers.commit(!codeLineNumbers)
        },
        title: codeLineNumbers
          ? 'Hide Code Line Numbers in Live Preview'
          : 'Show Code Line Numbers in Live Preview',
      },
      {
        disabledReason: canRevealSource
          ? null
          : 'Reveal Live Preview selection is available in Split mode.',
        group: 'Editor',
        id: 'workspace:preview:revealSelection',
        keywords: ['source', 'preview', 'reveal', 'selection', 'jump', 'editor'],
        run: workspace.preview.revealSelectionInEditor,
        shortcut: ['Mod', 'Shift', 'L'],
        title: 'Reveal Live Preview Selection in Editor',
      },
      {
        disabledReason: null,
        group: 'Examples',
        id: 'workspace:examples:open',
        keywords: ['samples', 'templates'],
        run: workspace.examples.open,
        title: 'Open Example Documents...',
      },
    ]

    return commands.filter((command) => {
      if (documentKind === 'html' && HTML_PREVIEW_EXCLUDED_COMMANDS.has(command.id)) {
        return false
      }

      if (command.id === 'workspace:view:editor') return availableModes.includes('editor')
      if (command.id === 'workspace:view:split') return availableModes.includes('split')
      if (command.id === 'workspace:view:preview') return availableModes.includes('preview')

      return true
    })
  })
}
