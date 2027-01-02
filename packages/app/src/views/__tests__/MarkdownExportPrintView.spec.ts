import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { defineComponent, nextTick } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'

import { mountTracked, restoreProperty } from '@/__tests__/testEnvironment'

import MarkdownExportPrintView from '../MarkdownExportPrintView.vue'

const PRINT_JOB_KEY = 'markdown-studio:print-export:'

function createRouterForTest() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [{ component: MarkdownExportPrintView, path: '/export/print' }],
  })
}

// jsdom has no font loading interface.
const fontsDescriptor = Object.getOwnPropertyDescriptor(document, 'fonts')

async function openPrintView(jobId: string, payload: Record<string, unknown>) {
  const router = createRouterForTest()
  const printSpy = vi.spyOn(window, 'print').mockImplementation(() => undefined)
  const closeSpy = vi.spyOn(window, 'close').mockImplementation(() => undefined)
  window.localStorage.setItem(`${PRINT_JOB_KEY}${jobId}`, JSON.stringify(payload))
  await router.push(`/export/print?job=${jobId}`)
  await router.isReady()

  const wrapper = mountTracked(RouterView, { global: { plugins: [router] } })
  await vi.waitFor(() => expect(printSpy).toHaveBeenCalledTimes(1))

  return { closeSpy, wrapper }
}

function stubFonts(ready: Promise<void>): void {
  Object.defineProperty(document, 'fonts', { configurable: true, value: { ready } })
}

describe('MarkdownExportPrintView', () => {
  beforeEach(() => {
    stubFonts(Promise.resolve())
    window.localStorage.clear()
    vi.clearAllMocks()
  })

  afterEach(() => {
    restoreProperty(document, 'fonts', fontsDescriptor)
    vi.useRealTimers()
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it.each([
    {
      expected: '@page { size: A4 landscape; margin: 5mm 25mm; }',
      name: 'applies the selected page setup',
      pageSetup: {
        marginHorizontalMm: 25,
        marginVerticalMm: 5,
        orientation: 'landscape',
        paperSize: 'a4',
      },
    },
    {
      expected: null,
      name: 'leaves the page to the browser by default',
      pageSetup: { paperSize: 'browser-default' },
    },
    {
      expected: null,
      name: 'rejects a paper size it does not know',
      pageSetup: { paperSize: 'A4; } body { display: none' },
    },
    { expected: null, name: 'accepts a job without a page setup', pageSetup: undefined },
  ])('$name', async ({ expected, pageSetup }) => {
    const router = createRouterForTest()
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    window.localStorage.setItem(
      `${PRINT_JOB_KEY}job-2`,
      JSON.stringify({ bodyHtml: '<p>Body</p>', pageSetup, title: 'Export' }),
    )
    await router.push('/export/print?job=job-2')
    await router.isReady()

    const wrapper = mountTracked(RouterView, { global: { plugins: [router] } })
    await vi.waitFor(() => expect(printSpy).toHaveBeenCalledTimes(1))

    expect(
      wrapper
        .get('style')
        .text()
        .match(/@page .*/)?.[0] ?? null,
    ).toBe(expected)
    expect(wrapper.get('.markdown-document').classes()).toContain('markdown-document-theme--light')
  })

  it('applies the presentation from the print job', async () => {
    const router = createRouterForTest()
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    window.localStorage.setItem(
      `${PRINT_JOB_KEY}job-3`,
      JSON.stringify({
        bodyHtml: '<p>Body</p>',
        pageSetup: { paperSize: 'browser-default' },
        presentation: { hasPageNumbers: true, hasTitleHeader: true, theme: 'dark' },
        title: '</style>Report',
      }),
    )
    await router.push('/export/print?job=job-3')
    await router.isReady()

    const wrapper = mountTracked(RouterView, { global: { plugins: [router] } })
    await vi.waitFor(() => expect(printSpy).toHaveBeenCalledTimes(1))

    const css = wrapper.get('style').text()
    expect(wrapper.get('.markdown-document').classes()).toContain('markdown-document-theme--dark')
    expect(css).toContain('color-scheme: dark')
    expect(css).toContain('content: "\\3c \\2f style\\3e Report"')
    expect(css).toContain('counter(pages)')
  })

  it('waits for slow fonts after the image time limit', async () => {
    const router = createRouterForTest()
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    const { promise, resolve } = Promise.withResolvers<void>()
    stubFonts(promise)
    window.localStorage.setItem(
      `${PRINT_JOB_KEY}job-4`,
      JSON.stringify({ bodyHtml: '<p>Body</p>', title: 'Export' }),
    )
    vi.useFakeTimers()
    await router.push('/export/print?job=job-4')
    await router.isReady()
    mountTracked(RouterView, { global: { plugins: [router] } })

    await vi.advanceTimersByTimeAsync(60_000)
    expect(printSpy).not.toHaveBeenCalled()

    resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect(printSpy).toHaveBeenCalledTimes(1)
  })

  it('prints after image readiness times out', async () => {
    const router = createRouterForTest()
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    const completeSpy = vi
      .spyOn(HTMLImageElement.prototype, 'complete', 'get')
      .mockReturnValue(false)

    window.localStorage.setItem(
      `${PRINT_JOB_KEY}job-1`,
      JSON.stringify({
        bodyHtml: '<img alt="diagram" src="/missing.png">',
        title: 'Export',
      }),
    )

    vi.useFakeTimers()
    await router.push('/export/print?job=job-1')
    await router.isReady()

    const Root = defineComponent({
      components: { RouterView },
      template: '<RouterView />',
    })

    mountTracked(Root, {
      global: {
        plugins: [router],
      },
    })

    await nextTick()
    await nextTick()

    expect(printSpy).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(5000)

    expect(completeSpy).toHaveBeenCalled()
    expect(printSpy).toHaveBeenCalledTimes(1)
  })

  it('closes the window when the print dialog finishes', async () => {
    const { closeSpy } = await openPrintView('job-5', {
      bodyHtml: '<p>Body</p>',
      title: 'Export',
    })

    window.dispatchEvent(new Event('afterprint'))

    expect(closeSpy).toHaveBeenCalledTimes(1)
  })

  it('removes the afterprint listener when the view unmounts', async () => {
    const { closeSpy, wrapper } = await openPrintView('job-6', {
      bodyHtml: '<p>Body</p>',
      title: 'Export',
    })

    wrapper.unmount()
    window.dispatchEvent(new Event('afterprint'))

    expect(closeSpy).not.toHaveBeenCalled()
  })
})
