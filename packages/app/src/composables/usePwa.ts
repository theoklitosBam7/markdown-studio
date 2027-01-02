import { onMounted, readonly, shallowRef } from 'vue'

import type { AppWindow, MarkdownStudioPwaState } from '@/browser-window'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

let testState: MarkdownStudioPwaState | null = null

export function registerPwaServiceWorker(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return
  }

  ensureListeners()
  void registerOfflineWorker()
}

export function resetPwaStateForTests(): void {
  const state = getPwaState()

  if (state.listenersAttached && typeof window !== 'undefined') {
    window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.removeEventListener('appinstalled', handleAppInstalled)
    state.listenersAttached = false
  }

  state.canInstall.value = false
  state.isInstalled.value = false
  state.offlineReady.value = false
  state.promptEvent.value = null
}

export function usePwa() {
  onMounted(() => {
    ensureListeners()
    syncInstallAvailability()
  })

  async function install(): Promise<void> {
    const state = getPwaState()
    const event = state.promptEvent.value as BeforeInstallPromptEvent | null

    if (!event) {
      return
    }

    try {
      await event.prompt()
      const choice = await event.userChoice

      if (choice.outcome === 'accepted') {
        state.promptEvent.value = null
      }

      syncInstallAvailability()
    } catch {
      // Reset state if prompt fails (e.g., user dismissed or prompt already showing)
      syncInstallAvailability()
      throw new Error('Failed to show install prompt')
    }
  }

  function dismissOfflineReady(): void {
    getPwaState().offlineReady.value = false
  }

  const state = getPwaState()

  return {
    canInstall: readonly(state.canInstall),
    dismissOfflineReady,
    install,
    isInstalled: readonly(state.isInstalled),
    offlineReady: readonly(state.offlineReady),
  }
}

function createPwaState(): MarkdownStudioPwaState {
  return {
    canInstall: shallowRef(false),
    isInstalled: shallowRef(false),
    listenersAttached: false,
    offlineReady: shallowRef(false),
    promptEvent: shallowRef<Event | null>(null),
  }
}

function ensureListeners(): void {
  if (typeof window === 'undefined') {
    return
  }

  const state = getPwaState()
  if (state.listenersAttached) {
    return
  }

  syncInstallAvailability()
  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
  window.addEventListener('appinstalled', handleAppInstalled)
  state.listenersAttached = true
}

function getPwaState(): MarkdownStudioPwaState {
  if (typeof window === 'undefined') {
    testState ??= createPwaState()
    return testState
  }

  const browserWindow = window as AppWindow
  browserWindow.__MARKDOWN_STUDIO_PWA_STATE__ ??= createPwaState()
  return browserWindow.__MARKDOWN_STUDIO_PWA_STATE__
}

function handleAppInstalled(): void {
  const state = getPwaState()

  state.promptEvent.value = null
  state.isInstalled.value = true
  state.canInstall.value = false
}

function handleBeforeInstallPrompt(event: Event): void {
  event.preventDefault()
  getPwaState().promptEvent.value = event
  syncInstallAvailability()
}

function isStandaloneDisplayMode(): boolean {
  if (typeof window === 'undefined') {
    return false
  }

  const supportsMatchMedia = typeof window.matchMedia === 'function'

  return (
    (supportsMatchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    (window.navigator as { standalone?: boolean } & Navigator).standalone === true
  )
}

async function registerOfflineWorker(): Promise<void> {
  const state = getPwaState()

  try {
    const existing = await navigator.serviceWorker.getRegistration()
    await navigator.serviceWorker.register('/sw.js')
    // Show the notice only when the worker becomes active for the first time.
    if (existing?.active) return
    await navigator.serviceWorker.ready
    state.offlineReady.value = true
  } catch (error) {
    console.warn('Markdown Studio will not open without a connection.', error)
  }
}

function syncInstallAvailability(): void {
  const state = getPwaState()

  state.isInstalled.value = isStandaloneDisplayMode()
  state.canInstall.value = !state.isInstalled.value && state.promptEvent.value !== null
}
