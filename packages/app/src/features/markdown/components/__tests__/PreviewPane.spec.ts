import { flushPromises, mount } from '@vue/test-utils'
import mermaid from 'mermaid'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { nextTick } from 'vue'

import type { AppWindow } from '../../../../browser-window'

import {
  dispatchPointer,
  restoreProperty,
  stubShowModal,
  trackMountedWrapper,
  unmountTrackedWrappers,
} from '@/__tests__/testEnvironment'

import { renderPreview, resetDiagramCacheForTests } from '../../rendered-document'
import PreviewPane from '../PreviewPane.vue'

afterEach(resetDiagramCacheForTests)

describe('PreviewPane', () => {
  const appWindow = window as AppWindow
  const originalDesktop = appWindow.desktop
  let restoreShowModal: () => void

  beforeEach(() => {
    restoreShowModal = stubShowModal()
    appWindow.desktop = undefined
  })

  afterEach(() => {
    unmountTrackedWrappers()
    restoreShowModal()
    vi.restoreAllMocks()
    appWindow.desktop = originalDesktop
  })

  it('opens only rendered diagrams, returns focus on Escape and refreshes on theme change', async () => {
    const render = vi
      .spyOn(mermaid, 'render')
      .mockResolvedValueOnce({
        diagramType: 'flowchart',
        svg: '<svg viewBox="0 0 120 60"><text>First</text></svg>',
      })
      .mockRejectedValue(new Error('Broken diagram'))
    const wrapper = trackMountedWrapper(
      mount(PreviewPane, {
        attachTo: document.body,
        props: {
          html: '<div class="mermaid-wrap"><div class="mermaid">graph TD; Viewer-->Cache;</div></div>',
          sourceMap: [],
          theme: 'light',
        },
      }),
    )
    await flushPromises()
    await wrapper.setProps({ html: `<p>New prose</p>${wrapper.props('html')}` })
    await flushPromises()
    expect(render).toHaveBeenCalledOnce()
    const trigger = wrapper.get('button[aria-label="Expand diagram"]')
    await trigger.trigger('click')
    await wrapper.get('dialog[open]').trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(document.activeElement).toBe(trigger.element)

    await wrapper.setProps({ theme: 'dark' })
    await flushPromises()
    expect(wrapper.get('.mermaid-error').text()).toContain('Broken diagram')
    expect(wrapper.find('[aria-label="Expand diagram"]').exists()).toBe(false)
  })

  it('pans the diagram with the pointer until capture is lost', async () => {
    vi.spyOn(mermaid, 'render').mockResolvedValue({
      diagramType: 'flowchart',
      svg: '<svg viewBox="0 0 120 60"><text>Pan</text></svg>',
    })
    const setPointerCapture = Object.getOwnPropertyDescriptor(
      Element.prototype,
      'setPointerCapture',
    )
    Element.prototype.setPointerCapture = vi.fn()
    try {
      const wrapper = trackMountedWrapper(
        mount(PreviewPane, {
          attachTo: document.body,
          props: {
            html: '<div class="mermaid-wrap"><div class="mermaid">graph TD; A-->B;</div></div>',
            sourceMap: [],
            theme: 'light',
          },
        }),
      )
      await flushPromises()
      await wrapper.get('button[aria-label="Expand diagram"]').trigger('click')
      const viewport = wrapper.get('dialog[open] .viewport').element
      const imageStyle = (): string | undefined =>
        wrapper.get('dialog[open] img').attributes('style')

      dispatchPointer(viewport, 'pointerdown', { clientX: 100, clientY: 100, pointerId: 3 })
      dispatchPointer(viewport, 'pointermove', { clientX: 140, clientY: 130, pointerId: 3 })
      await nextTick()
      expect(imageStyle()).toContain('translate(40px, 30px)')

      dispatchPointer(viewport, 'lostpointercapture', { clientX: 140, clientY: 130, pointerId: 3 })
      dispatchPointer(viewport, 'pointermove', { clientX: 220, clientY: 220, pointerId: 3 })
      await nextTick()
      expect(imageStyle()).toContain('translate(40px, 30px)')
    } finally {
      restoreProperty(Element.prototype, 'setPointerCapture', setPointerCapture)
    }
  })

  it('reflects the fullscreen state the browser reports', async () => {
    vi.spyOn(mermaid, 'render').mockResolvedValue({
      diagramType: 'flowchart',
      svg: '<svg viewBox="0 0 120 60"><text>Full</text></svg>',
    })
    const originals = {
      exitFullscreen: Object.getOwnPropertyDescriptor(document, 'exitFullscreen'),
      fullscreenElement: Object.getOwnPropertyDescriptor(document, 'fullscreenElement'),
      fullscreenEnabled: Object.getOwnPropertyDescriptor(document, 'fullscreenEnabled'),
    }
    let fullscreenElement: Element | null = null
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true })
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => fullscreenElement,
    })
    Object.defineProperty(document, 'exitFullscreen', {
      configurable: true,
      value: () => {
        const element = fullscreenElement
        fullscreenElement = null
        element?.dispatchEvent(new Event('fullscreenchange', { bubbles: true }))
        return Promise.resolve()
      },
    })
    try {
      const wrapper = trackMountedWrapper(
        mount(PreviewPane, {
          attachTo: document.body,
          props: {
            html: '<div class="mermaid-wrap"><div class="mermaid">graph TD; A-->B;</div></div>',
            sourceMap: [],
            theme: 'light',
          },
        }),
      )
      await flushPromises()
      await wrapper.get('button[aria-label="Expand diagram"]').trigger('click')

      // jsdom has no Fullscreen API, so the panel reports its own fullscreen change.
      const panel = wrapper.get('dialog[open] .panel').element
      Object.defineProperty(panel, 'requestFullscreen', {
        configurable: true,
        value: () => {
          fullscreenElement = panel
          panel.dispatchEvent(new Event('fullscreenchange', { bubbles: true }))
          return Promise.resolve()
        },
      })

      await wrapper.get('dialog[open] button[aria-label="Enter fullscreen"]').trigger('click')
      await flushPromises()
      expect(wrapper.find('dialog[open] button[aria-label="Exit fullscreen"]').exists()).toBe(true)

      await wrapper.get('dialog[open] button[aria-label="Exit fullscreen"]').trigger('click')
      await flushPromises()
      expect(wrapper.find('dialog[open] button[aria-label="Enter fullscreen"]').exists()).toBe(true)
    } finally {
      restoreProperty(document, 'exitFullscreen', originals.exitFullscreen)
      restoreProperty(document, 'fullscreenElement', originals.fullscreenElement)
      restoreProperty(document, 'fullscreenEnabled', originals.fullscreenEnabled)
    }
  })

  it('copies the exact code of a fenced block and announces the result', async () => {
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    const writeText = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('Denied'))
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const code = 'if (a < b) {\n\treturn "x"\n}\n'
    const rendered = renderPreview({ content: `\`\`\`ts\n${code}\`\`\`\n\n\`\`\`\nplain\n\`\`\`` })
    try {
      const wrapper = trackMountedWrapper(
        mount(PreviewPane, {
          props: {
            codeLineNumbers: true,
            html: rendered.bodyHtml,
            sourceMap: rendered.sourceMap,
            theme: 'light',
          },
        }),
      )
      await flushPromises()

      const buttons = wrapper.findAll('button[aria-label="Copy code"]')
      expect(buttons).toHaveLength(2)
      expect(wrapper.get('.code-line-numbers').text()).toBe('1\n2\n3')
      expect(wrapper.get('.code-line-numbers').attributes('aria-hidden')).toBe('true')

      await buttons[0]!.trigger('click')
      await flushPromises()
      expect(writeText).toHaveBeenLastCalledWith(code.slice(0, -1))
      expect(wrapper.get('[role="status"]').text()).toBe('Code copied')

      await buttons[1]!.trigger('click')
      await flushPromises()
      expect(writeText).toHaveBeenLastCalledWith('plain')
      expect(wrapper.get('[role="status"]').text()).toBe(
        'Cannot copy code. Check clipboard permissions.',
      )

      await wrapper.get('pre').trigger('dblclick')
      expect(wrapper.emitted('jumpToOffset')).toEqual([[0]])
    } finally {
      restoreProperty(navigator, 'clipboard', clipboard)
    }
  })

  it('announces every copy and clears the announcement when the preview changes', async () => {
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    let finishCopy = () => {}
    const writeText = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(() => new Promise<void>((resolve) => (finishCopy = resolve)))
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const rendered = renderPreview({ content: '```\nsame\n```' })
    try {
      const wrapper = trackMountedWrapper(
        mount(PreviewPane, {
          props: { html: rendered.bodyHtml, sourceMap: rendered.sourceMap, theme: 'light' },
        }),
      )
      await flushPromises()
      const status = () => wrapper.get('[role="status"]').text()

      await wrapper.get('button[aria-label="Copy code"]').trigger('click')
      await flushPromises()
      expect(status()).toBe('Code copied')

      await wrapper.get('button[aria-label="Copy code"]').trigger('click')
      await flushPromises()
      expect(status()).toBe('')
      finishCopy()
      await flushPromises()
      expect(status()).toBe('Code copied')

      await wrapper.setProps({ html: renderPreview({ content: 'Changed' }).bodyHtml })
      await flushPromises()
      expect(status()).toBe('')
    } finally {
      restoreProperty(navigator, 'clipboard', clipboard)
    }
  })

  it('shows code line numbers only when the preference is on', async () => {
    const rendered = renderPreview({ content: '```\none\ntwo\n```' })
    const wrapper = trackMountedWrapper(
      mount(PreviewPane, {
        props: { html: rendered.bodyHtml, sourceMap: rendered.sourceMap, theme: 'light' },
      }),
    )
    await flushPromises()
    expect(wrapper.get('.rendered-md').classes()).not.toContain('show-code-line-numbers')

    await wrapper.setProps({ codeLineNumbers: true })
    expect(wrapper.get('.rendered-md').classes()).toContain('show-code-line-numbers')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)

    await wrapper.setProps({ notice: 'Could not save the code line numbers setting.' })
    expect(wrapper.get('[role="alert"]').text()).toBe(
      'Could not save the code line numbers setting.',
    )
  })

  it('marks source-backed preview elements as jump targets', async () => {
    const wrapper = mount(PreviewPane, {
      props: {
        html: '<p data-source-id="block-1" data-source-start="12" data-source-end="24">Hello</p>',
        sourceMap: [{ end: 24, id: 'block-1', start: 12, type: 'paragraph' }],
        theme: 'light',
        wordCount: 1,
      },
    })

    await nextTick()

    expect(wrapper.get('[data-source-id="block-1"]').classes()).toContain('preview-source-target')
  })

  it('shows a floating Source Navigation hint without a pane header', () => {
    const wrapper = mount(PreviewPane, {
      props: {
        html: '<p>Hello</p>',
        sourceMap: [],
        theme: 'light',
        wordCount: 1,
      },
    })

    expect(wrapper.find('.pane-header').exists()).toBe(false)
    expect(wrapper.get('.pane-hint').text()).toBe('Double-click to jump to source')
    expect(wrapper.find('.line-count').exists()).toBe(false)
  })

  it('emits the matching source offset when preview content is double clicked', async () => {
    const wrapper = mount(PreviewPane, {
      props: {
        html: '<p data-source-id="block-1" data-source-start="12" data-source-end="24">Hello</p>',
        sourceMap: [{ end: 24, id: 'block-1', start: 12, type: 'paragraph' }],
        theme: 'light',
        wordCount: 1,
      },
    })

    await nextTick()
    await wrapper.get('[data-source-id="block-1"]').trigger('dblclick')

    expect(wrapper.emitted('jumpToOffset')).toEqual([[12]])
  })

  it('requests source replacements when task list checkboxes are clicked', async () => {
    const wrapper = mount(PreviewPane, {
      props: {
        html: [
          '<ul>',
          '<li data-checkbox-start="2" data-checkbox-end="5"><input type="checkbox">First</li>',
          '<li data-checkbox-start="19" data-checkbox-end="22"><input checked type="checkbox">Second</li>',
          '</ul>',
        ].join(''),
        sourceMap: [],
        theme: 'light',
        wordCount: 4,
      },
    })

    await nextTick()
    const checkboxes = wrapper.findAll<HTMLInputElement>('input[type="checkbox"]')
    await checkboxes[0]!.trigger('click')
    await checkboxes[1]!.trigger('click')

    expect(wrapper.emitted('replaceSourceRange')).toEqual([
      [2, 5, '[x]'],
      [19, 22, '[ ]'],
    ])
  })

  it('enables rendered task list checkboxes for interaction', async () => {
    const wrapper = mount(PreviewPane, {
      props: {
        html: '<li data-checkbox-start="2" data-checkbox-end="5"><input checked disabled type="checkbox">Task</li>',
        sourceMap: [],
        theme: 'light',
        wordCount: 1,
      },
    })

    await nextTick()

    const checkbox = wrapper.get<HTMLInputElement>('input[type="checkbox"]').element
    expect(checkbox.disabled).toBe(false)
    expect(checkbox.checked).toBe(true)
  })

  it('preserves source attributes across sanitization and rerenders', async () => {
    const wrapper = mount(PreviewPane, {
      props: {
        html: '<p data-source-id="block-1" data-source-start="0" data-source-end="5">Hello</p>',
        sourceMap: [{ end: 5, id: 'block-1', start: 0, type: 'paragraph' }],
        theme: 'light',
        wordCount: 1,
      },
    })

    await nextTick()

    let sourceElement = wrapper.get('[data-source-id="block-1"]')
    expect(sourceElement.attributes('data-source-start')).toBe('0')
    expect(sourceElement.attributes('data-source-end')).toBe('5')

    await wrapper.setProps({ theme: 'dark' })
    await nextTick()
    await nextTick()

    sourceElement = wrapper.get('[data-source-id="block-1"]')
    expect(sourceElement.attributes('data-source-start')).toBe('0')
    expect(sourceElement.attributes('data-source-end')).toBe('5')
  })

  it('resolves managed document images through the desktop asset protocol', async () => {
    appWindow.desktop = {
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
      install: { isHomebrew: async () => false },
      isDesktop: true,
      shell: { openExternal: async () => undefined },
    }

    const wrapper = mount(PreviewPane, {
      props: {
        documentPath: '/tmp/notes.md',
        html: '<p><img alt="diagram" src="./.markdown-studio/assets/diagram.png"></p>',
        sourceMap: [],
        theme: 'light',
        wordCount: 1,
      },
    })

    await nextTick()

    expect(wrapper.get('img').attributes('src')).toBe(
      'markdown-studio-asset://local/?documentPath=%2Ftmp%2Fnotes.md&relativePath=.%2F.markdown-studio%2Fassets%2Fdiagram.png',
    )
  })

  it('strips iframe embeds in desktop mode and opens safe external links via the shell bridge', async () => {
    const openExternal = vi.fn(async () => undefined)
    appWindow.desktop = {
      commands: {
        onAppCommand: () => () => undefined,
      },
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
      editing: {
        insertText: async () => undefined,
      },
      exports: {
        exportHtml: async () => null,
        exportPdf: async () => null,
      },
      install: {
        isHomebrew: async () => false,
      },
      isDesktop: true,
      shell: {
        openExternal,
      },
    }

    const wrapper = mount(PreviewPane, {
      props: {
        html: '<iframe src="https://example.com"></iframe><p><a href="https://example.com">Read more</a></p>',
        sourceMap: [],
        theme: 'light',
        wordCount: 2,
      },
    })

    await nextTick()
    expect(wrapper.html()).not.toContain('<iframe')

    await wrapper.get('a').trigger('click')
    expect(openExternal).toHaveBeenCalledWith('https://example.com/')
  })
})
