import type {
  DesktopExportInput,
  DesktopPdfExportInput,
} from '@markdown-studio/desktop-contract/types'

import { mount } from '@vue/test-utils'
import mermaid from 'mermaid'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { defineComponent, h, shallowRef } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import {
  createDiagramResult,
  trackMountedWrapper,
  unmountTrackedWrappers,
} from '@/__tests__/testEnvironment'

import type { AppWindow } from '../../../../browser-window'

import { resetDiagramCacheForTests } from '../../rendered-document'
import { useDocumentExport } from '../useDocumentExport'

const content = shallowRef('# Export\n\nBody copy')
const currentPath = shallowRef<null | string>('/tmp/export-notes.md')
const displayName = shallowRef('export-notes.md')
const isMobile = shallowRef(false)

async function mountExport() {
  let documentExport: ReturnType<typeof useDocumentExport> | undefined
  const Harness = defineComponent({
    render: () => h('div'),
    setup() {
      documentExport = useDocumentExport({ content, currentPath, displayName, isMobile })
    },
  })
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { component: Harness, path: '/' },
      { component: { render: () => h('div') }, name: 'print-export', path: '/export/print' },
    ],
  })
  await router.push('/')
  await router.isReady()
  trackMountedWrapper(mount(Harness, { global: { plugins: [router] } }))

  if (!documentExport) throw new Error('Document export did not mount')
  return documentExport
}

function stubDesktop() {
  const exportHtml = vi.fn(async (_input: DesktopExportInput) => ({ path: '/tmp/export.html' }))
  const exportPdf = vi.fn(
    async (_input: DesktopPdfExportInput): Promise<{ path: string } | null> => ({
      path: '/tmp/export.pdf',
    }),
  )
  ;(window as AppWindow).desktop = {
    commands: { onAppCommand: () => () => undefined },
    documents: {
      clearLastOpened: vi.fn(async () => undefined),
      clearWorkspaceDraft: vi.fn(async () => undefined),
      open: async () => null,
      restoreLastOpened: async () => null,
      restoreWorkspaceDraft: async () => null,
      save: async () => null,
      saveAs: async () => null,
      saveWorkspaceDraft: async () => undefined,
    },
    editing: { insertText: async () => undefined },
    exports: { exportHtml, exportPdf },
    install: { isHomebrew: async () => false },
    isDesktop: true,
    shell: { openExternal: async () => undefined },
  }
  return { exportHtml, exportPdf }
}

function stubDownload() {
  const createObjectURL = vi.fn((_blob: Blob) => 'blob:export-html')
  URL.createObjectURL = createObjectURL as typeof URL.createObjectURL
  URL.revokeObjectURL = vi.fn()
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
  return { click, createObjectURL }
}

function stubPrintWindow() {
  const popup = { location: { href: '' }, name: '' }
  const open = vi.fn((): null | Window => popup as unknown as Window)
  window.open = open as typeof window.open
  return { open, popup }
}

describe('useDocumentExport', () => {
  const appWindow = window as AppWindow
  const originalDesktop = appWindow.desktop
  const originalCreateObjectURL = URL.createObjectURL
  const originalRevokeObjectURL = URL.revokeObjectURL
  const originalOpen = window.open

  beforeEach(() => {
    content.value = '# Export\n\nBody copy'
    currentPath.value = '/tmp/export-notes.md'
    displayName.value = 'export-notes.md'
    isMobile.value = false
    appWindow.desktop = undefined
    window.localStorage.clear()
  })

  afterEach(() => {
    unmountTrackedWrappers()
    resetDiagramCacheForTests()
    vi.useRealTimers()
    vi.restoreAllMocks()
    appWindow.desktop = originalDesktop
    URL.createObjectURL = originalCreateObjectURL
    URL.revokeObjectURL = originalRevokeObjectURL
    window.open = originalOpen
    window.localStorage.clear()
  })

  it('writes no output until the user confirms, and none after Cancel', async () => {
    const { click } = stubDownload()
    const documentExport = await mountExport()

    await documentExport.open('html')
    expect(documentExport.session.value).toMatchObject({ status: 'ready', title: 'export-notes' })
    documentExport.cancel()
    await documentExport.confirm()

    expect(documentExport.session.value).toBeNull()
    expect(click).not.toHaveBeenCalled()
  })

  it('downloads standalone html in the browser and closes the dialog', async () => {
    const { click, createObjectURL } = stubDownload()
    const documentExport = await mountExport()
    await documentExport.open('html')

    vi.useFakeTimers()
    await documentExport.confirm()

    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(click).toHaveBeenCalledTimes(1)
    expect(documentExport.session.value).toBeNull()
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1000)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:export-html')
  })

  it('uses the entered title in the document but keeps the file name', async () => {
    const { exportHtml } = stubDesktop()
    const documentExport = await mountExport()

    await documentExport.open('html')
    documentExport.setTitle('Q3 <Report>')
    await documentExport.confirm()

    expect(exportHtml.mock.calls[0]?.[0]).toMatchObject({
      documentHtml: expect.stringContaining('<title>Q3 &lt;Report&gt;</title>'),
      documentTitle: 'Q3 <Report>',
      suggestedPath: 'export-notes.html',
    })
    await documentExport.open('html')
    expect(documentExport.session.value?.title).toBe('export-notes')
  })

  it('uses the file name when the title is blank', async () => {
    const { exportHtml } = stubDesktop()
    const documentExport = await mountExport()

    await documentExport.open('html')
    documentExport.setTitle('   ')
    await documentExport.confirm()

    expect(exportHtml.mock.calls[0]?.[0].documentHtml).toContain('<title>export-notes</title>')
  })

  it('applies the page setup to desktop PDF Export only', async () => {
    const { exportHtml, exportPdf } = stubDesktop()
    const documentExport = await mountExport()

    await documentExport.open('pdf')
    await documentExport.confirm()
    documentExport.preferences.updatePageSetup({
      marginHorizontalMm: 25,
      marginVerticalMm: 5,
      orientation: 'landscape',
      paperSize: 'a4',
    })
    await documentExport.open('pdf')
    await documentExport.confirm()
    await documentExport.open('html')
    await documentExport.confirm()

    expect(exportPdf.mock.calls[0]?.[0].documentHtml).toContain(
      '@page { size: Letter portrait; margin: 14mm 12mm; }',
    )
    expect(exportPdf.mock.calls[1]?.[0].documentHtml).toContain(
      '@page { size: A4 landscape; margin: 5mm 25mm; }',
    )
    expect(exportHtml.mock.calls[0]?.[0].documentHtml).toContain('@page { margin: 14mm 12mm; }')
  })

  it('sends the page of a desktop PDF Export as data', async () => {
    const { exportPdf } = stubDesktop()
    const documentExport = await mountExport()
    documentExport.preferences.updatePageSetup({
      marginHorizontalMm: 25,
      marginVerticalMm: 20,
      orientation: 'landscape',
      paperSize: 'a4',
    })
    documentExport.preferences.updatePresentation({
      hasPageNumbers: true,
      hasTitleHeader: true,
      theme: 'dark',
    })

    await documentExport.open('pdf')
    documentExport.setTitle('x'.repeat(101))
    await documentExport.confirm()

    expect(exportPdf.mock.calls[0]?.[0].page).toEqual({
      backgroundColor: '#18221c',
      hasPageNumbers: true,
      headerFooterColor: '#a0afa3',
      headerTitle: `${'x'.repeat(99)}…`,
      heightMm: 210,
      marginHorizontalMm: 25,
      marginVerticalMm: 20,
      widthMm: 297,
    })
  })

  it('leaves out the PDF header and footer when the margin has no space for them', async () => {
    const { exportPdf } = stubDesktop()
    const documentExport = await mountExport()
    documentExport.preferences.updatePageSetup({ marginVerticalMm: 7 })
    documentExport.preferences.updatePresentation({ hasPageNumbers: true, hasTitleHeader: true })

    await documentExport.open('pdf')
    await documentExport.confirm()

    expect(exportPdf.mock.calls[0]?.[0].page).toMatchObject({
      hasPageNumbers: false,
      headerTitle: null,
      heightMm: 279.4,
      widthMm: 215.9,
    })
  })

  it('resolves local images for desktop PDF Export only', async () => {
    content.value = '![diagram](./.markdown-studio/assets/diagram.png)'
    const { exportHtml, exportPdf } = stubDesktop()
    const documentExport = await mountExport()

    await documentExport.open('html')
    await documentExport.confirm()
    await documentExport.open('pdf')
    await documentExport.confirm()

    expect(exportHtml.mock.calls[0]?.[0].documentHtml).toContain(
      'src="./.markdown-studio/assets/diagram.png"',
    )
    expect(exportPdf.mock.calls[0]?.[0]).toMatchObject({
      documentHtml: expect.stringContaining(
        'src="markdown-studio-asset://local/?documentPath=%2Ftmp%2Fexport-notes.md&amp;relativePath=.%2F.markdown-studio%2Fassets%2Fdiagram.png"',
      ),
      suggestedPath: 'export-notes.pdf',
    })
  })

  it('sends the title and page setup to the web print route', async () => {
    const { open, popup } = stubPrintWindow()
    const documentExport = await mountExport()
    documentExport.preferences.updatePageSetup({ orientation: 'landscape', paperSize: 'a4' })

    await documentExport.open('pdf')
    documentExport.setTitle('Printed title')
    await documentExport.confirm()

    expect(open).toHaveBeenCalledTimes(1)
    expect(popup.location.href).toMatch(/^\/export\/print\?job=/)
    expect(JSON.parse(popup.name)).toMatchObject({
      pageSetup: { orientation: 'landscape', paperSize: 'a4' },
      title: 'Printed title',
    })
  })

  it('keeps the dialog open with an error when the print window is blocked', async () => {
    const { open } = stubPrintWindow()
    open.mockReturnValueOnce(null)
    const documentExport = await mountExport()

    await documentExport.open('pdf')
    await documentExport.confirm()

    expect(documentExport.session.value).toMatchObject({
      errorMessage:
        'The print window could not be opened. Allow pop-ups for this site, then try again.',
      status: 'ready',
    })
    expect(Object.keys(window.localStorage).filter((key) => key.includes('print-export'))).toEqual(
      [],
    )

    await documentExport.confirm()
    expect(documentExport.session.value).toBeNull()
  })

  it('shows a desktop failure', async () => {
    const { exportPdf } = stubDesktop()
    exportPdf.mockRejectedValueOnce(new Error('Failed to export PDF: /tmp/export.pdf'))
    const documentExport = await mountExport()

    await documentExport.open('pdf')
    await documentExport.confirm()

    expect(documentExport.session.value).toMatchObject({
      errorMessage: 'Failed to export PDF: /tmp/export.pdf',
      status: 'ready',
    })
  })

  it('returns to the dialog when the user cancels the save dialog', async () => {
    const { exportPdf } = stubDesktop()
    exportPdf.mockResolvedValueOnce(null)
    const documentExport = await mountExport()

    await documentExport.open('pdf')
    documentExport.setTitle('Kept title')
    await documentExport.confirm()

    expect(documentExport.session.value).toMatchObject({
      errorMessage: null,
      status: 'ready',
      title: 'Kept title',
    })
  })

  it('ignores Cancel and a second export while an export runs', async () => {
    const { exportPdf } = stubDesktop()
    let finish: (value: null) => void = () => undefined
    exportPdf.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    const documentExport = await mountExport()
    await documentExport.open('pdf')

    const running = documentExport.confirm()
    documentExport.cancel()
    await documentExport.open('html')
    await documentExport.confirm()

    expect(documentExport.session.value).toMatchObject({ format: 'pdf', status: 'exporting' })
    expect(exportPdf).toHaveBeenCalledTimes(1)
    finish(null)
    await running
  })

  it('reports diagram diagnostics before export and still allows the export', async () => {
    content.value = '```mermaid\nbroken\n```'
    vi.spyOn(mermaid, 'render').mockRejectedValue(new Error('Parse error on line 1'))
    const { exportHtml } = stubDesktop()
    const documentExport = await mountExport()

    await documentExport.open('html')

    expect(documentExport.session.value?.diagnostics.map(({ message }) => message)).toEqual([
      'Parse error on line 1',
    ])
    expect(exportHtml).not.toHaveBeenCalled()
    await documentExport.confirm()
    expect(exportHtml).toHaveBeenCalledTimes(1)
  })

  it('ignores a render that finishes after its dialog was replaced', async () => {
    content.value = '```mermaid\nslow\n```'
    let failSlowRender: (error: Error) => void = () => undefined
    const render = vi
      .spyOn(mermaid, 'render')
      .mockReturnValueOnce(new Promise((_, reject) => (failSlowRender = reject)))
    const documentExport = await mountExport()

    const slowOpen = documentExport.open('html')
    await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(1))
    documentExport.cancel()
    content.value = 'No diagrams'
    await documentExport.open('pdf')
    failSlowRender(new Error('Late failure'))
    await slowOpen

    expect(documentExport.session.value).toMatchObject({
      diagnostics: [],
      format: 'pdf',
      status: 'ready',
    })
  })

  it('applies the presentation to desktop HTML and PDF Export', async () => {
    const { exportHtml, exportPdf } = stubDesktop()
    const documentExport = await mountExport()
    documentExport.preferences.updatePresentation({
      hasPageNumbers: true,
      hasTableOfContents: true,
      hasTitleHeader: true,
      theme: 'dark',
    })

    await documentExport.open('html')
    await documentExport.confirm()
    await documentExport.open('pdf')
    documentExport.setTitle('Report')
    await documentExport.confirm()

    const html = exportHtml.mock.calls[0]?.[0].documentHtml
    const pdf = exportPdf.mock.calls[0]?.[0].documentHtml
    for (const output of [html, pdf]) {
      expect(output).toContain('markdown-document markdown-document-theme--dark')
      expect(output).toContain('<nav')
    }
    expect(html).not.toContain('@top-center')
    expect(html).not.toContain('@bottom-center')
    expect(pdf).toContain('@top-center { content: "Report";')
    expect(pdf).toContain('@bottom-center')
  })

  it('prepares the opened document again when its theme or table of contents changes', async () => {
    const { exportHtml } = stubDesktop()
    const documentExport = await mountExport()
    await documentExport.open('html')
    content.value = '# Another document'

    documentExport.setTitle('Kept title')
    documentExport.preferences.updatePresentation({ hasTableOfContents: true, theme: 'dark' })
    expect(documentExport.session.value?.status).toBe('preparing')
    await documentExport.confirm()
    expect(exportHtml).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(documentExport.session.value?.status).toBe('ready'))
    await documentExport.confirm()

    const { documentHtml } = exportHtml.mock.calls[0]?.[0] ?? {}
    expect(documentHtml).toContain('<title>Kept title</title>')
    expect(documentHtml).toMatch(/<nav[^]*Body copy/)
    expect(documentHtml).not.toContain('Another document')
  })

  it('does not prepare the document again for a header or footer change', async () => {
    const documentExport = await mountExport()
    await documentExport.open('pdf')

    documentExport.preferences.updatePresentation({ hasPageNumbers: true, hasTitleHeader: true })

    expect(documentExport.session.value?.status).toBe('ready')
  })

  it('keeps the newest theme when an earlier render finishes last', async () => {
    content.value = '```mermaid\nslow\n```'
    let failSlowRender: (error: Error) => void = () => undefined
    const render = vi
      .spyOn(mermaid, 'render')
      .mockReturnValueOnce(new Promise((_, reject) => (failSlowRender = reject)))
      .mockResolvedValue(createDiagramResult('<svg><text>Dark</text></svg>'))
    const { exportHtml } = stubDesktop()
    const documentExport = await mountExport()

    const slowOpen = documentExport.open('html')
    await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(1))
    documentExport.preferences.updatePresentation({ theme: 'dark' })
    failSlowRender(new Error('Late failure'))
    await slowOpen
    await vi.waitFor(() => expect(documentExport.session.value?.status).toBe('ready'))
    await documentExport.confirm()

    expect(exportHtml.mock.calls[0]?.[0].documentHtml).toContain('<text>Dark</text>')
    expect(exportHtml.mock.calls[0]?.[0].documentHtml).not.toContain('Late failure')
  })

  it('reports whether the document has headings for a table of contents', async () => {
    content.value = 'No headings'
    const documentExport = await mountExport()

    await documentExport.open('html')
    expect(documentExport.session.value?.hasContentsHeadings).toBe(false)
    documentExport.cancel()
    content.value = '# Heading'
    await documentExport.open('html')
    expect(documentExport.session.value?.hasContentsHeadings).toBe(true)
  })

  it('sends the presentation to the web print route', async () => {
    const { popup } = stubPrintWindow()
    const documentExport = await mountExport()
    documentExport.preferences.updatePresentation({ hasPageNumbers: true, theme: 'dark' })

    await documentExport.open('pdf')
    await documentExport.confirm()

    expect(JSON.parse(popup.name).presentation).toEqual({
      hasPageNumbers: true,
      hasTableOfContents: false,
      hasTitleHeader: false,
      theme: 'dark',
    })
  })

  it('explains when the browser cannot print the PDF header and footer', async () => {
    const webExport = await mountExport()
    expect(webExport.headerFooterUnavailableReason.value).toContain('This browser cannot print')

    vi.stubGlobal('CSSMarginRule', class {})
    try {
      const chromiumExport = await mountExport()
      expect(chromiumExport.headerFooterUnavailableReason.value).toBe('')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('resets the title and the page setup together', async () => {
    const documentExport = await mountExport()
    documentExport.preferences.updatePageSetup({ paperSize: 'a4' })
    await documentExport.open('pdf')
    documentExport.setTitle('Changed')

    documentExport.reset()

    expect(documentExport.session.value?.title).toBe('export-notes')
    expect(documentExport.preferences.pageSetup.value.paperSize).toBe('browser-default')
  })

  it('blocks pdf export on mobile web with a stable reason', async () => {
    isMobile.value = true
    const documentExport = await mountExport()

    expect(documentExport.canExportPdf.value).toBe(false)
    expect(documentExport.pdfExportUnavailableReason.value).toContain('Export as HTML instead')
    await expect(documentExport.open('pdf')).rejects.toThrow(
      "PDF export isn't available on mobile or installed PWAs yet. Use Export as HTML instead.",
    )
    expect(documentExport.session.value).toBeNull()
  })

  it('allows pdf export on desktop browsers even when PWA is installed', async () => {
    const documentExport = await mountExport()

    expect(documentExport.canExportPdf.value).toBe(true)
    expect(documentExport.pdfExportUnavailableReason.value).toBe('')
  })
})
