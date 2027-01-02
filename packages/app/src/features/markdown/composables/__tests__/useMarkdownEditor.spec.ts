import { flushPromises, mount } from '@vue/test-utils'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { defineComponent, h } from 'vue'

import { trackMountedWrapper, unmountTrackedWrappers } from '@/__tests__/testEnvironment'

import * as markdown from '../../rendered-document/renderMarkdownWithSourceMap'
import * as renderers from '../../rendered-document/renderers'
import { useMarkdownEditor } from '../useMarkdownEditor'

function mountEditor(initialContent: string) {
  let editor: ReturnType<typeof useMarkdownEditor> | undefined
  const wrapper = trackMountedWrapper(
    mount(
      defineComponent({
        setup() {
          editor = useMarkdownEditor({ initialContent })
          return () => h('div')
        },
      }),
    ),
  )
  if (!editor) throw new Error('Markdown editor was not created.')

  return { editor, wrapper }
}

describe('useMarkdownEditor renderers', () => {
  let mathShouldFail = true
  let loadRequestedRenderers: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    mathShouldFail = true
    renderers.resetMarkdownRenderersForTests()
    loadRequestedRenderers = vi
      .spyOn(renderers, 'loadRequestedRenderers')
      .mockImplementation(async ({ needsHighlight, needsMath }) => {
        const fulfilled = (): PromiseFulfilledResult<void> => ({
          status: 'fulfilled',
          value: undefined,
        })
        const rejected = (): PromiseRejectedResult => ({
          reason: new Error('Renderer unavailable'),
          status: 'rejected',
        })
        const highlight = needsHighlight
          ? await renderers.loadCodeHighlighter().then(fulfilled)
          : null
        let math: null | PromiseSettledResult<void> = null
        if (needsMath) {
          math = mathShouldFail ? rejected() : await renderers.loadMathRenderer().then(fulfilled)
        }
        return { highlight, math }
      })
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    window.localStorage.clear()
  })

  it('renders only the pending and highlighted versions of a code block', async () => {
    const render = vi.spyOn(markdown, 'renderMarkdownWithSourceMap')
    const { editor } = mountEditor('```js\nconst x = 1\n```')

    await vi.waitFor(() => expect(editor.renderedHtml.value).toContain('hljs-keyword'))
    expect(render).toHaveBeenCalledTimes(2)
  })

  afterEach(() => {
    unmountTrackedWrappers()
    loadRequestedRenderers.mockRestore()
    window.localStorage.clear()
    vi.restoreAllMocks()
  })

  afterAll(async () => {
    await Promise.all([renderers.loadCodeHighlighter(), renderers.loadMathRenderer()])
  })

  it('keeps a loaded renderer when the other fails and reports the failure', async () => {
    const content = '```ts\nconst answer = 42\n```\n\n$x$'
    const { editor } = mountEditor(content)

    await vi.waitFor(() =>
      expect(editor.rendererError.value).toBe(
        'Could not load math rendering. Edit the document to try again.',
      ),
    )
    expect(editor.renderedHtml.value).toContain('hljs-keyword')
    expect(editor.renderedHtml.value).toContain('math-pending')
    expect(loadRequestedRenderers).toHaveBeenCalled()
  })

  it('retries a failed renderer after the document content changes', async () => {
    const content = '```ts\nconst answer = 42\n```\n\n$x$'
    const { editor } = mountEditor(content)

    await vi.waitFor(() => expect(editor.rendererError.value).toContain('math rendering'))
    mathShouldFail = false
    editor.updateContent(`${content}\n`)

    await vi.waitFor(() => expect(editor.renderedHtml.value).toContain('class="katex"'))
    expect(editor.rendererError.value).toBeNull()
    expect(editor.renderedHtml.value).toContain('hljs-keyword')
  })

  it('ignores a late renderer failure after the content no longer needs it', async () => {
    type RendererLoads = Awaited<ReturnType<typeof renderers.loadRequestedRenderers>>
    let finishLoad = () => {}
    loadRequestedRenderers.mockImplementationOnce(
      () =>
        new Promise<RendererLoads>((resolve) => {
          finishLoad = () =>
            resolve({
              highlight: null,
              math: { reason: new Error('Late failure'), status: 'rejected' },
            })
        }),
    )
    const { editor } = mountEditor('$x$')

    await vi.waitFor(() => expect(loadRequestedRenderers).toHaveBeenCalledOnce())
    editor.updateContent('Plain text')
    await flushPromises()
    finishLoad()
    await flushPromises()

    expect(editor.rendererError.value).toBeNull()
  })
})
