import type { AppCommand, DesktopDocumentHandle } from '@markdown-studio/desktop-contract/types'

import { computed, nextTick, onMounted, onUnmounted, readonly, shallowRef, watch } from 'vue'

import type { ViewMode } from '@/types/editor'

import { useDesktop } from '@/composables/useDesktop'
import { usePwa } from '@/composables/usePwa'
import { useThemeTransition } from '@/composables/useThemeTransition'
import { useUpdateChecker } from '@/composables/useUpdateChecker'

import type { DocumentFolderNode, Example, MarkdownSourceMapEntry, SidebarTab } from '../types'
import type {
  EditorPaneAdapter,
  EditorScrollPayload,
  EditorWorkspaceController,
  PreviewPaneAdapter,
  ThemeChangeRequest,
} from '../types/workspace'

import { extractHeadings } from '../rendered-document'
import { EXAMPLES } from './examples'
import { useDesktopDraftPersistence } from './useDesktopDraftPersistence'
import { useDocumentExport } from './useDocumentExport'
import { useDocumentFolders } from './useDocumentFolders'
import { useDocumentSession } from './useDocumentSession'
import { useFindReplace } from './useFindReplace'
import { useEditorDisplayPreferences } from './useEditorDisplayPreferences'
import { useLivePreviewCodeLineNumbersPreference } from './useWorkspaceLayoutPreferences'
import { useMarkdownEditor } from './useMarkdownEditor'
import { useTableInsertion } from './useTableInsertion'
import { useWebDraftPersistence } from './useWebDraftPersistence'

const MOBILE_BREAKPOINT = 700

const LANDSCAPE_PHONE_MAX_HEIGHT = 500
const LANDSCAPE_PHONE_MAX_WIDTH = 1000

/**
 * Initial controller boundary for editor workspace orchestration.
 *
 * This module intentionally preserves the current behavior while moving the
 * integration seams out of the route view. Follow-up issues can deepen the
 * controller further without re-introducing view-level coordination.
 */
export function useEditorWorkspaceController(): EditorWorkspaceController {
  const displayPreferences = useEditorDisplayPreferences()
  const codeLineNumbers = useLivePreviewCodeLineNumbersPreference()
  const editorPane = shallowRef<EditorPaneAdapter | null>(null)
  const previewPane = shallowRef<null | PreviewPaneAdapter>(null)
  const activeCaretOffset = shallowRef(0)
  const activeEditorOffset = shallowRef(0)
  const isExamplesModalOpen = shallowRef(false)
  const isMobile = shallowRef(false)
  const isOutlineOpen = shallowRef(false)
  const isPreviewReady = shallowRef(false)
  const isStarted = shallowRef(false)

  const {
    content,
    copyContent,
    ensureRenderersReady,
    isCopied,
    renderedHtml,
    rendererError,
    setTheme,
    setViewMode,
    sourceMap,
    stats,
    theme,
    updateContent,
    viewMode,
  } = useMarkdownEditor({ renderReady: isPreviewReady })
  const desktop = useDesktop()
  const {
    canOpenDocuments,
    canSaveDocuments,
    checkForDiskChanges,
    currentPath,
    displayName,
    documentKind,
    fileContent,
    handleAppCommand,
    isDesktop,
    isDirty,
    lineEnding,
    loadExampleDocument,
    openDocument,
    openDocumentHandle,
    restoreDraft,
    restoreLastOpenedDocument,
    restoreWorkspaceDraft: restoreDocumentWorkspaceDraft,
    savedContent,
    saveDocument,
    saveDocumentAs,
    startNewDocument,
    statusText,
  } = useDocumentSession({
    content,
    replaceContent: updateContent,
  })
  const {
    activeMatch,
    activeMatchIndex,
    close: closeFindReplace,
    commitReplacement,
    findNext,
    findPrevious,
    isOpen: isFindReplaceOpen,
    matchCase,
    matchCount,
    matches,
    openFind,
    openReplace,
    prepareReplaceAll,
    prepareReplaceCurrent,
    query,
    replaceText,
    requestSelectionSync,
    setMatchCase,
    setQuery,
    setReplaceText,
    showReplace,
  } = useFindReplace({
    content,
  })
  const {
    add: addFolder,
    folders: documentFolders,
    isAvailable: isFolderBrowserAvailable,
    message: folderMessage,
    nodes: folderNodes,
    open: openFolderFile,
    refresh: refreshFolders,
    remove: removeFolder,
    restore: restoreFolders,
    toggle: toggleFolder,
  } = useDocumentFolders({
    currentPath,
    openDocument: openDocumentFromFolder,
  })
  const sidebarTab = shallowRef<SidebarTab>('outline')
  const { pauseTransitionsForPaint, transitionTheme } = useThemeTransition()
  // WebKit retains extra memory when it transitions the initial workspace layout.
  if (desktop.value.isDesktop) pauseTransitionsForPaint()
  const {
    checkNow,
    dismiss: dismissUpdateBanner,
    download: downloadUpdate,
    homebrewUpgradeCommand,
    isHomebrewInstall: isHomebrewInstallRef,
    showBanner,
    startChecking: startUpdateChecks,
    stopChecking: stopUpdateChecks,
    updateAvailable,
    updateInfo,
  } = useUpdateChecker()
  const {
    canInstall,
    dismissOfflineReady,
    dismissRefreshPrompt,
    install,
    needRefresh,
    offlineReady,
    updateApp,
  } = usePwa()
  const documentExport = useDocumentExport({
    content,
    currentPath,
    displayName,
    isMobile,
  })
  const { clearDraft: clearDesktopDraft, restoreStoredDraft: restoreStoredDesktopDraft } =
    useDesktopDraftPersistence({
      content: fileContent,
      currentPath,
      displayName,
      documentKind,
      isDesktop,
      isDirty,
      restoreDraft: restoreDocumentWorkspaceDraft,
      savedContent,
    })
  const { clearDraft, restoreStoredDraft } = useWebDraftPersistence({
    content,
    displayName,
    documentKind,
    isDesktop,
    isDirty,
    lineEnding,
    restoreDraft,
  })
  const tableInsertion = useTableInsertion({ editorPane })

  const bannerStatus = computed(() =>
    updateAvailable.value ? ('update-available' as const) : ('up-to-date' as const),
  )
  const pwaBannerStatus = computed(() =>
    needRefresh.value ? ('update-available' as const) : ('offline-ready' as const),
  )
  const showPwaBanner = computed(
    () => !desktop.value.isDesktop && (needRefresh.value || offlineReady.value),
  )
  const availableModes = computed<ViewMode[]>(() => {
    if (documentKind.value === 'html') return ['preview']

    return isMobile.value ? ['editor', 'preview'] : ['editor', 'split', 'preview']
  })
  const bodyClasses = computed(() => ({
    'is-mobile': isMobile.value,
    'view-editor': viewMode.value === 'editor',
    'view-preview': viewMode.value === 'preview',
    'view-split': viewMode.value === 'split',
  }))
  const outlineHeadings = computed(() => extractHeadings(sourceMap.value))
  const activeOutlineHeadingId = computed(() => {
    let activeHeadingId: null | string = null

    for (const heading of outlineHeadings.value) {
      if (heading.start > activeEditorOffset.value) break
      activeHeadingId = heading.id
    }

    return activeHeadingId
  })
  const activeSourceId = computed<null | string>(() => {
    if (documentKind.value === 'html') return null

    const offset = activeCaretOffset.value
    let activeEntry: MarkdownSourceMapEntry | null = null

    for (const entry of sourceMap.value) {
      const containsOffset =
        offset >= entry.start &&
        (offset < entry.end || (offset === entry.end && offset === content.value.length))
      if (!containsOffset) continue

      if (!activeEntry || entry.end - entry.start < activeEntry.end - activeEntry.start) {
        activeEntry = entry
      }
    }

    return activeEntry?.id ?? null
  })
  const findState = computed(() => ({
    activeMatchIndex: activeMatchIndex.value,
    isOpen: isFindReplaceOpen.value,
    matchCase: matchCase.value,
    matchCount: matchCount.value,
    matches: matches.value,
    query: query.value,
    replaceText: replaceText.value,
    showReplace: showReplace.value,
  }))

  let removeDesktopCommandListener: () => void = () => undefined

  watch(
    theme,
    (newTheme) => {
      document.documentElement.setAttribute('data-theme', newTheme)
    },
    { immediate: true },
  )

  let markdownViewMode = viewMode.value

  watch(documentKind, (kind) => {
    if (kind === 'html') {
      markdownViewMode = viewMode.value
      setViewMode('preview')
      return
    }

    // The viewport may have become mobile while HTML was open, where split mode is unavailable.
    setViewMode(isMobile.value && markdownViewMode === 'split' ? 'editor' : markdownViewMode)
  })

  watch(
    () => [content.value, isMobile.value, sourceMap.value, viewMode.value],
    async () => {
      await nextTick()
      syncPreviewToEditorPosition()
    },
  )

  watch(requestSelectionSync, () => {
    syncFindSelection()
  })

  function attachEditor(adapter: EditorPaneAdapter | null): void {
    editorPane.value = adapter
  }

  function attachPreview(adapter: null | PreviewPaneAdapter): void {
    previewPane.value = adapter
  }

  function closeExamples(): void {
    isExamplesModalOpen.value = false
  }

  function openExamples(): void {
    isExamplesModalOpen.value = true
  }

  function focusFindQuery(): void {
    void nextTick(() => {
      editorPane.value?.focusFindQuery()
    })
  }

  async function openDocumentFromFolder(
    loadHandle: () => Promise<DesktopDocumentHandle | null>,
  ): Promise<void> {
    await performDocumentAction(async () => {
      await openDocumentHandle(loadHandle)
    })
  }

  async function addDocumentFolder(): Promise<void> {
    await addFolder()

    if (documentFolders.value.length > 0) {
      showFolders()
    }
  }

  async function openFolderDocument(node: DocumentFolderNode): Promise<void> {
    await openFolderFile(node.folderId, node.relativePath)
  }

  async function toggleFolderNode(node: DocumentFolderNode): Promise<void> {
    await toggleFolder(node.folderId, node.relativePath)
  }

  function changeSidebarTab(tab: SidebarTab): void {
    sidebarTab.value = tab
    isOutlineOpen.value = true
  }

  function showFolders(): void {
    changeSidebarTab('folders')
  }

  async function restoreDocumentFolders(): Promise<void> {
    await restoreFolders()

    if (documentFolders.value.length > 0 && !isMobile.value) {
      changeSidebarTab('folders')
    }
  }

  async function handleDesktopCommand(command: AppCommand): Promise<void> {
    const isMarkdownOnlyCommand =
      command === 'document:exportHtml' ||
      command === 'document:exportPdf' ||
      command === 'editor:find' ||
      command === 'editor:replace'

    if (documentKind.value === 'html' && isMarkdownOnlyCommand) return

    switch (command) {
      case 'document:exportHtml':
        await documentExport.open('html')
        return
      case 'document:exportPdf':
        if (documentExport.canExportPdf.value) {
          await documentExport.open('pdf')
        }
        return
      case 'editor:find':
        openFindPanel()
        return
      case 'editor:replace':
        openReplacePanel()
        return
      case 'folder:add':
        await addDocumentFolder()
        return
      case 'folder:refresh':
        await refreshFolders()
        return
      case 'update:check':
        await checkNow()
        return
      default:
        await handleAppCommand(command)
    }
  }

  function openFindPanel(): void {
    openFind()
    focusFindQuery()
  }

  function openReplacePanel(): void {
    openReplace()
    focusFindQuery()
  }

  function syncFindSelection(): void {
    const match = activeMatch.value
    if (!match) {
      return
    }

    void nextTick(() => {
      void editorPane.value?.setSelectionRange(match.index, match.end)
    })
  }

  function syncPreviewToEditorPosition(scrollState?: EditorScrollPayload | null): void {
    const effectiveScrollState = scrollState ?? editorPane.value?.getScrollState()
    if (!effectiveScrollState) return

    const sourceOffset = effectiveScrollState.firstVisibleSourceOffset
    activeEditorOffset.value = sourceOffset

    if (isMobile.value || viewMode.value !== 'split') return

    previewPane.value?.scrollToSourceOffset(sourceOffset)
  }

  function syncViewport(width: number, height: number): void {
    const nextIsMobile =
      width <= MOBILE_BREAKPOINT ||
      (width <= LANDSCAPE_PHONE_MAX_WIDTH && height <= LANDSCAPE_PHONE_MAX_HEIGHT)
    isMobile.value = nextIsMobile

    if (nextIsMobile && viewMode.value === 'split') {
      setViewMode('editor')
    }
  }

  async function replaceAll(): Promise<void> {
    const replacementPlan = prepareReplaceAll()
    if (!replacementPlan) {
      return
    }

    const editorAdapter = editorPane.value
    await editorAdapter?.replaceAllContent(replacementPlan.nextContent)
    commitReplacement(replacementPlan.nextActiveIndex)
    editorAdapter?.focus()
  }

  async function replaceCurrent(): Promise<void> {
    const replacementPlan = prepareReplaceCurrent()
    if (!replacementPlan) {
      return
    }

    const editorAdapter = editorPane.value
    await editorAdapter?.replaceRange(
      replacementPlan.match.index,
      replacementPlan.match.end,
      replacementPlan.replacement,
    )
    commitReplacement(replacementPlan.nextActiveIndex)
    editorAdapter?.focus()
  }

  async function focusEditorAfterDocumentAction(): Promise<void> {
    await nextTick()
    editorPane.value?.focus()
  }

  async function performDocumentAction(action: () => Promise<void>): Promise<void> {
    await action()
    await focusEditorAfterDocumentAction()
  }

  async function openWorkspaceDocument(): Promise<void> {
    await performDocumentAction(openDocument)
  }

  async function saveWorkspaceDocument(): Promise<void> {
    await performDocumentAction(saveDocument)
  }

  async function saveWorkspaceDocumentAs(): Promise<void> {
    await performDocumentAction(saveDocumentAs)
  }

  async function startNew(options?: { discardConfirmed: boolean }): Promise<void> {
    await performDocumentAction(async () => {
      await startNewDocument(options)

      if (!content.value) {
        await clearDraft()
        await clearDesktopDraft()
      }
    })
  }

  async function restoreWorkspaceDraft(): Promise<void> {
    await performDocumentAction(async () => {
      if (isDesktop.value) {
        if (await restoreStoredDesktopDraft()) {
          return
        }

        await restoreLastOpenedDocument()
        return
      }

      await restoreStoredDraft()
    })
  }

  async function setWorkspaceTheme(request: ThemeChangeRequest): Promise<void> {
    if (request.theme === theme.value) return

    await transitionTheme(request.theme, setTheme)
  }

  async function loadWorkspaceExample(exampleId: Example['id']): Promise<void> {
    const selectedExample = EXAMPLES.find((example) => example.id === exampleId)
    if (!selectedExample) {
      console.warn(`Unknown example id received: ${exampleId}`)
      return
    }

    await performDocumentAction(async () => {
      await loadExampleDocument({
        content: selectedExample.content.trim(),
        title: selectedExample.title,
      })
      closeExamples()
    })
  }

  async function jumpToOffset(offset: number, end?: number): Promise<void> {
    if (end !== undefined) {
      if (viewMode.value === 'preview') {
        setViewMode('editor')
        await nextTick()
      }
      await editorPane.value?.setSelectionRange(offset, end, true)
      editorPane.value?.flashSelection(offset, end)
      return
    }
    if (isMobile.value || viewMode.value !== 'split') return

    await editorPane.value?.focusAtOffset(offset)
  }

  function revealSelectionInEditor(): void {
    if (documentKind.value === 'html' || isMobile.value || viewMode.value !== 'split') return
    previewPane.value?.revealSelectionInEditor()
  }

  function updateCaretOffset(offset: number): void {
    activeCaretOffset.value = offset
  }

  async function insertTable(): Promise<void> {
    tableInsertion.openPicker()
  }

  function cancelTableInsertion(): void {
    tableInsertion.closePicker()
  }

  async function confirmTableInsertion(): Promise<void> {
    await tableInsertion.confirmInsertion()
  }

  function setTableDimensions(dimensions: { columns: number; rows: number }): void {
    tableInsertion.setDimensions(dimensions)
  }

  function registerDesktopCommands(): void {
    if (!isStarted.value) return
    const onAppCommand = desktop.value?.commands?.onAppCommand
    if (onAppCommand) {
      removeDesktopCommandListener = onAppCommand((command: AppCommand) => {
        void handleDesktopCommand(command).catch((error: unknown) => {
          console.error('Failed to handle desktop app command:', error)
        })
      })
    } else {
      removeDesktopCommandListener = () => undefined
    }
  }

  async function start(): Promise<void> {
    if (typeof window === 'undefined' || isStarted.value === true) {
      return
    }

    // Set flag immediately to prevent concurrent start attempts
    isStarted.value = true

    try {
      window.addEventListener('resize', handleWindowResize)
      window.addEventListener('focus', handleWindowFocus)
      startUpdateChecks()
      syncViewport(window.innerWidth, window.innerHeight)
      await restoreWorkspaceDraft()
      const [folderRestore, rendererRestore] = await Promise.allSettled([
        restoreDocumentFolders().then(registerDesktopCommands),
        ensureRenderersReady().finally(() => {
          isPreviewReady.value = true
        }),
      ])
      if (folderRestore.status === 'rejected') throw folderRestore.reason
      if (rendererRestore.status === 'rejected') throw rendererRestore.reason
    } catch (error) {
      window.removeEventListener('resize', handleWindowResize)
      window.removeEventListener('focus', handleWindowFocus)
      removeDesktopCommandListener()
      removeDesktopCommandListener = () => undefined
      stopUpdateChecks()
      isStarted.value = false
      throw error
    }
  }

  function stop(): void {
    if (isStarted.value !== true) {
      return
    }

    isStarted.value = false

    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', handleWindowResize)
      window.removeEventListener('focus', handleWindowFocus)
    }

    removeDesktopCommandListener()
    removeDesktopCommandListener = () => undefined
    stopUpdateChecks()
  }

  function handleWindowFocus(): void {
    void checkForDiskChanges()
  }

  function handleWindowResize(): void {
    handleViewportResize(window.innerWidth, window.innerHeight)
  }

  function handleViewportResize(width: number, height: number = window.innerHeight): void {
    syncViewport(width, height)
  }

  async function navigateFromOutline(offset: number): Promise<void> {
    activeEditorOffset.value = offset

    if (isMobile.value) {
      isOutlineOpen.value = false
      await nextTick()
    }

    if (viewMode.value !== 'editor') {
      previewPane.value?.scrollToSourceOffset(offset)
    }

    await editorPane.value?.focusAtOffset(offset)
  }

  function toggleOutline(): void {
    isOutlineOpen.value = !isOutlineOpen.value
  }

  function closeFindPanel(): void {
    closeFindReplace()
    editorPane.value?.focus()
  }

  function dismissPwaBanner(): void {
    if (needRefresh.value) {
      dismissRefreshPrompt()
      return
    }

    dismissOfflineReady()
  }

  async function installApp(): Promise<void> {
    await install()
  }

  onMounted(() => {
    void start()
  })

  onUnmounted(() => {
    stop()
  })

  return {
    attach: {
      editor: attachEditor,
      preview: attachPreview,
    },
    display: displayPreferences,
    document: {
      async handleAppCommand(command: AppCommand): Promise<void> {
        await handleDesktopCommand(command)
      },
      async loadExample(exampleId: Example['id']): Promise<void> {
        await loadWorkspaceExample(exampleId)
      },
      async open(): Promise<void> {
        await openWorkspaceDocument()
      },
      async restoreDraft(): Promise<void> {
        await restoreWorkspaceDraft()
      },
      async save(): Promise<void> {
        if (documentKind.value === 'html') return
        await saveWorkspaceDocument()
      },
      async saveAs(): Promise<void> {
        if (documentKind.value === 'html') return
        await saveWorkspaceDocumentAs()
      },
      async startNew(options?: { discardConfirmed: boolean }): Promise<void> {
        await startNew(options)
      },
    },
    editor: {
      cancelTableInsertion,
      confirmTableInsertion,
      async insertTable(): Promise<void> {
        if (documentKind.value === 'html') return
        await insertTable()
      },
      setTableDimensions,
      async setTheme(request: ThemeChangeRequest) {
        await setWorkspaceTheme(request)
      },
      setViewMode(mode) {
        setViewMode(documentKind.value === 'html' ? 'preview' : mode)
      },
      syncPreviewToEditorPosition,
      updateCaretOffset,
      updateContent(value) {
        if (documentKind.value === 'markdown') updateContent(value)
      },
    },
    examples: {
      close: closeExamples,
      open: openExamples,
    },
    export: {
      cancel: documentExport.cancel,
      confirm: documentExport.confirm,
      headerFooterUnavailableReason: documentExport.headerFooterUnavailableReason,
      async html(): Promise<void> {
        if (documentKind.value === 'html') return
        await documentExport.open('html')
      },
      async pdf(): Promise<void> {
        if (documentKind.value === 'html') return
        await documentExport.open('pdf')
      },
      preferences: documentExport.preferences,
      reset: documentExport.reset,
      session: documentExport.session,
      setTitle: documentExport.setTitle,
    },
    find: {
      close: closeFindPanel,
      next: findNext,
      open() {
        if (documentKind.value === 'markdown') openFindPanel()
      },
      openReplace() {
        if (documentKind.value === 'markdown') openReplacePanel()
      },
      previous: findPrevious,
      replaceAll,
      replaceCurrent,
      setMatchCase,
      setQuery,
      setReplaceText,
      state: findState,
    },
    folders: {
      add: addDocumentFolder,
      changeTab: changeSidebarTab,
      open: openFolderDocument,
      refresh: refreshFolders,
      remove: removeFolder,
      toggle: toggleFolderNode,
    },
    outline: {
      navigate: navigateFromOutline,
      toggle: toggleOutline,
    },
    preview: { codeLineNumbers, jumpToOffset, rendererError, revealSelectionInEditor },
    state: {
      activeOutlineHeadingId,
      activeSourceId,
      availableModes,
      bannerStatus,
      bodyClasses,
      canExportPdf: documentExport.canExportPdf,
      canInstall,
      canOpenDocuments,
      canSaveDocuments,
      content,
      currentPath,
      displayName,
      documentKind,
      folderMessage,
      folderNodes,
      homebrewUpgradeCommand,
      isCopied,
      isDesktop,
      isDirty,
      isExamplesModalOpen,
      isFolderBrowserAvailable,
      isHomebrewInstall: isHomebrewInstallRef,
      isMobile,
      isOutlineOpen,
      isPreviewReady: readonly(isPreviewReady),
      isTableDimensionPickerOpen: tableInsertion.isPickerOpen,
      outlineHeadings,
      pdfExportUnavailableReason: documentExport.pdfExportUnavailableReason,
      pwaBannerStatus,
      renderedHtml,
      showBanner,
      showPwaBanner,
      sidebarTab,
      sourceMap,
      stats,
      statusText,
      tableDimensions: tableInsertion.dimensions,
      theme,
      updateInfo,
      viewMode,
    },
    system: {
      handleViewportResize,
      start,
      stop,
    },
    toolbar: {
      copy: copyContent,
      dismissPwaBanner,
      dismissUpdateBanner,
      downloadUpdate,
      install: installApp,
      updateApp,
    },
  }
}
