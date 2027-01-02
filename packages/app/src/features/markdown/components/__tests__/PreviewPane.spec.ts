import { type DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import mermaid from 'mermaid'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { nextTick } from 'vue'

import type { AppWindow } from '../../../../browser-window'

import {
  createDiagramResult,
  dispatchPointer,
  restoreProperty,
  stubShowModal,
  trackMountedWrapper,
  unmountTrackedWrappers,
} from '@/__tests__/testEnvironment'

import { loadCodeHighlighter, loadMathRenderer } from '../../rendered-document/renderers'
import { renderPreview, resetDiagramCacheForTests } from '../../rendered-document'
import PreviewPane from '../PreviewPane.vue'

beforeAll(async () => {
  await Promise.all([loadCodeHighlighter(), loadMathRenderer()])
})

afterEach(resetDiagramCacheForTests)

/** jsdom has no layout, so the test supplies the caret position in the element's first text. */
async function modifierClick(
  target: Omit<DOMWrapper<Element>, 'exists'>,
  offset: number,
): Promise<void> {
  const caretPosition = Object.getOwnPropertyDescriptor(document, 'caretPositionFromPoint')
  Object.defineProperty(document, 'caretPositionFromPoint', {
    configurable: true,
    value: () => ({ offset, offsetNode: target.element.firstChild }),
  })
  const modifier = /mac|iphone|ipad|ipod/i.test(navigator.platform)
    ? { metaKey: true }
    : { ctrlKey: true }
  try {
    await target.trigger('click', { clientX: 10, clientY: 10, ...modifier })
  } finally {
    restoreProperty(document, 'caretPositionFromPoint', caretPosition)
  }
}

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

  it('applies the latest editor scroll after the initial preview becomes ready', async () => {
    const { bodyHtml, sourceMap } = renderPreview({ content: 'first\n\nsecond' })
    const wrapper = trackMountedWrapper(
      mount(PreviewPane, { props: { html: bodyHtml, ready: false, sourceMap, theme: 'light' } }),
    )
    const scroll = wrapper.get('.preview-scroll').element
    Object.defineProperty(scroll, 'scrollHeight', { value: 500 })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      return new DOMRect(0, this.textContent === 'second' ? 100 : 0, 100, 20)
    })

    wrapper.vm.scrollToSourceOffset(0)
    wrapper.vm.scrollToSourceOffset(7)
    await wrapper.setProps({ ready: true })
    await flushPromises()
    expect(scroll.scrollTop).toBe(100)
  })

  it('waits for the preview to be ready before rendering diagrams', async () => {
    const render = vi
      .spyOn(mermaid, 'render')
      .mockResolvedValue(createDiagramResult('<svg><text>Ready</text></svg>'))
    const wrapper = trackMountedWrapper(
      mount(PreviewPane, {
        props: {
          html: '<div class="mermaid-wrap"><div class="mermaid">graph TD; Wait-->Ready;</div></div>',
          ready: false,
          sourceMap: [],
          theme: 'light',
        },
      }),
    )
    await flushPromises()

    expect(render).not.toHaveBeenCalled()
    expect(wrapper.find('.mermaid-wrap').exists()).toBe(false)
    expect(wrapper.find('button[aria-label="Expand diagram"]').exists()).toBe(false)

    await wrapper.setProps({ ready: true })
    await vi.waitFor(() => expect(render).toHaveBeenCalledOnce())
    await flushPromises()

    expect(wrapper.find('button[aria-label="Expand diagram"]').exists()).toBe(true)
  })

  it('opens only rendered diagrams, returns focus on Escape and refreshes on theme change', async () => {
    const render = vi
      .spyOn(mermaid, 'render')
      .mockResolvedValueOnce(
        createDiagramResult('<svg viewBox="0 0 120 60"><text>First</text></svg>'),
      )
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
    await vi.waitFor(() =>
      expect(wrapper.find('button[aria-label="Expand diagram"]').exists()).toBe(true),
    )
    expect(render).toHaveBeenCalledOnce()
    const trigger = wrapper.get('button[aria-label="Expand diagram"]')
    await trigger.trigger('click')
    await wrapper.get('dialog[open]').trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(document.activeElement).toBe(trigger.element)

    await wrapper.setProps({ theme: 'dark' })
    await vi.waitFor(() => expect(wrapper.find('.mermaid-error').exists()).toBe(true))
    expect(wrapper.get('.mermaid-error').text()).toContain('Broken diagram')
    expect(wrapper.find('[aria-label="Expand diagram"]').exists()).toBe(false)
  })

  it('pans the diagram with the pointer until capture is lost', async () => {
    vi.spyOn(mermaid, 'render').mockResolvedValue(
      createDiagramResult('<svg viewBox="0 0 120 60"><text>Pan</text></svg>'),
    )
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
      await vi.waitFor(() =>
        expect(wrapper.find('button[aria-label="Expand diagram"]').exists()).toBe(true),
      )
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
    vi.spyOn(mermaid, 'render').mockResolvedValue(
      createDiagramResult('<svg viewBox="0 0 120 60"><text>Full</text></svg>'),
    )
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
      await vi.waitFor(() =>
        expect(wrapper.find('button[aria-label="Expand diagram"]').exists()).toBe(true),
      )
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
    } finally {
      restoreProperty(navigator, 'clipboard', clipboard)
    }
  })

  it('changes the Copy button text for success and failure, resets it, and restarts the timer', async () => {
    vi.useFakeTimers()
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    const writeText = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('Denied'))
      .mockResolvedValueOnce(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const rendered = renderPreview({ content: '```ts\nconst answer = 42\n```' })
    try {
      const wrapper = trackMountedWrapper(
        mount(PreviewPane, {
          props: { html: rendered.bodyHtml, sourceMap: rendered.sourceMap, theme: 'light' },
        }),
      )
      await flushPromises()
      const button = wrapper.get('button[aria-label="Copy code"]')
      const status = () => wrapper.get('[role="status"]').text()

      expect(button.text()).toBe('Copy')
      await button.trigger('click')
      await flushPromises()
      expect(button.text()).toBe('Copied')
      expect(status()).toBe('Code copied')

      vi.advanceTimersByTime(1999)
      await nextTick()
      expect(button.text()).toBe('Copied')
      vi.advanceTimersByTime(1)
      await nextTick()
      expect(button.text()).toBe('Copy')

      await button.trigger('click')
      await flushPromises()
      expect(button.text()).toBe('Copy failed')
      expect(status()).toBe('Cannot copy code. Check clipboard permissions.')

      vi.advanceTimersByTime(1500)
      await nextTick()
      expect(button.text()).toBe('Copy failed')
      await button.trigger('click')
      await flushPromises()
      expect(button.text()).toBe('Copied')
      vi.advanceTimersByTime(1000)
      await nextTick()
      expect(button.text()).toBe('Copied')
      vi.advanceTimersByTime(1000)
      await nextTick()
      expect(button.text()).toBe('Copy')
    } finally {
      restoreProperty(navigator, 'clipboard', clipboard)
      vi.useRealTimers()
    }
  })

  it('clears the Copy feedback timer when the preview changes', async () => {
    vi.useFakeTimers()
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const rendered = renderPreview({ content: '```ts\nconst answer = 42\n```' })
    try {
      const wrapper = trackMountedWrapper(
        mount(PreviewPane, {
          props: { html: rendered.bodyHtml, sourceMap: rendered.sourceMap, theme: 'light' },
        }),
      )
      await flushPromises()
      const oldButton = wrapper.get('button[aria-label="Copy code"]')
      await oldButton.trigger('click')
      await flushPromises()
      expect(oldButton.text()).toBe('Copied')

      await wrapper.setProps({
        html: renderPreview({ content: '```ts\nconst next = 1\n```' }).bodyHtml,
      })
      await flushPromises()
      expect(oldButton.text()).toBe('Copy')
      expect(wrapper.get('button[aria-label="Copy code"]').text()).toBe('Copy')
      expect(writeText).toHaveBeenCalledTimes(1)
    } finally {
      restoreProperty(navigator, 'clipboard', clipboard)
      vi.useRealTimers()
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

  it('shows no floating Source Navigation hint or pane header', () => {
    const wrapper = mount(PreviewPane, {
      props: {
        html: '<p>Hello</p>',
        sourceMap: [],
        theme: 'light',
      },
    })

    expect(wrapper.find('.pane-header').exists()).toBe(false)
    expect(wrapper.find('.pane-hint').exists()).toBe(false)
    expect(wrapper.find('.line-count').exists()).toBe(false)
  })

  it('shows the gutter and line chip for the innermost hovered block and jumps to its line on click', async () => {
    const content = ['> Quote paragraph', '>', '> - Nested item'].join('\n')
    const rendered = renderPreview({ content })
    const wrapper = trackMountedWrapper(
      mount(PreviewPane, {
        attachTo: document.body,
        props: {
          html: rendered.bodyHtml,
          sourceContent: content,
          sourceMap: rendered.sourceMap,
          theme: 'light',
        },
      }),
    )
    await flushPromises()
    await nextTick()

    const blockquote = wrapper.get('.rendered-md blockquote').element as HTMLElement
    const nestedItem = wrapper.get('.rendered-md li').element as HTMLElement
    await wrapper.get('.rendered-md li').trigger('mouseover')

    expect(wrapper.findAll('.source-gutter-bar--hover')).toHaveLength(1)
    expect(wrapper.find('.source-gutter-chip').attributes('title')).toBe(
      'Jump to source, line 3 (⌘-click or Ctrl-click text to jump to the exact position)',
    )
    expect(wrapper.find('.source-gutter-chip').attributes('aria-label')).toBe(
      'Jump to source, line 3 (⌘-click or Ctrl-click text to jump to the exact position)',
    )
    expect(wrapper.find('.source-gutter-chip').text()).toBe('L3')
    expect(wrapper.find('.source-gutter-chip').attributes('tabindex')).toBe('-1')
    expect(wrapper.find('.source-gutter-bar--hover').attributes('data-hover-source-id')).toBe(
      nestedItem.dataset.sourceId,
    )
    expect(wrapper.find('.source-gutter-bar--hover').attributes('data-hover-source-id')).not.toBe(
      blockquote.dataset.sourceId,
    )

    await wrapper.get('.source-gutter-chip').trigger('click')
    expect(wrapper.emitted('jumpToOffset')).toEqual([[Number(nestedItem.dataset.sourceStart)]])

    await wrapper.get('.preview-scroll').trigger('mouseleave')
    expect(wrapper.find('.source-gutter-chip').exists()).toBe(false)
  })

  it('keeps the gutter while the pointer crosses its margin', async () => {
    const rendered = renderPreview({ content: 'Paragraph text' })
    const wrapper = trackMountedWrapper(
      mount(PreviewPane, {
        attachTo: document.body,
        props: { html: rendered.bodyHtml, sourceMap: rendered.sourceMap, theme: 'light' },
      }),
    )
    await flushPromises()
    await nextTick()

    await wrapper.get('.rendered-md p').trigger('mouseover')
    expect(wrapper.find('.source-gutter-chip').exists()).toBe(true)

    const scroll = wrapper.get('.preview-scroll').element
    scroll.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 0, clientY: 0 }))
    await nextTick()
    expect(wrapper.find('.source-gutter-chip').exists()).toBe(true)

    scroll.dispatchEvent(
      new MouseEvent('pointermove', { bubbles: true, clientX: -10, clientY: -10 }),
    )
    await nextTick()
    expect(wrapper.find('.source-gutter-chip').exists()).toBe(false)
  })

  it('resolves a modifier-click word in the source and keeps double-click native', async () => {
    const content = 'alpha beta gamma'
    const rendered = renderPreview({ content })
    const wrapper = trackMountedWrapper(
      mount(PreviewPane, {
        attachTo: document.body,
        props: {
          html: rendered.bodyHtml,
          sourceContent: content,
          sourceMap: rendered.sourceMap,
          theme: 'light',
        },
      }),
    )
    await flushPromises()
    await nextTick()

    await modifierClick(wrapper.get('.rendered-md p'), 7)
    expect(wrapper.emitted('jumpToOffset')).toEqual([
      [content.indexOf('beta'), content.indexOf('beta') + 'beta'.length],
    ])

    await wrapper.get('.rendered-md p').trigger('dblclick')
    expect(wrapper.emitted('jumpToOffset')).toHaveLength(1)
  })

  it('jumps from inline math to its block and from display math to its equation', async () => {
    const content = 'First\n\nThe x in $y+x$\n\n$$\ny+x\n$$'
    const rendered = renderPreview({ content })
    const wrapper = trackMountedWrapper(
      mount(PreviewPane, {
        attachTo: document.body,
        props: {
          html: rendered.bodyHtml,
          sourceContent: content,
          sourceMap: rendered.sourceMap,
          theme: 'light',
        },
      }),
    )
    await flushPromises()
    await nextTick()

    for (const symbol of wrapper.findAll('.rendered-md .katex-html .mathnormal')) {
      if (symbol.text() === 'x') await modifierClick(symbol, 0)
    }

    // The word "x" also appears as text, so a word search would select the wrong position.
    expect(wrapper.emitted('jumpToOffset')).toEqual([
      [content.indexOf('The x')],
      [content.indexOf('$$')],
    ])
  })

  it('highlights the active caret block and hides source indicators when disabled', async () => {
    const content = '# Heading\n\nFirst paragraph\n\nSecond paragraph'
    const rendered = renderPreview({ content })
    const wrapper = trackMountedWrapper(
      mount(PreviewPane, {
        attachTo: document.body,
        props: {
          activeSourceId: rendered.sourceMap[2]?.id ?? null,
          html: rendered.bodyHtml,
          sourceContent: content,
          sourceMap: rendered.sourceMap,
          theme: 'light',
        },
      }),
    )
    await flushPromises()
    await nextTick()

    expect(wrapper.get('.source-gutter-bar--active').attributes('data-active-source-id')).toBe(
      rendered.sourceMap[2]?.id,
    )

    await wrapper.setProps({ activeSourceId: rendered.sourceMap[1]?.id ?? null })
    await nextTick()
    expect(wrapper.get('.source-gutter-bar--active').attributes('data-active-source-id')).toBe(
      rendered.sourceMap[1]?.id,
    )

    await wrapper.findAll('.rendered-md p')[0]!.trigger('mouseover')
    expect(wrapper.find('.source-gutter-chip').exists()).toBe(true)

    await wrapper.setProps({ sourceNavigationEnabled: false })
    await nextTick()
    expect(wrapper.find('.source-gutter-bar--active').exists()).toBe(false)
    expect(wrapper.find('.source-gutter-bar--hover').exists()).toBe(false)
    expect(wrapper.find('.source-gutter-chip').exists()).toBe(false)
  })

  it('reveals the selected block or the first block in view in the editor', async () => {
    const content = '# Heading\n\nFirst paragraph\n\nSecond paragraph'
    const rendered = renderPreview({ content })
    const wrapper = trackMountedWrapper(
      mount(PreviewPane, {
        attachTo: document.body,
        props: {
          html: rendered.bodyHtml,
          sourceContent: content,
          sourceMap: rendered.sourceMap,
          theme: 'light',
        },
      }),
    )
    await flushPromises()
    await nextTick()

    const paragraphs = wrapper.findAll('.rendered-md p')
    const selection = window.getSelection()
    const range = document.createRange()
    range.selectNodeContents(paragraphs[1]!.element)
    selection?.removeAllRanges()
    selection?.addRange(range)
    try {
      wrapper.vm.revealSelectionInEditor()
      expect(wrapper.emitted('jumpToOffset')).toEqual([
        [Number((paragraphs[1]!.element as HTMLElement).dataset.sourceStart)],
      ])
    } finally {
      selection?.removeAllRanges()
    }

    wrapper.vm.revealSelectionInEditor()
    expect(wrapper.emitted('jumpToOffset')?.at(-1)).toEqual([
      Number((wrapper.get('.rendered-md h1').element as HTMLElement).dataset.sourceStart),
    ])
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
