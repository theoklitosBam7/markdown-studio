import type { AppCommand } from '@markdown-studio/desktop-contract/types'
import type { ComputedRef, Ref, ShallowRef } from 'vue'

import type { ActiveDocumentKind } from '@/types/document'
import type { Theme, ViewMode } from '@/types/editor'

import type { ExportSession } from './exportSettings'
import type { DocumentFolderNode, SidebarTab } from './folders'
import type { EditorDisplayPreferenceState } from '../composables/useEditorDisplayPreferences'
import type { ExportPreferences } from '../composables/useExportPreferences'
import type { WorkspaceLayoutPreference } from '../composables/useWorkspaceLayoutPreferences'

import type {
  EditorStats,
  Example,
  FindMatch,
  MarkdownOutlineHeading,
  MarkdownSourceMapEntry,
} from './common'

/**
 * Imperative capabilities exposed by the editor pane.
 *
 * The workspace controller depends on this adapter instead of the concrete Vue
 * component instance so orchestration can move away from the route view without
 * coupling the controller to a specific UI implementation.
 */
export interface EditorPaneAdapter {
  flashSelection(start: number, end: number): void
  focus(): void
  focusAtOffset(offset: number): Promise<void>
  focusFindQuery(): void
  getScrollState(): EditorScrollPayload | null
  insertText(text: string): Promise<void>
  replaceAllContent(content: string): Promise<void>
  replaceRange(start: number, end: number, replacement: string): Promise<void>
  setSelectionRange(start: number, end: number, shouldFocus?: boolean): Promise<void>
}

/**
 * The editor owns text geometry. Consumers receive the logical source position
 * at the top of its viewport, including when a source line wraps over many rows.
 */
export interface EditorScrollPayload {
  firstVisibleSourceOffset: number
  scrollTop: number
}

export interface EditorWorkspaceController {
  attach: {
    editor(adapter: EditorPaneAdapter | null): void
    preview(adapter: null | PreviewPaneAdapter): void
  }
  display: EditorDisplayPreferenceState
  document: {
    handleAppCommand(command: AppCommand): Promise<void>
    loadExample(exampleId: Example['id']): Promise<void>
    open(): Promise<void>
    restoreDraft(): Promise<void>
    save(): Promise<void>
    saveAs(): Promise<void>
    startNew(options?: { discardConfirmed: boolean }): Promise<void>
  }
  editor: {
    cancelTableInsertion(): void
    confirmTableInsertion(): Promise<void>
    insertTable(): Promise<void>
    setTableDimensions(dimensions: TableDimensions): void
    setTheme(request: ThemeChangeRequest): Promise<void>
    setViewMode(mode: ViewMode): void
    syncPreviewToEditorPosition(payload?: EditorScrollPayload | null): void
    updateCaretOffset(offset: number): void
    updateContent(value: string): void
  }
  examples: {
    close(): void
    open(): void
  }
  export: {
    cancel(): void
    confirm(): Promise<void>
    headerFooterUnavailableReason: Readonly<Ref<string>>
    html(): Promise<void>
    pdf(): Promise<void>
    preferences: ExportPreferences
    reset(): void
    session: Readonly<ShallowRef<ExportSession | null>>
    setTitle(title: string): void
  }
  find: EditorWorkspaceFindApi
  folders: EditorWorkspaceFoldersApi
  outline: {
    navigate(offset: number): Promise<void>
    toggle(): void
  }
  preview: {
    codeLineNumbers: WorkspaceLayoutPreference<boolean>
    jumpToOffset(offset: number, end?: number): Promise<void>
    rendererError: Readonly<Ref<null | string>>
    revealSelectionInEditor(): void
  }
  state: EditorWorkspaceState
  system: {
    handleViewportResize(width: number, height?: number): void
    start(): Promise<void>
    stop(): void
  }
  toolbar: {
    copy(): Promise<void>
    dismissPwaBanner(): void
    dismissUpdateBanner(): void
    downloadUpdate(): void
    install(): Promise<void>
    updateApp(): Promise<void>
  }
}

export interface EditorWorkspaceFindApi {
  close(): void
  next(): void
  open(): void
  openReplace(): void
  previous(): void
  replaceAll(): Promise<void>
  replaceCurrent(): Promise<void>
  setMatchCase(value: boolean): void
  setQuery(value: string): void
  setReplaceText(value: string): void
  state: ComputedRef<EditorWorkspaceFindState>
}

export interface EditorWorkspaceFindState {
  activeMatchIndex: number
  isOpen: boolean
  matchCase: boolean
  matchCount: number
  matches: FindMatch[]
  query: string
  replaceText: string
  showReplace: boolean
}

export interface EditorWorkspaceFoldersApi {
  add(): Promise<void>
  changeTab(tab: SidebarTab): void
  open(node: DocumentFolderNode): Promise<void>
  refresh(): Promise<void>
  remove(folderId: string): Promise<void>
  toggle(node: DocumentFolderNode): Promise<void>
}

/**
 * Controller-facing state shape consumed by the workspace view.
 *
 * The view intentionally reads from this object and forwards events back into
 * controller methods. This makes the route component a composition surface
 * rather than the primary orchestration owner.
 */
export interface EditorWorkspaceState {
  activeOutlineHeadingId: ComputedRef<null | string>
  activeSourceId: ComputedRef<null | string>
  availableModes: ComputedRef<ViewMode[]>
  bannerStatus: Readonly<Ref<'up-to-date' | 'update-available'>>
  bodyClasses: ComputedRef<Record<string, boolean>>
  canExportPdf: Readonly<Ref<boolean>>
  canInstall: Readonly<Ref<boolean>>
  canOpenDocuments: Readonly<Ref<boolean>>
  canSaveDocuments: Readonly<Ref<boolean>>
  content: Readonly<Ref<string>>
  currentPath: Readonly<Ref<null | string>>
  displayName: Readonly<Ref<string>>
  documentKind: Readonly<Ref<ActiveDocumentKind>>
  folderMessage: Readonly<Ref<null | string>>
  folderNodes: ComputedRef<DocumentFolderNode[]>
  homebrewUpgradeCommand: Readonly<ComputedRef<string>>
  isCopied: Readonly<Ref<boolean>>
  isDesktop: Readonly<Ref<boolean>>
  isDirty: Readonly<Ref<boolean>>
  isExamplesModalOpen: ShallowRef<boolean>
  isFolderBrowserAvailable: ComputedRef<boolean>
  isHomebrewInstall: Readonly<Ref<boolean>>
  isMobile: ShallowRef<boolean>
  isOutlineOpen: ShallowRef<boolean>
  isPreviewReady: Readonly<Ref<boolean>>
  isTableDimensionPickerOpen: Readonly<Ref<boolean>>
  outlineHeadings: ComputedRef<MarkdownOutlineHeading[]>
  pdfExportUnavailableReason: Readonly<Ref<string>>
  pwaBannerStatus: Readonly<Ref<'offline-ready' | 'update-available'>>
  renderedHtml: Readonly<Ref<string>>
  showBanner: Readonly<Ref<boolean>>
  showPwaBanner: Readonly<Ref<boolean>>
  sidebarTab: ShallowRef<SidebarTab>
  sourceMap: Readonly<Ref<MarkdownSourceMapEntry[]>>
  stats: Readonly<Ref<EditorStats>>
  statusText: Readonly<Ref<string>>
  tableDimensions: Readonly<Ref<TableDimensions>>
  theme: Readonly<Ref<Theme>>
  updateInfo: Readonly<Ref<null | WorkspaceUpdateInfo>>
  viewMode: Readonly<Ref<ViewMode>>
}

export interface PreviewPaneAdapter {
  revealSelectionInEditor(): void
  scrollToSourceOffset(offset: number): void
}

export interface TableDimensions {
  columns: number
  rows: number
}

export interface ThemeChangeRequest {
  theme: Theme
}

export interface WorkspaceUpdateInfo {
  currentVersion: string
  latestVersion: string
  releaseUrl: string
}
