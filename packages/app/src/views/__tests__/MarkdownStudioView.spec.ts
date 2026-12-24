import { flushPromises, mount } from '@vue/test-utils'
import mermaid from 'mermaid'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { createMemoryHistory, createRouter } from 'vue-router'

import type { AppWindow } from '@/browser-window'

import { resetPwaStateForTests } from '@/composables/usePwa'
import { resetBrowserDocumentSessionForTests } from '@/features/markdown/composables/useDocumentActions'
import { resetDiagramCacheForTests } from '@/features/markdown/rendered-document'
import { generateTableTemplate } from '@/features/markdown/utils/tableTemplate'
import {
  createDiagramResult,
  restoreProperty,
  stubShowModal,
  trackMountedWrapper,
  unmountTrackedWrappers,
} from '@/__tests__/testEnvironment'

import MarkdownStudioView from '../MarkdownStudioView.vue'

afterEach(resetDiagramCacheForTests)

function createDesktopApi(folderApi: Record<string, unknown>) {
  return {
    commands: { onAppCommand: () => () => undefined },
    documents: {
      clearLastOpened: async () => undefined,
      clearWorkspaceDraft: async () => undefined,
      open: async () => null,
      restoreLastOpened: async () => null,
      restoreWorkspaceDraft: async () => null,
      save: async () => null,
      saveAs: async () => null,
      saveWorkspaceDraft: async () => undefined,
    },
    editing: { insertText: async () => undefined },
    exports: { exportHtml: async () => null, exportPdf: async () => null },
    folders: {
      add: async () => ({ ok: false, reason: 'cancelled' }),
      list: async () => ({ entries: [], ok: true }),
      remove: async () => undefined,
      restore: async () => ({ folders: [], removedCount: 0 }),
      ...folderApi,
    },
    install: { isHomebrew: async () => false },
    isDesktop: true,
    shell: { openExternal: async () => undefined },
  }
}

function dispatchWindowKeydown(key: string, overrides: Partial<KeyboardEventInit> = {}): void {
  window.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, ...overrides }),
  )
}

function getButtonByText(text: string): HTMLButtonElement | undefined {
  return Array.from(document.body.querySelectorAll('button')).find(
    (button): button is HTMLButtonElement => button.textContent?.trim() === text,
  )
}

async function mountMarkdownStudioView() {
  const createRange = document.createRange.bind(document)
  vi.spyOn(document, 'createRange').mockImplementation(() => {
    const range = createRange()
    range.getBoundingClientRect = () => new DOMRect()
    return range
  })
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        component: MarkdownStudioView,
        path: '/',
      },
    ],
  })

  await router.push('/')
  await router.isReady()

  const wrapper = trackMountedWrapper(
    mount(MarkdownStudioView, {
      attachTo: document.body,
      global: {
        plugins: [router],
      },
    }),
  )

  await flushPromises()

  return { router, wrapper }
}

describe('MarkdownStudioView Document Folders', () => {
  const appWindow = window as AppWindow
  const originalDesktop = appWindow.desktop
  const originalCss = window.CSS

  beforeEach(() => {
    resetBrowserDocumentSessionForTests()
    resetPwaStateForTests()
    appWindow.desktop = undefined
    window.CSS = { ...originalCss, escape: originalCss?.escape ?? ((value: string) => value) }
    window.localStorage.clear()
    HTMLElement.prototype.scrollIntoView ??= vi.fn()
  })

  afterEach(() => {
    unmountTrackedWrappers()
    document.body.innerHTML = ''
    resetBrowserDocumentSessionForTests()
    resetPwaStateForTests()
    appWindow.desktop = originalDesktop
    window.CSS = originalCss
    window.localStorage.clear()
    window.sessionStorage.clear()
    vi.restoreAllMocks()
  })

  it('shows the Folders tab first when a Document Folder is restored', async () => {
    appWindow.desktop = createDesktopApi({
      restore: async () => ({
        folders: [{ id: 'folder-1', name: 'notes', path: '/tmp/notes' }],
        removedCount: 0,
      }),
    }) as unknown as AppWindow['desktop']

    const { wrapper } = await mountMarkdownStudioView()

    expect(wrapper.find('.folder-sidebar').exists()).toBe(true)
    expect(wrapper.find('.sidebar-tabs__tab--active').text()).toBe('Folders')

    wrapper.unmount()
  })

  it('does not open the Document Folder panel when no folder is open', async () => {
    appWindow.desktop = createDesktopApi({}) as unknown as AppWindow['desktop']

    const { wrapper } = await mountMarkdownStudioView()

    expect(wrapper.find('.folder-sidebar').exists()).toBe(false)

    wrapper.unmount()
  })
})

describe('MarkdownStudioView', () => {
  const appWindow = window as AppWindow
  const originalCss = window.CSS
  const originalDesktop = appWindow.desktop
  const originalConfirm = window.confirm

  beforeEach(() => {
    resetBrowserDocumentSessionForTests()
    resetPwaStateForTests()
    appWindow.desktop = undefined
    window.CSS = {
      ...originalCss,
      escape: originalCss?.escape ?? ((value: string) => value),
    }
    window.confirm = vi.fn(() => true)
    window.localStorage.clear()
    window.sessionStorage.clear()
    HTMLElement.prototype.scrollIntoView ??= vi.fn()
    vi.clearAllMocks()
  })

  afterEach(() => {
    unmountTrackedWrappers()
    document.body.innerHTML = ''
    resetBrowserDocumentSessionForTests()
    resetPwaStateForTests()
    window.CSS = originalCss
    appWindow.desktop = originalDesktop
    window.confirm = originalConfirm
    window.localStorage.clear()
    window.sessionStorage.clear()
    vi.restoreAllMocks()
  })

  it.each(['web', 'desktop'])(
    'inspects the second diagram and selects its source on %s',
    async (runtime) => {
      if (runtime === 'desktop')
        appWindow.desktop = createDesktopApi({}) as unknown as AppWindow['desktop']
      const restoreShowModal = stubShowModal()
      const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
      const writeText = vi.fn().mockResolvedValue(undefined)
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
      vi.spyOn(mermaid, 'render').mockImplementation(async (_, source) =>
        createDiagramResult(
          `<svg viewBox="0 0 120 60"><text>${source.includes('Second') ? 'Second' : 'First'}</text></svg>`,
        ),
      )
      try {
        const { wrapper } = await mountMarkdownStudioView()
        const textarea = wrapper.get<HTMLTextAreaElement>('textarea')
        const second = '```mermaid\ngraph LR; Second-->B\n```'
        const content = `\`\`\`mermaid\ngraph TD; First-->A\n\`\`\`\n\n${second}`
        await textarea.setValue(content)
        await flushPromises()
        const trigger = wrapper.findAll('[aria-label="Expand diagram"]')[1]!
        await trigger.trigger('click')
        const viewer = wrapper.get('dialog[open]')
        await viewer.trigger('keydown', { key: 'Escape' })
        expect(document.activeElement).toBe(trigger.element)
        await trigger.trigger('click')
        const dialog = wrapper.get('dialog[open]')
        await dialog.get('[aria-label="Zoom in"]').trigger('click')
        expect(dialog.text()).toContain('125%')
        await dialog.trigger('keydown', { key: 'ArrowRight' })
        expect(dialog.get('img').attributes('style')).toContain('translate(40px, 0px)')
        await dialog.get('[aria-label="Fit to viewport"]').trigger('click')
        expect(dialog.get('img').attributes('style')).toContain('translate(0px, 0px)')
        expect(dialog.text()).toContain('100%')
        await dialog.get('[aria-label="Copy source"]').trigger('click')
        expect(writeText).toHaveBeenCalledWith('graph LR; Second-->B')
        const link = dialog.get<HTMLAnchorElement>('a[download="diagram.svg"]')
        expect(decodeURIComponent(link.element.href)).toContain('<text>Second</text>')
        await dialog.get('[aria-label="Jump to source"]').trigger('click')
        await flushPromises()
        expect(document.activeElement).toBe(textarea.element)
        expect(textarea.element.value).toBe(content)
        expect(content.slice(textarea.element.selectionStart, textarea.element.selectionEnd)).toBe(
          second,
        )
      } finally {
        restoreShowModal()
        restoreProperty(navigator, 'clipboard', clipboard)
      }
    },
  )

  it('updates the matching Markdown task when its Live Preview checkbox is clicked', async () => {
    const { wrapper } = await mountMarkdownStudioView()
    const textarea = wrapper.get('textarea')
    await textarea.setValue('- [ ] First task\n- [ ] Second task')
    await flushPromises()

    const checkboxes = wrapper.findAll<HTMLInputElement>('.rendered-md input[type="checkbox"]')
    expect(checkboxes).toHaveLength(2)

    await checkboxes[1]!.trigger('click')
    await flushPromises()

    expect((textarea.element as HTMLTextAreaElement).value).toBe(
      '- [ ] First task\n- [x] Second task',
    )

    wrapper.unmount()
  })

  it('opens the document outline and navigates the editor to a selected heading', async () => {
    const { wrapper } = await mountMarkdownStudioView()
    const textarea = wrapper.get('textarea')
    const content = '# Introduction\nBody\n## Details\nMore'
    await textarea.setValue(content)
    await flushPromises()

    await wrapper.get('button[aria-label="Show document outline"]').trigger('click')
    await flushPromises()

    const outline = wrapper.get('nav[aria-label="Document outline"]')
    expect(outline.findAll('button').map((button) => button.text())).toEqual([
      'Introduction',
      'Details',
    ])

    await outline.findAll('button')[1]?.trigger('click')
    await flushPromises()

    expect((textarea.element as HTMLTextAreaElement).selectionStart).toBe(
      content.indexOf('## Details'),
    )

    wrapper.unmount()
  })

  it('composes independently controlled split and sidebar regions without replacing the editor', async () => {
    const { wrapper } = await mountMarkdownStudioView()
    const textarea = wrapper.get('textarea').element
    expect(wrapper.find('.workspace-split').exists()).toBe(true)
    expect(wrapper.findAll('[role="separator"]')).toHaveLength(1)

    await wrapper.get('button[aria-label="Show document outline"]').trigger('click')
    await flushPromises()

    const separators = wrapper.findAll('[role="separator"]')
    expect(separators.map((separator) => separator.attributes('aria-label'))).toEqual([
      'Outline width',
      'Markdown editor width',
    ])
    const controlledIds = separators.map((separator) => separator.attributes('aria-controls'))
    expect(new Set(controlledIds).size).toBe(2)
    expect(wrapper.get(`#${controlledIds[0]}`).find('.outline-sidebar').exists()).toBe(true)
    expect(wrapper.get(`#${controlledIds[1]}`).find('textarea').element).toBe(textarea)

    await wrapper.get('button[aria-label="Hide document outline"]').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('[role="separator"]')).toHaveLength(1)
    expect(wrapper.get('textarea').element).toBe(textarea)
    wrapper.unmount()
  })

  it('opens Find from the workspace rail', async () => {
    const { wrapper } = await mountMarkdownStudioView()

    await wrapper.get('button[aria-label="Find in document"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('.find-replace-bar__input').exists()).toBe(true)

    wrapper.unmount()
  })

  it('formats selected source text and updates the Live Preview', async () => {
    const { wrapper } = await mountMarkdownStudioView()
    const textarea = wrapper.get('textarea').element as HTMLTextAreaElement
    await wrapper.get('textarea').setValue('make strong')
    textarea.setSelectionRange(5, 11)

    await wrapper.get('button[aria-label="Bold"]').trigger('click')
    await flushPromises()

    expect(textarea.value).toBe('make **strong**')
    expect(wrapper.get('.rendered-md strong').text()).toBe('strong')
    await vi.waitFor(() => expect(wrapper.get('.editor-line-numbers').text()).toBe('1'))

    wrapper.unmount()
  })

  it('passes consolidated document statistics to the status bar', async () => {
    const { wrapper } = await mountMarkdownStudioView()
    await wrapper.get('textarea').setValue('# Title\n\nTwo words here')
    await flushPromises()

    expect(wrapper.findAll('.pane-header')).toHaveLength(0)
    const statusText = wrapper.get('.status-bar').text()
    expect(statusText).toContain('5 words')
    expect(statusText).toContain('23 chars')
    expect(statusText).toContain('3 lines')
    expect(statusText).toContain('0 diagrams')
    expect(statusText).not.toContain('Unsaved')

    wrapper.unmount()
  })

  it('asks for confirmation before clearing from the rail and keeps the document on cancel', async () => {
    const { wrapper } = await mountMarkdownStudioView()
    await wrapper.get('textarea').setValue('# keep me')

    await wrapper.get('button[aria-label="Document actions"]').trigger('click')
    await wrapper.get('button[aria-label="Clear document"]').trigger('click')

    expect(wrapper.find('.modal-overlay.open').exists()).toBe(true)
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('# keep me')

    await wrapper.get('button[aria-label="Cancel clear"]').trigger('click')

    expect(wrapper.find('.modal-overlay.open').exists()).toBe(false)
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('# keep me')
    wrapper.unmount()
  })

  it('expands and collapses Replace from Find', async () => {
    const { wrapper } = await mountMarkdownStudioView()
    await wrapper.get('button[aria-label="Find in document"]').trigger('click')
    const toggle = wrapper.get('button[aria-label="Toggle Replace"]')

    await toggle.trigger('click')
    expect(wrapper.find('button[aria-label="Replace current"]').exists()).toBe(true)
    await toggle.trigger('click')
    expect(wrapper.find('button[aria-label="Replace current"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('clears the document only after confirmation', async () => {
    const { wrapper } = await mountMarkdownStudioView()
    await wrapper.get('textarea').setValue('# discard me')

    await wrapper.get('button[aria-label="Document actions"]').trigger('click')
    await wrapper.get('button[aria-label="Clear document"]').trigger('click')
    await wrapper.get('button[aria-label="Confirm clear"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('.modal-overlay.open').exists()).toBe(false)
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('')
    expect(window.confirm).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('asks for confirmation when the toolbar requests a clear', async () => {
    const { wrapper } = await mountMarkdownStudioView()

    wrapper.findComponent({ name: 'Toolbar' }).vm.$emit('clear')
    await flushPromises()

    expect(wrapper.find('.modal-overlay.open').exists()).toBe(true)
    wrapper.unmount()
  })

  it('provides a skip link to the Editor Workspace', async () => {
    const { wrapper } = await mountMarkdownStudioView()

    expect(wrapper.get('a.skip-link').attributes('href')).toBe('#workspace-main')
    expect(wrapper.get('#workspace-main').element.tagName).toBe('MAIN')

    wrapper.unmount()
  })

  it('returns to the unchanged editor selection when diagram insertion is cancelled', async () => {
    const restoreShowModal = stubShowModal()
    try {
      const { wrapper } = await mountMarkdownStudioView()
      const editor = wrapper.get('textarea').element
      const original = editor.value
      editor.setSelectionRange(3, 10)
      await wrapper.get('button[aria-label="Insert Diagram"]').trigger('click')
      await wrapper.get('dialog[open]').trigger('cancel')
      await flushPromises()

      expect(wrapper.find('dialog[open]').exists()).toBe(false)
      expect(document.activeElement).toBe(editor)
      expect(editor.value).toBe(original)
      expect([editor.selectionStart, editor.selectionEnd]).toEqual([3, 10])
    } finally {
      restoreShowModal()
    }
  })

  it('inserts a default table from the workspace rail actions', async () => {
    const { wrapper } = await mountMarkdownStudioView()
    const textarea = wrapper.get('textarea').element as HTMLTextAreaElement
    const contentBeforeInsert = textarea.value
    const cursorOffset = 12
    textarea.setSelectionRange(cursorOffset, cursorOffset)

    await wrapper.get('button[aria-label="Document actions"]').trigger('click')
    await wrapper.get('button[aria-label="Insert table"]').trigger('click')
    await flushPromises()

    const confirmButton = wrapper.find('button[type="submit"]')
    expect(confirmButton.exists()).toBe(true)
    await confirmButton.trigger('click')
    await flushPromises()

    const expectedTable = generateTableTemplate({ columns: 3, rows: 3 })
    const expectedContent =
      contentBeforeInsert.slice(0, cursorOffset) +
      expectedTable +
      contentBeforeInsert.slice(cursorOffset)

    expect(textarea.value).toBe(expectedContent)

    wrapper.unmount()
  })

  it('opens the table dimension picker from the Command Palette before inserting', async () => {
    const { wrapper } = await mountMarkdownStudioView()
    const textarea = wrapper.get('textarea').element as HTMLTextAreaElement
    const contentBeforeInsert = textarea.value
    const cursorOffset = 12
    textarea.setSelectionRange(cursorOffset, cursorOffset)

    dispatchWindowKeydown('k', { metaKey: true })
    await flushPromises()

    const commandPaletteInput = document.body.querySelector(
      'input[placeholder="Search commands"]',
    ) as HTMLInputElement | null
    expect(commandPaletteInput).not.toBeNull()

    const insertTableCommand = getButtonByText('Insert Table')
    expect(insertTableCommand).toBeDefined()
    insertTableCommand?.click()
    await flushPromises()

    expect(textarea.value).toBe(contentBeforeInsert)

    const columnInput = wrapper.get('input[aria-label="Columns"]').element as HTMLInputElement
    const rowInput = wrapper.get('input[aria-label="Rows"]').element as HTMLInputElement
    expect(columnInput.value).toBe('3')
    expect(rowInput.value).toBe('3')

    await wrapper.get('button[type="submit"]').trigger('click')
    await flushPromises()

    const expectedTable = generateTableTemplate({ columns: 3, rows: 3 })
    const expectedContent =
      contentBeforeInsert.slice(0, cursorOffset) +
      expectedTable +
      contentBeforeInsert.slice(cursorOffset)

    expect(textarea.value).toBe(expectedContent)

    wrapper.unmount()
  })

  it('suppresses global shortcuts while the table dimension picker is open', async () => {
    const { wrapper } = await mountMarkdownStudioView()

    await wrapper.get('button[aria-label="Document actions"]').trigger('click')
    await wrapper.get('button[aria-label="Insert table"]').trigger('click')
    await flushPromises()

    dispatchWindowKeydown('k', { metaKey: true })
    await flushPromises()

    expect(document.body.querySelector('input[placeholder="Search commands"]')).toBeNull()
    expect(wrapper.find('input[aria-label="Columns"]').exists()).toBe(true)

    wrapper.unmount()
  })

  it('inserts a non-default table when custom dimensions are confirmed', async () => {
    const { wrapper } = await mountMarkdownStudioView()
    const textarea = wrapper.get('textarea').element as HTMLTextAreaElement
    const contentBeforeInsert = textarea.value
    const cursorOffset = 12
    textarea.setSelectionRange(cursorOffset, cursorOffset)

    await wrapper.get('button[aria-label="Document actions"]').trigger('click')
    await wrapper.get('button[aria-label="Insert table"]').trigger('click')
    await flushPromises()

    await wrapper.get('input[aria-label="Columns"]').setValue('4')
    await wrapper.get('input[aria-label="Rows"]').setValue('2')
    await wrapper.get('button[type="submit"]').trigger('click')
    await flushPromises()

    const expectedTable = generateTableTemplate({ columns: 4, rows: 2 })
    const expectedContent =
      contentBeforeInsert.slice(0, cursorOffset) +
      expectedTable +
      contentBeforeInsert.slice(cursorOffset)

    expect(textarea.value).toBe(expectedContent)

    wrapper.unmount()
  })

  it('shows an HTML file in a read-only preview instead of the Markdown editor', async () => {
    const desktop = createDesktopApi({})
    desktop.documents.open = (async () => ({
      content: '<p>Page</p>',
      modifiedAt: 1,
      path: '/tmp/page.html',
    })) as unknown as typeof desktop.documents.open
    appWindow.desktop = desktop as unknown as AppWindow['desktop']

    const { wrapper } = await mountMarkdownStudioView()

    await wrapper.get('button[aria-label="Open document"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('.html-preview').exists()).toBe(true)
    expect(wrapper.get('iframe').attributes('sandbox')).toBe('')
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(wrapper.find('.preview-pane').exists()).toBe(false)
    expect(wrapper.find('button[aria-label="Save document"]').exists()).toBe(false)
    expect(wrapper.get('.toolbar__document strong').text()).toBe('page.html')
    expect(wrapper.get('.status-bar').text()).toContain('read-only')

    wrapper.unmount()
  })
})
