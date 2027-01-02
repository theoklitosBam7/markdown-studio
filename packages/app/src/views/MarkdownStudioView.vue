<script setup lang="ts">
import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue'

import type { DiagramPreset } from '@/features/markdown/types/diagram'
import type { EditorScrollPayload, ShortcutBinding } from '@/features/markdown/types'

import HtmlPreviewSurface from '@/features/html-preview/components/HtmlPreviewSurface.vue'
import ClearDocumentDialog from '@/features/markdown/components/ClearDocumentDialog.vue'
import CommandPalette from '@/features/markdown/components/CommandPalette.vue'
import DiagramPicker from '@/features/markdown/components/DiagramPicker.vue'
import EditorPane from '@/features/markdown/components/EditorPane.vue'
import EditorDisplaySettings from '@/features/markdown/components/EditorDisplaySettings.vue'
import ExportSettingsDialog from '@/features/markdown/components/ExportSettingsDialog.vue'
import ExamplesModal from '@/features/markdown/components/ExamplesModal.vue'
import FolderSidebar from '@/features/markdown/components/FolderSidebar.vue'
import OutlineSidebar from '@/features/markdown/components/OutlineSidebar.vue'
import PreviewPane from '@/features/markdown/components/PreviewPane.vue'
import PwaBanner from '@/features/markdown/components/PwaBanner.vue'
import ShortcutsHelp from '@/features/markdown/components/ShortcutsHelp.vue'
import StatusBar from '@/features/markdown/components/StatusBar.vue'
import TableDimensionPicker from '@/features/markdown/components/TableDimensionPicker.vue'
import Toolbar from '@/features/markdown/components/Toolbar.vue'
import UpdateBanner from '@/features/markdown/components/UpdateBanner.vue'
import WorkspaceSidebarLayout from '@/features/markdown/components/WorkspaceSidebarLayout.vue'
import WorkspaceSplitLayout from '@/features/markdown/components/WorkspaceSplitLayout.vue'
import WorkspaceRail from '@/components/base/WorkspaceRail.vue'
import { useCommandPalette } from '@/features/markdown/composables/useCommandPalette'
import { useEditorWorkspaceCommands } from '@/features/markdown/composables/useEditorWorkspaceCommands'
import { useEditorWorkspaceController } from '@/features/markdown/composables/useEditorWorkspaceController'
import { useShortcuts } from '@/features/markdown/composables/useShortcuts'

const workspace = useEditorWorkspaceController()
const isEditorDisplayOpen = shallowRef(false)
const displayReturnFocus = shallowRef<HTMLElement | null>(null)
let paletteInitiator: HTMLElement | null = null
const isDiagramPickerOpen = shallowRef(false)
const commands = useEditorWorkspaceCommands(workspace, { openDiagramPicker, openEditorDisplay })
const commandPalette = useCommandPalette({ commands })
const isShortcutsHelpOpen = shallowRef(false)
const isClearConfirmOpen = shallowRef(false)

watch(commandPalette.isOpen, (open) => {
  if (open && document.activeElement instanceof HTMLElement) {
    paletteInitiator = document.activeElement
  }
})

// The palette closes without restoring focus, so the dialog would return it to a removed input.
watch(workspace.export.session, (session, previous) => {
  if (session && !previous && document.activeElement?.closest('.command-palette')) {
    paletteInitiator?.focus()
  }
})

async function closeDiagramPicker(preset?: DiagramPreset): Promise<void> {
  isDiagramPickerOpen.value = false
  await nextTick()
  if (preset) await editorPaneRef.value?.insertDiagram(preset)
  else editorPaneRef.value?.focus()
}

function openDiagramPicker(): void {
  if (viewMode.value === 'preview') workspace.editor.setViewMode('editor')
  isDiagramPickerOpen.value = true
}

async function openEditorDisplay(): Promise<void> {
  const active = document.activeElement
  displayReturnFocus.value =
    active instanceof HTMLElement && !active.closest('.command-palette') ? active : paletteInitiator
  commandPalette.close()
  await nextTick()
  isEditorDisplayOpen.value = true
}

const bindings = computed<ShortcutBinding[]>(() => [
  ...commands.value
    .filter((command) => command.shortcut)
    .map((command) => ({
      condition: () => command.disabledReason === null,
      group: command.group,
      handler: () => void command.run(),
      id: command.id,
      keys: command.shortcut!,
      label: command.title,
    })),
  {
    group: 'View',
    handler: commandPalette.open,
    id: 'shortcuts:palette' as const,
    keys: ['Mod', 'K'],
    label: 'Command Palette',
  },
  {
    group: 'View',
    handler: () => {
      isShortcutsHelpOpen.value = true
    },
    id: 'shortcuts:help' as const,
    keys: ['?'],
    label: 'Keyboard Shortcuts',
  },
  {
    aliases: [['F3']],
    condition: () => workspace.find.state.value.isOpen,
    group: 'Editor',
    handler: () => workspace.find.next(),
    id: 'shortcuts:find-next' as const,
    keys: ['Mod', 'G'],
    label: 'Find Next',
  },
  {
    aliases: [['Shift', 'F3']],
    condition: () => workspace.find.state.value.isOpen,
    group: 'Editor',
    handler: () => workspace.find.previous(),
    id: 'shortcuts:find-previous' as const,
    keys: ['Mod', 'Shift', 'G'],
    label: 'Find Previous',
  },
])

const isOverlayOpen = () =>
  isExamplesModalOpen.value ||
  isShortcutsHelpOpen.value ||
  isClearConfirmOpen.value ||
  commandPalette.isOpen.value ||
  isEditorDisplayOpen.value ||
  isDiagramPickerOpen.value ||
  workspace.export.session.value !== null ||
  workspace.state.isTableDimensionPickerOpen.value

const { shortcuts } = useShortcuts({
  bindings,
  isOverlayOpen,
})

const {
  activeOutlineHeadingId,
  activeSourceId,
  availableModes,
  bannerStatus,
  bodyClasses,
  canExportPdf,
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
  isHomebrewInstall,
  isMobile,
  isOutlineOpen,
  isPreviewReady,
  outlineHeadings,
  pdfExportUnavailableReason,
  pwaBannerStatus,
  renderedHtml,
  showBanner,
  showPwaBanner,
  sidebarTab,
  sourceMap,
  stats,
  statusText,
  theme,
  updateInfo,
  viewMode,
} = workspace.state
const visibleSidebarKind = computed(() =>
  isFolderBrowserAvailable.value && sidebarTab.value === 'folders' ? 'folders' : 'outline',
)
const editorPaneRef = useTemplateRef<InstanceType<typeof EditorPane>>('editorPane')
const previewPaneRef = useTemplateRef<InstanceType<typeof PreviewPane>>('previewPane')

watch(
  editorPaneRef,
  (editorPane) => {
    if (!editorPane) {
      workspace.attach.editor(null)
      return
    }

    workspace.attach.editor({
      flashSelection: (start, end) => editorPane.flashSelection(start, end),
      focus: () => editorPane.focus(),
      focusAtOffset: (offset) => editorPane.focusAtOffset(offset),
      focusFindQuery: () => editorPane.focusFindQuery(),
      getScrollState: () => editorPane.getScrollState(),
      insertText: (text) => editorPane.insertText(text),
      replaceAllContent: (content) => editorPane.replaceAllContent(content),
      replaceRange: (start, end, replacement) => editorPane.replaceRange(start, end, replacement),
      setSelectionRange: (start, end, shouldFocus) =>
        editorPane.setSelectionRange(start, end, shouldFocus),
    })
  },
  { immediate: true },
)

watch(
  previewPaneRef,
  (previewPane) => {
    if (!previewPane) {
      workspace.attach.preview(null)
      return
    }

    workspace.attach.preview({
      revealSelectionInEditor: () => previewPane.revealSelectionInEditor(),
      scrollToSourceOffset: (offset) => previewPane.scrollToSourceOffset(offset),
    })
  },
  { immediate: true },
)

function closeShortcutsHelp(): void {
  isShortcutsHelpOpen.value = false
}

function confirmClearDocument(): void {
  isClearConfirmOpen.value = false
  void workspace.document.startNew({ discardConfirmed: true }).catch((error: unknown) => {
    console.error('Failed to start new document:', error)
  })
}

function handleClearRequest(): void {
  isClearConfirmOpen.value = true
}

function handleEditorScroll(scrollState: EditorScrollPayload): void {
  workspace.editor.syncPreviewToEditorPosition(scrollState)
}

function handleExportHtml(): void {
  void workspace.export.html().catch((error: unknown) => {
    console.error('Failed to export HTML:', error)
  })
}

function handleExportPdf(): void {
  void workspace.export.pdf().catch((error: unknown) => {
    console.error('Failed to export PDF:', error)
  })
}

function handleFindAction(action: { type: string; value?: unknown }): void {
  switch (action.type) {
    case 'close':
      workspace.find.close()
      return
    case 'next':
      workspace.find.next()
      return
    case 'open':
      workspace.find.open()
      return
    case 'open-replace':
      workspace.find.openReplace()
      return
    case 'previous':
      workspace.find.previous()
      return
    case 'replace-all':
      void workspace.find.replaceAll()
      return
    case 'replace-current':
      void workspace.find.replaceCurrent()
      return
    case 'set-match-case':
      workspace.find.setMatchCase(action.value as boolean)
      return
    case 'set-query':
      workspace.find.setQuery(action.value as string)
      return
    case 'set-replace-text':
      workspace.find.setReplaceText(action.value as string)
      return
  }
}

function handleInsertTable(): void {
  void workspace.editor.insertTable().catch((error: unknown) => {
    console.error('Failed to insert table:', error)
  })
}

function handleInstall(): void {
  void workspace.toolbar.install().catch((error: unknown) => {
    console.error('Failed to trigger web app install:', error)
  })
}

function handleReplaceSourceRange(start: number, end: number, replacement: string): void {
  void editorPaneRef.value?.replaceRange(start, end, replacement)
}

function handleTableDimensionsUpdate(dimensions: { columns: number; rows: number }): void {
  workspace.editor.setTableDimensions(dimensions)
}

function handleTableInsertionCancel(): void {
  workspace.editor.cancelTableInsertion()
}

function handleTableInsertionConfirm(): void {
  void workspace.editor.confirmTableInsertion().catch((error: unknown) => {
    console.error('Failed to confirm table insertion:', error)
  })
}
</script>

<template>
  <div class="markdown-studio" :class="bodyClasses">
    <a class="skip-link" href="#workspace-main">Skip to Editor Workspace</a>

    <WorkspaceRail
      v-if="!isMobile"
      :can-install="canInstall"
      :is-copied="isCopied"
      :is-html-preview="documentKind === 'html'"
      :is-outline-open="isOutlineOpen"
      @clear="handleClearRequest"
      @copy="workspace.toolbar.copy"
      @find="workspace.find.open"
      @insert-table="handleInsertTable"
      @install="handleInstall"
      @open-examples="workspace.examples.open"
      @toggle-outline="workspace.outline.toggle"
    />

    <div class="workspace-shell">
      <Toolbar
        :available-modes="availableModes"
        :can-export-pdf="canExportPdf"
        :can-open-documents="canOpenDocuments"
        :can-install="canInstall"
        :can-save-documents="canSaveDocuments"
        :document-name="displayName"
        :is-mobile="isMobile"
        :is-html-preview="documentKind === 'html'"
        :is-outline-open="isOutlineOpen"
        :is-dirty="isDirty"
        :view-mode="viewMode"
        :pdf-export-unavailable-reason="pdfExportUnavailableReason"
        :theme="theme"
        :is-copied="isCopied"
        @install="handleInstall"
        @open-document="workspace.document.open"
        @open-find="workspace.find.open"
        @update:view-mode="workspace.editor.setViewMode"
        @update:theme="workspace.editor.setTheme"
        @open-examples="workspace.examples.open"
        @open-shortcuts="isShortcutsHelpOpen = true"
        @open-editor-display="openEditorDisplay"
        @clear="handleClearRequest"
        @copy="workspace.toolbar.copy"
        @insert-table="handleInsertTable"
        @export-html="handleExportHtml"
        @export-pdf="handleExportPdf"
        @save-document="workspace.document.save"
        @toggle-outline="workspace.outline.toggle"
      />

      <Transition name="banner-slide">
        <UpdateBanner
          v-if="showBanner"
          :status="bannerStatus"
          :current-version="updateInfo?.currentVersion"
          :latest-version="updateInfo?.latestVersion"
          :is-homebrew-install="isHomebrewInstall"
          :homebrew-upgrade-command="homebrewUpgradeCommand"
          @dismiss="workspace.toolbar.dismissUpdateBanner"
          @download="workspace.toolbar.downloadUpdate"
        />
      </Transition>

      <Transition name="banner-slide">
        <PwaBanner
          v-if="showPwaBanner"
          :status="pwaBannerStatus"
          @dismiss="workspace.toolbar.dismissPwaBanner"
          @refresh="workspace.toolbar.updateApp"
        />
      </Transition>

      <main id="workspace-main" tabindex="-1" class="main-content">
        <WorkspaceSidebarLayout
          :visible="isOutlineOpen"
          :is-mobile="isMobile"
          :view-mode="viewMode"
          :kind="visibleSidebarKind"
        >
          <template #sidebar>
            <FolderSidebar
              v-if="visibleSidebarKind === 'folders'"
              key="folders"
              :active-path="currentPath"
              :message="folderMessage"
              :nodes="folderNodes"
              tab="folders"
              @add="workspace.folders.add"
              @change-tab="workspace.folders.changeTab"
              @open="workspace.folders.open"
              @remove="workspace.folders.remove"
              @toggle="workspace.folders.toggle"
            />
            <OutlineSidebar
              v-else
              key="outline"
              :active-heading-id="activeOutlineHeadingId"
              :folder-tab-available="isFolderBrowserAvailable"
              :headings="outlineHeadings"
              tab="outline"
              @change-tab="workspace.folders.changeTab"
              @navigate="workspace.outline.navigate"
            />
          </template>
          <HtmlPreviewSurface
            v-if="documentKind === 'html'"
            :content="content"
            :document-path="currentPath"
          />
          <WorkspaceSplitLayout v-else :view-mode="viewMode">
            <template #editor>
              <!-- workspace.find.state is a ComputedRef, so we pass its current snapshot via .value -->
              <EditorPane
                ref="editorPane"
                :content="content"
                :document-path="currentPath"
                :display-preferences="workspace.display.preferences.value"
                :find-state="workspace.find.state.value"
                @caret-change="workspace.editor.updateCaretOffset"
                @find-action="handleFindAction"
                @insert-diagram="openDiagramPicker"
                @scroll="handleEditorScroll"
                @update:content="workspace.editor.updateContent"
              />
            </template>
            <template #preview>
              <PreviewPane
                ref="previewPane"
                :active-source-id="activeSourceId"
                :code-line-numbers="workspace.preview.codeLineNumbers.preferredValue.value"
                :command-palette-open="commandPalette.isOpen.value"
                :notice="
                  workspace.preview.rendererError.value ??
                  workspace.preview.codeLineNumbers.storageError.value
                "
                :document-path="currentPath"
                :html="renderedHtml"
                :ready="isPreviewReady"
                :source-content="content"
                :source-map="sourceMap"
                :source-navigation-enabled="!isMobile && viewMode === 'split'"
                :theme="theme"
                @jump-to-offset="workspace.preview.jumpToOffset"
                @replace-source-range="handleReplaceSourceRange"
              />
            </template>
          </WorkspaceSplitLayout>
        </WorkspaceSidebarLayout>
      </main>

      <StatusBar
        :chars="stats.chars"
        :diagrams="stats.diagrams"
        :is-html-preview="documentKind === 'html'"
        :lines="stats.lines"
        :status="statusText"
        :words="stats.words"
      />
    </div>

    <ClearDocumentDialog
      :is-open="isClearConfirmOpen"
      @cancel="isClearConfirmOpen = false"
      @confirm="confirmClearDocument"
    />

    <ExamplesModal
      :is-open="isExamplesModalOpen"
      @close="workspace.examples.close"
      @select="workspace.document.loadExample"
    />

    <ExportSettingsDialog
      :header-footer-unavailable-reason="workspace.export.headerFooterUnavailableReason.value"
      :is-desktop="isDesktop"
      :page-setup="workspace.export.preferences.pageSetup.value"
      :persistence-error="workspace.export.preferences.persistenceError.value"
      :presentation="workspace.export.preferences.presentation.value"
      :session="workspace.export.session.value"
      @cancel="workspace.export.cancel"
      @confirm="workspace.export.confirm"
      @reset="workspace.export.reset"
      @update-page-setup="workspace.export.preferences.updatePageSetup"
      @update-presentation="workspace.export.preferences.updatePresentation"
      @update-title="workspace.export.setTitle"
    />

    <EditorDisplaySettings
      :is-open="isEditorDisplayOpen"
      :is-mobile="isMobile"
      :preferences="workspace.display.preferences.value"
      :persistence-error="workspace.display.persistenceError.value"
      :return-focus="displayReturnFocus"
      @close="isEditorDisplayOpen = false"
      @update="workspace.display.update"
      @reset="workspace.display.reset"
      @retry="workspace.display.retryPersistence"
    />

    <CommandPalette
      :active-command-id="commandPalette.activeCommandId.value"
      :is-open="commandPalette.isOpen.value"
      :query="commandPalette.query.value"
      :results="commandPalette.results.value"
      @close="commandPalette.close"
      @execute="commandPalette.execute"
      @move-active="commandPalette.moveActive"
      @update:query="commandPalette.setQuery"
    />

    <ShortcutsHelp
      :is-open="isShortcutsHelpOpen"
      :shortcuts="shortcuts"
      @close="closeShortcutsHelp"
    />

    <DiagramPicker
      v-if="isDiagramPickerOpen"
      @cancel="closeDiagramPicker()"
      @select="closeDiagramPicker"
    />
    <TableDimensionPicker
      :columns="workspace.state.tableDimensions.value.columns"
      :is-open="workspace.state.isTableDimensionPickerOpen.value"
      :rows="workspace.state.tableDimensions.value.rows"
      @cancel="handleTableInsertionCancel"
      @confirm="handleTableInsertionConfirm"
      @update:columns="
        (columns) =>
          handleTableDimensionsUpdate({
            columns,
            rows: workspace.state.tableDimensions.value.rows,
          })
      "
      @update:rows="
        (rows) =>
          handleTableDimensionsUpdate({
            columns: workspace.state.tableDimensions.value.columns,
            rows,
          })
      "
    />
  </div>
</template>

<style scoped>
.skip-link {
  position: fixed;
  z-index: 1001;
  top: 10px;
  left: 10px;
  padding: 10px 14px;
  transform: translateY(-150%);
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--raised-bg);
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
}

.skip-link:focus-visible {
  transform: translateY(0);
}

.markdown-studio {
  display: flex;
  flex-direction: row;
  min-width: 0;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  background: var(--workspace-bg);
}

.workspace-shell {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  overflow: hidden;
  background: var(--workspace-bg);
}

.main-content {
  flex: 1;
  display: flex;
  overflow: hidden;
  min-height: 0;
  background: var(--workspace-bg);
}

.main-content :deep(.editor-body) {
  background: var(--editor-bg);
}

.main-content :deep(.preview-scroll) {
  background: var(--preview-bg);
}

@media (max-width: 700px) {
  .markdown-studio {
    flex-direction: column;
  }

  .main-content {
    flex-direction: column;
  }

  .markdown-studio :deep(.editor-pane),
  .markdown-studio :deep(.preview-pane) {
    min-height: 0;
  }
}

.banner-slide-enter-active,
.banner-slide-leave-active {
  transition:
    max-height 0.3s ease,
    opacity 0.3s ease,
    padding-top 0.3s ease,
    padding-bottom 0.3s ease;
  overflow: hidden;
}

.banner-slide-enter-from,
.banner-slide-leave-to {
  max-height: 0;
  opacity: 0;
  padding-top: 0;
  padding-bottom: 0;
}

.banner-slide-enter-to,
.banner-slide-leave-from {
  max-height: 60px;
  opacity: 1;
}
</style>
