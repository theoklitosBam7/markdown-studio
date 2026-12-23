import { afterEach, describe, expect, it, vi } from 'vite-plus/test'

import { useExportPreferences } from '../useExportPreferences'

const STORAGE_KEY = 'markdown-studio:export-preferences'

const DESKTOP_DEFAULTS = {
  marginHorizontalMm: 12,
  marginVerticalMm: 14,
  orientation: 'portrait',
  paperSize: 'letter',
}

const DEFAULT_PRESENTATION = {
  hasPageNumbers: false,
  hasTableOfContents: false,
  hasTitleHeader: false,
  theme: 'light',
}

function storePageSetup(pageSetup: unknown, version = 1): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ pageSetup, version }))
}

describe('useExportPreferences', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('defaults to Letter on desktop and to the browser page setup on the web', () => {
    expect(useExportPreferences('desktop').pageSetup.value).toEqual(DESKTOP_DEFAULTS)
    expect(useExportPreferences('web').pageSetup.value.paperSize).toBe('browser-default')
  })

  it('restores the last selected page setup', () => {
    useExportPreferences('desktop').updatePageSetup({
      marginHorizontalMm: 30,
      marginVerticalMm: 0,
      orientation: 'landscape',
      paperSize: 'a4',
    })

    expect(useExportPreferences('desktop').pageSetup.value).toEqual({
      marginHorizontalMm: 30,
      marginVerticalMm: 0,
      orientation: 'landscape',
      paperSize: 'a4',
    })
  })

  it('resets to the runtime defaults and keeps them after a restart', () => {
    const preferences = useExportPreferences('desktop')
    preferences.updatePageSetup({ marginVerticalMm: 40, paperSize: 'a4' })

    preferences.reset()

    expect(preferences.pageSetup.value).toEqual(DESKTOP_DEFAULTS)
    expect(useExportPreferences('desktop').pageSetup.value).toEqual(DESKTOP_DEFAULTS)
  })

  it('restores the last selected presentation and page setup together', () => {
    const preferences = useExportPreferences('desktop')
    preferences.updatePageSetup({ paperSize: 'a4' })
    preferences.updatePresentation({ hasTitleHeader: true, theme: 'dark' })
    preferences.updatePresentation({ hasTableOfContents: true })

    const restored = useExportPreferences('desktop')

    expect(restored.presentation.value).toEqual({
      hasPageNumbers: false,
      hasTableOfContents: true,
      hasTitleHeader: true,
      theme: 'dark',
    })
    expect(restored.pageSetup.value.paperSize).toBe('a4')
    restored.reset()
    expect(useExportPreferences('desktop').presentation.value).toEqual(DEFAULT_PRESENTATION)
  })

  it('keeps a page setup saved before the presentation settings existed', () => {
    storePageSetup({ ...DESKTOP_DEFAULTS, paperSize: 'a4' })

    const preferences = useExportPreferences('desktop')

    expect(preferences.pageSetup.value.paperSize).toBe('a4')
    expect(preferences.presentation.value).toEqual(DEFAULT_PRESENTATION)
  })

  it('replaces each invalid presentation field with its default', () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        presentation: {
          hasPageNumbers: true,
          hasTableOfContents: 'yes',
          hasTitleHeader: 1,
          theme: 'dark; }',
        },
        version: 1,
      }),
    )

    expect(useExportPreferences('desktop').presentation.value).toEqual({
      ...DEFAULT_PRESENTATION,
      hasPageNumbers: true,
    })
  })

  it('keeps valid saved fields and replaces each invalid field with its default', () => {
    storePageSetup({
      marginHorizontalMm: 51,
      marginVerticalMm: '20',
      orientation: 'landscape',
      paperSize: 'a4; } body { display: none',
    })

    expect(useExportPreferences('desktop').pageSetup.value).toEqual({
      ...DESKTOP_DEFAULTS,
      orientation: 'landscape',
    })
  })

  it('does not restore the browser page setup on desktop', () => {
    storePageSetup({ ...DESKTOP_DEFAULTS, paperSize: 'browser-default' })

    expect(useExportPreferences('desktop').pageSetup.value.paperSize).toBe('letter')
  })

  it.each(['{', 'null', JSON.stringify({ pageSetup: { paperSize: 'a4' }, version: 2 })])(
    'uses the defaults for the unreadable record %s',
    (record) => {
      window.localStorage.setItem(STORAGE_KEY, record)

      expect(useExportPreferences('desktop').pageSetup.value).toEqual(DESKTOP_DEFAULTS)
    },
  )

  it('applies a change for the session and reports that it could not be saved', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError')
    })
    const preferences = useExportPreferences('desktop')

    preferences.updatePageSetup({ paperSize: 'a4' })

    expect(preferences.pageSetup.value.paperSize).toBe('a4')
    expect(preferences.persistenceError.value).toBe('Could not save export settings.')
  })

  it('uses the defaults when storage cannot be read', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })

    const preferences = useExportPreferences('desktop')

    expect(preferences.pageSetup.value).toEqual(DESKTOP_DEFAULTS)
    expect(preferences.persistenceError.value).toBe('Could not restore export settings.')
  })
})
