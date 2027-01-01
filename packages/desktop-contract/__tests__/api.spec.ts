// @vitest-environment node

import { describe, expect, it, vi } from 'vite-plus/test'

import { createDesktopApi, type DesktopTransport } from '../src/api'

describe('desktop API', () => {
  it('sends a request on its channel and returns the reply', async () => {
    const invoke = vi.fn(async () => ({ path: '/tmp/notes.md' }))
    const api = createDesktopApi({
      invoke: invoke as DesktopTransport['invoke'],
      onAppCommand: () => () => undefined,
    })

    const result = await api.documents.save({ content: '# Notes', path: null })

    expect(result).toEqual({ path: '/tmp/notes.md' })
    expect(invoke).toHaveBeenCalledExactlyOnceWith('documents:save', {
      content: '# Notes',
      path: null,
    })
  })

  it('stops app commands after the listener is removed', () => {
    const listeners = new Set<(command: 'document:open') => void>()
    const api = createDesktopApi({
      invoke: vi.fn(),
      onAppCommand: (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
    })
    const listener = vi.fn()

    const remove = api.commands.onAppCommand(listener)
    listeners.forEach((send) => send('document:open'))
    remove()
    listeners.forEach((send) => send('document:open'))

    expect(listener).toHaveBeenCalledExactlyOnceWith('document:open')
  })
})
