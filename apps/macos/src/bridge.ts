import type { AppCommand, DesktopApi } from '@markdown-studio/desktop-contract/types'

import { createDesktopApi } from '@markdown-studio/desktop-contract/api'
import { EDITING_INSERT_TEXT_CHANNEL } from '@markdown-studio/desktop-contract/channels'

interface BridgeWindow extends Window {
  desktop: DesktopApi
  webkit: { messageHandlers: { desktop: { postMessage: (message: string) => Promise<string> } } }
}

const COMMAND_EVENT = 'markdown-studio:command'
const bridgeWindow = window as unknown as BridgeWindow

bridgeWindow.desktop = createDesktopApi({
  async invoke(channel, payload) {
    // The page edits its own text field, so the text and the undo history stay in one place.
    if (channel === EDITING_INSERT_TEXT_CHANNEL) {
      document.execCommand('insertText', false, String(payload))
      return undefined as never
    }

    const message = JSON.stringify({ channel, payload }, (_key, value: unknown) =>
      value instanceof Uint8Array ? encodeBase64(value) : value,
    )
    return JSON.parse(await bridgeWindow.webkit.messageHandlers.desktop.postMessage(message))
  },
  onAppCommand(listener) {
    const handle = (event: Event) => listener((event as CustomEvent<AppCommand>).detail)
    window.addEventListener(COMMAND_EVENT, handle)
    return () => window.removeEventListener(COMMAND_EVENT, handle)
  },
})

function encodeBase64(bytes: Uint8Array): string {
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
}
