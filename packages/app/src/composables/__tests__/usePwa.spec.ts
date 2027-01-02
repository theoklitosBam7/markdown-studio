import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { defineComponent } from 'vue'

import { mountTracked, restoreProperty } from '@/__tests__/testEnvironment'

import { registerPwaServiceWorker, resetPwaStateForTests, usePwa } from '../usePwa'

class MockBeforeInstallPromptEvent extends Event {
  prompt = vi.fn(async () => undefined)
  userChoice = Promise.resolve({
    outcome: 'accepted' as const,
    platform: 'web',
  })
}

function mountHarness() {
  return mountTracked(
    defineComponent({
      setup() {
        return usePwa()
      },
      template: '<div />',
    }),
  )
}

function stubServiceWorker(container: {
  getRegistration: () => Promise<unknown>
  ready: Promise<unknown>
  register: (scriptURL: string) => Promise<unknown>
}): void {
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: container as unknown as ServiceWorkerContainer,
  })
}

describe('usePwa', () => {
  let originalServiceWorker: PropertyDescriptor | undefined

  beforeEach(() => {
    resetPwaStateForTests()
    originalServiceWorker = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker')
  })

  afterEach(() => {
    restoreProperty(navigator, 'serviceWorker', originalServiceWorker)
    resetPwaStateForTests()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('tracks install availability from browser events', async () => {
    const wrapper = mountHarness()

    expect(wrapper.vm.canInstall).toBe(false)

    window.dispatchEvent(new MockBeforeInstallPromptEvent('beforeinstallprompt'))
    await wrapper.vm.$nextTick()

    expect(wrapper.vm.canInstall).toBe(true)

    window.dispatchEvent(new Event('appinstalled'))
    await wrapper.vm.$nextTick()

    expect(wrapper.vm.canInstall).toBe(false)
    expect(wrapper.vm.isInstalled).toBe(true)
  })

  it('prompts for installation when requested', async () => {
    const wrapper = mountHarness()
    const event = new MockBeforeInstallPromptEvent('beforeinstallprompt')

    window.dispatchEvent(event)
    await wrapper.vm.$nextTick()
    await wrapper.vm.install()

    expect(event.prompt).toHaveBeenCalledTimes(1)
    expect(wrapper.vm.canInstall).toBe(false)
  })

  it('registers the service worker and reports offline readiness on first install', async () => {
    let resolveReady!: (registration: ServiceWorkerRegistration) => void
    const ready = new Promise<ServiceWorkerRegistration>((resolve) => {
      resolveReady = resolve
    })
    const register = vi.fn(async () => ({}) as unknown as ServiceWorkerRegistration)
    stubServiceWorker({
      getRegistration: vi.fn(async () => undefined),
      ready,
      register,
    })

    const wrapper = mountHarness()
    registerPwaServiceWorker()
    await flushPromises()

    expect(register).toHaveBeenCalledWith('/sw.js')
    expect(wrapper.vm.offlineReady).toBe(false)

    resolveReady({} as ServiceWorkerRegistration)
    await flushPromises()

    expect(wrapper.vm.offlineReady).toBe(true)
  })

  it('does not report offline readiness again when a worker is already active', async () => {
    const registration = { active: {} } as unknown as ServiceWorkerRegistration
    const register = vi.fn(async () => registration)
    stubServiceWorker({
      getRegistration: vi.fn(async () => registration),
      ready: Promise.resolve(registration),
      register,
    })

    const wrapper = mountHarness()
    registerPwaServiceWorker()
    await flushPromises()

    expect(register).toHaveBeenCalledWith('/sw.js')
    expect(wrapper.vm.offlineReady).toBe(false)
  })

  it('keeps install availability after the composable is remounted', async () => {
    const firstWrapper = mountHarness()

    window.dispatchEvent(new MockBeforeInstallPromptEvent('beforeinstallprompt'))
    await firstWrapper.vm.$nextTick()
    expect(firstWrapper.vm.canInstall).toBe(true)

    firstWrapper.unmount()

    const secondWrapper = mountHarness()
    await secondWrapper.vm.$nextTick()

    expect(secondWrapper.vm.canInstall).toBe(true)
  })
})
