import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vite-plus/test'

import { trackMountedWrapper, unmountTrackedWrappers } from '@/__tests__/testEnvironment'

import { DEFAULT_EXPORT_PRESENTATION } from '../../types/exportSettings'
import type { ExportPageSetup, ExportPresentation, ExportSession } from '../../types/exportSettings'

import ExportSettingsDialog from '../ExportSettingsDialog.vue'

const LETTER: ExportPageSetup = {
  marginHorizontalMm: 12,
  marginVerticalMm: 14,
  orientation: 'portrait',
  paperSize: 'letter',
}

interface DialogOptions {
  headerFooterUnavailableReason?: string
  isDesktop?: boolean
  pageSetup?: Partial<ExportPageSetup>
  persistenceError?: null | string
  presentation?: Partial<ExportPresentation>
  session?: Partial<ExportSession>
}

function mountDialog(options: DialogOptions = {}) {
  return trackMountedWrapper(
    mount(ExportSettingsDialog, {
      attachTo: document.body,
      props: {
        headerFooterUnavailableReason: options.headerFooterUnavailableReason ?? '',
        isDesktop: options.isDesktop ?? true,
        pageSetup: { ...LETTER, ...options.pageSetup },
        persistenceError: options.persistenceError ?? null,
        presentation: { ...DEFAULT_EXPORT_PRESENTATION, ...options.presentation },
        session: {
          diagnostics: [],
          errorMessage: null,
          format: 'pdf',
          hasContentsHeadings: true,
          status: 'ready',
          title: 'notes',
          ...options.session,
        },
      },
    }),
  )
}

describe('ExportSettingsDialog', () => {
  afterEach(unmountTrackedWrappers)

  it('offers page setup for PDF Export with the last selected values', () => {
    const wrapper = mountDialog({ pageSetup: { marginVerticalMm: 20, orientation: 'landscape' } })
    const paperSize = wrapper.get<HTMLSelectElement>('[name="paperSize"]')

    expect(wrapper.get('h2').text()).toBe('Export PDF')
    expect(wrapper.get<HTMLInputElement>('[name="title"]').element.value).toBe('notes')
    expect(paperSize.element.value).toBe('letter')
    expect(paperSize.findAll('option').map((option) => option.text())).toEqual(['A4', 'Letter'])
    expect(wrapper.get<HTMLSelectElement>('[name="orientation"]').element.value).toBe('landscape')
    expect(wrapper.get<HTMLInputElement>('[name="marginVerticalMm"]').element.value).toBe('20')
  })

  it('explains that page setup does not apply to HTML Export', () => {
    const wrapper = mountDialog({ session: { format: 'html' } })

    expect(wrapper.get('h2').text()).toBe('Export HTML')
    expect(wrapper.text()).toContain(
      'Paper size, orientation, margins, header, and footer apply to PDF only.',
    )
    expect(wrapper.find('[name="paperSize"]').exists()).toBe(false)
    expect(wrapper.find('[name="hasTitleHeader"]').exists()).toBe(false)
    expect(wrapper.find('[name="hasPageNumbers"]').exists()).toBe(false)
    expect(wrapper.find('[name="theme"]').exists()).toBe(true)
    expect(wrapper.find('[name="hasTableOfContents"]').exists()).toBe(true)
  })

  it('leaves orientation and margins to the browser until a paper size is selected', async () => {
    const wrapper = mountDialog({ isDesktop: false, pageSetup: { paperSize: 'browser-default' } })

    expect(wrapper.get('[name="paperSize"]').text()).toContain('Browser default')
    expect(wrapper.find('[name="orientation"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Select a paper size to set the orientation and margins.')

    await wrapper.setProps({ pageSetup: LETTER })

    expect(wrapper.find('[name="orientation"]').exists()).toBe(true)
    expect(wrapper.text()).toContain(
      'The print settings in your browser can override these values.',
    )
  })

  it('reports each changed setting', async () => {
    const wrapper = mountDialog()

    await wrapper.get('[name="title"]').setValue('Report')
    await wrapper.get('[name="paperSize"]').setValue('a4')
    await wrapper.get('[name="orientation"]').setValue('landscape')
    await wrapper.get('[name="marginVerticalMm"]').setValue('0')
    await wrapper.get('[name="marginHorizontalMm"]').setValue('50')

    expect(wrapper.emitted('updateTitle')).toEqual([['Report']])
    expect(wrapper.emitted('updatePageSetup')).toEqual([
      [{ paperSize: 'a4' }],
      [{ orientation: 'landscape' }],
      [{ marginVerticalMm: 0 }],
      [{ marginHorizontalMm: 50 }],
    ])
  })

  it('shows and reports each presentation setting', async () => {
    const wrapper = mountDialog({ presentation: { hasTitleHeader: true, theme: 'dark' } })

    expect(wrapper.get<HTMLSelectElement>('[name="theme"]').element.value).toBe('dark')
    expect(wrapper.get<HTMLInputElement>('[name="hasTitleHeader"]').element.checked).toBe(true)
    expect(wrapper.get<HTMLInputElement>('[name="hasPageNumbers"]').element.checked).toBe(false)

    await wrapper.get('[name="theme"]').setValue('light')
    await wrapper.get('[name="hasTableOfContents"]').setValue(true)
    await wrapper.get('[name="hasTitleHeader"]').setValue(false)
    await wrapper.get('[name="hasPageNumbers"]').setValue(true)

    expect(wrapper.emitted('updatePresentation')).toEqual([
      [{ theme: 'light' }],
      [{ hasTableOfContents: true }],
      [{ hasTitleHeader: false }],
      [{ hasPageNumbers: true }],
    ])
  })

  it('disables the header and footer with a reason and keeps the saved choice', () => {
    const wrapper = mountDialog({
      headerFooterUnavailableReason: 'The margins are too small.',
      presentation: { hasTitleHeader: true },
    })

    for (const name of ['hasTitleHeader', 'hasPageNumbers']) {
      const input = wrapper.get<HTMLInputElement>(`[name="${name}"]`)
      expect(input.element.disabled).toBe(true)
      const reason = wrapper.get(`#${input.attributes('aria-describedby')}`)
      expect(reason.text()).toBe('The margins are too small.')
    }
    expect(wrapper.get<HTMLInputElement>('[name="hasTitleHeader"]').element.checked).toBe(true)
  })

  it('disables the header and footer as soon as the typed margin is below 8 mm', async () => {
    const wrapper = mountDialog({ presentation: { hasTitleHeader: true } })
    const margin = wrapper.get<HTMLInputElement>('[name="marginVerticalMm"]')
    const header = wrapper.get<HTMLInputElement>('[name="hasTitleHeader"]')

    margin.element.value = '7'
    await margin.trigger('input')
    expect(header.element.disabled).toBe(true)
    expect(wrapper.text()).toContain('need top and bottom margins of 8 mm or more.')

    margin.element.value = '8'
    await margin.trigger('input')
    expect(header.element.disabled).toBe(false)
  })

  it('warns that the browser margins can hide a selected header or footer', async () => {
    const wrapper = mountDialog({ isDesktop: false, pageSetup: { paperSize: 'browser-default' } })
    const warning =
      'Your browser can hide the header and footer if its print margins are too small.'

    expect(wrapper.text()).not.toContain(warning)
    await wrapper.setProps({
      presentation: { ...DEFAULT_EXPORT_PRESENTATION, hasPageNumbers: true },
    })
    expect(wrapper.text()).toContain(warning)
  })

  it('explains that a document without headings gets no table of contents', async () => {
    const note = 'This document has no headings of level 1 to 3, so it gets no table of contents.'
    const wrapper = mountDialog({ session: { hasContentsHeadings: false } })

    expect(wrapper.text()).not.toContain(note)
    await wrapper.setProps({
      presentation: { ...DEFAULT_EXPORT_PRESENTATION, hasTableOfContents: true },
    })
    expect(wrapper.text()).toContain(note)
  })

  it.each(['', '-1', '51', '2.5'])('blocks the export for the margin "%s"', async (margin) => {
    const wrapper = mountDialog()
    const input = wrapper.get('[name="marginVerticalMm"]')

    await input.setValue(margin)
    await wrapper.get('form').trigger('submit')

    expect(input.attributes('aria-invalid')).toBe('true')
    expect(wrapper.text()).toContain('Enter a whole number from 0 to 50.')
    expect(wrapper.emitted('updatePageSetup')).toBeUndefined()
    expect(wrapper.emitted('confirm')).toBeUndefined()

    await wrapper.get('button[aria-label="Reset export settings"]').trigger('click')

    expect(wrapper.get<HTMLInputElement>('[name="marginVerticalMm"]').element.value).toBe('14')
    expect(wrapper.emitted('reset')).toHaveLength(1)
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
  })

  it('keeps an invalid margin visible when another setting changes', async () => {
    const wrapper = mountDialog()
    const input = wrapper.get<HTMLInputElement>('[name="marginHorizontalMm"]')
    input.element.value = '6'
    await input.trigger('input')
    input.element.value = '60'
    await input.trigger('input')
    await input.trigger('change')

    await wrapper.setProps({ pageSetup: { ...LETTER, orientation: 'landscape' } })

    expect(wrapper.emitted('updatePageSetup')).toBeUndefined()
    expect(input.element.value).toBe('60')
    expect(input.attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
  })

  it('shows diagram diagnostics and still allows the export', async () => {
    const wrapper = mountDialog({
      session: {
        diagnostics: [
          { code: 'mermaid-render-failed', message: 'Parse error A', severity: 'warning' },
          { code: 'mermaid-render-failed', message: 'Parse error B', severity: 'warning' },
        ],
      },
    })

    expect(wrapper.text()).toContain('2 diagrams could not be rendered.')
    expect(wrapper.text()).toContain('Parse error A')
    expect(wrapper.text()).toContain('Parse error B')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
  })

  it.each([
    [['math'], '1 equation could not be rendered. The export shows an error in its place.'],
    [['math', 'math'], '2 equations could not be rendered.'],
    [
      ['math', 'mermaid', 'mermaid'],
      '1 equation and 2 diagrams could not be rendered. The export shows an error in place of each one.',
    ],
  ] as const)('names the failed content for %j', (kinds, summary) => {
    const wrapper = mountDialog({
      session: {
        diagnostics: kinds.map((kind) => ({
          code: `${kind}-render-failed` as const,
          message: 'Parse error',
          severity: 'warning',
        })),
      },
    })

    expect(wrapper.get('.export-settings__warning').text()).toContain(summary)
  })

  it('announces an export error and a storage error', () => {
    const wrapper = mountDialog({
      persistenceError: 'Could not save export settings.',
      session: { errorMessage: 'Failed to export PDF: /tmp/a.pdf' },
    })

    const alerts = wrapper.findAll('[role="alert"]').map((alert) => alert.text())
    expect(alerts).toEqual([
      'Failed to export PDF: /tmp/a.pdf',
      'Could not save export settings. Changes apply to this session only.',
    ])
  })

  it.each(['preparing', 'exporting', 'failed'] as const)(
    'does not export while the session is %s',
    async (status) => {
      const wrapper = mountDialog({ session: { status } })

      expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
      await wrapper.get('form').trigger('submit')
      expect(wrapper.emitted('confirm')).toBeUndefined()
    },
  )

  it('cancels from the Cancel button and Escape', async () => {
    const wrapper = mountDialog()

    await wrapper.get('button[aria-label="Cancel export"]').trigger('click')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

    expect(wrapper.emitted('cancel')).toHaveLength(2)
  })
})
