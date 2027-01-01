import type { AppCommand, DesktopApi } from './types'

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
  INSTALL_IS_HOMEBREW_CHANNEL,
  SHELL_OPEN_EXTERNAL_CHANNEL,
} from './channels'

/** How a desktop shell carries messages between the renderer and its native side. */
export interface DesktopTransport {
  /** The native side owns the reply, so its type is the one that the channel promises. */
  invoke: <Reply>(channel: string, payload?: unknown) => Promise<Reply>
  onAppCommand: (listener: (command: AppCommand) => void) => () => void
}

export function createDesktopApi({ invoke, onAppCommand }: DesktopTransport): DesktopApi {
  return {
    commands: { onAppCommand },
    documents: {
      checkModification: (input) => invoke(DOCUMENTS_CHECK_MODIFICATION_CHANNEL, input),
      clearLastOpened: () => invoke(DOCUMENTS_CLEAR_LAST_OPENED_CHANNEL),
      clearWorkspaceDraft: () => invoke(DOCUMENTS_CLEAR_WORKSPACE_DRAFT_CHANNEL),
      open: () => invoke(DOCUMENTS_OPEN_CHANNEL),
      openPath: (input) => invoke(DOCUMENTS_OPEN_PATH_CHANNEL, input),
      restoreLastOpened: () => invoke(DOCUMENTS_RESTORE_LAST_OPENED_CHANNEL),
      restoreWorkspaceDraft: () => invoke(DOCUMENTS_RESTORE_WORKSPACE_DRAFT_CHANNEL),
      save: (input) => invoke(DOCUMENTS_SAVE_CHANNEL, input),
      saveAs: (input) => invoke(DOCUMENTS_SAVE_AS_CHANNEL, input),
      saveWorkspaceDraft: (input) => invoke(DOCUMENTS_SAVE_WORKSPACE_DRAFT_CHANNEL, input),
    },
    editing: {
      insertText: (text) => invoke(EDITING_INSERT_TEXT_CHANNEL, text),
    },
    exports: {
      exportHtml: (input) => invoke(EXPORTS_HTML_CHANNEL, input),
      exportPdf: (input) => invoke(EXPORTS_PDF_CHANNEL, input),
    },
    folders: {
      add: () => invoke(FOLDERS_ADD_CHANNEL),
      list: (input) => invoke(FOLDERS_LIST_CHANNEL, input),
      remove: (folderId) => invoke(FOLDERS_REMOVE_CHANNEL, folderId),
      restore: () => invoke(FOLDERS_RESTORE_CHANNEL),
    },
    htmlPreview: {
      releaseAssetGrant: (grantId) => invoke(HTML_PREVIEW_RELEASE_ASSET_GRANT_CHANNEL, grantId),
      requestAssetGrant: (input) => invoke(HTML_PREVIEW_REQUEST_ASSET_GRANT_CHANNEL, input),
    },
    images: {
      save: (input) => invoke(IMAGES_SAVE_CHANNEL, input),
    },
    install: {
      isHomebrew: () => invoke(INSTALL_IS_HOMEBREW_CHANNEL),
    },
    isDesktop: true,
    shell: {
      openExternal: (url) => invoke(SHELL_OPEN_EXTERNAL_CHANNEL, url),
    },
  }
}
