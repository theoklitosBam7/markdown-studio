import mermaid from 'mermaid'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test'

import { createDiagramResult } from '@/__tests__/testEnvironment'

import { DEFAULT_EXPORT_PRESENTATION } from '../../types/exportSettings'
import type { ExportPageSetup } from '../../types/exportSettings'
import * as renderers from '../renderers'

import {
  buildExportHtml,
  createPageRule,
  renderExport,
  renderMermaidBlocks,
  renderPreview,
  resetDiagramCacheForTests,
  sanitizeRenderedMarkdownPreviewHtml,
} from '..'

const A4: ExportPageSetup = {
  marginHorizontalMm: 12,
  marginVerticalMm: 14,
  orientation: 'portrait',
  paperSize: 'a4',
}
// Vitest replaces imported stylesheets with an empty string, so the test reads the file.
const documentCss = readFileSync(
  path.resolve(process.cwd(), 'packages/app/src/features/markdown/styles/markdown-document.css'),
  'utf8',
)

const katexCss = readFileSync(
  path.resolve(process.cwd(), 'packages/app/node_modules/katex/dist/katex.min.css'),
  'utf8',
)

beforeAll(async () => {
  await Promise.all([renderers.loadCodeHighlighter(), renderers.loadMathRenderer()])
})

afterEach(resetDiagramCacheForTests)

describe('Rendered Markdown Document', () => {
  it('retries failed diagrams without rendering successful neighbors again', async () => {
    const render = vi
      .spyOn(mermaid, 'render')
      .mockRejectedValueOnce(new Error('Temporary failure'))
      .mockResolvedValue(createDiagramResult('<svg><text>OK</text></svg>'))
    const container = document.createElement('div')
    const content = '```mermaid\ngraph LR; Retry-->A\n```\n\n```mermaid\ngraph LR; Keep-->B\n```'
    try {
      container.innerHTML = renderPreview({ content }).bodyHtml
      expect(await renderMermaidBlocks(container)).toHaveLength(1)
      container.innerHTML = renderPreview({ content }).bodyHtml
      expect(await renderMermaidBlocks(container)).toEqual([])
      expect(container.querySelectorAll('svg')).toHaveLength(2)
      container.innerHTML = renderPreview({ content: content.replace('Retry', 'Changed') }).bodyHtml
      await renderMermaidBlocks(container)
      expect(render.mock.calls.map(([, code]) => code)).toEqual([
        'graph LR; Retry-->A',
        'graph LR; Keep-->B',
        'graph LR; Retry-->A',
        'graph LR; Changed-->A',
      ])
    } finally {
      render.mockRestore()
    }
  })

  it('reuses all retained diagrams when a document exceeds cache capacity', async () => {
    const render = vi
      .spyOn(mermaid, 'render')
      .mockResolvedValue(createDiagramResult('<svg><text>OK</text></svg>'))
    try {
      const container = document.createElement('div')
      const content = Array.from(
        { length: 33 },
        (_, index) => `\`\`\`mermaid\ngraph TD; Entry${index}-->B\n\`\`\``,
      ).join('\n\n')
      for (const title of ['Before', 'After']) {
        container.innerHTML = renderPreview({ content: `# ${title}\n\n${content}` }).bodyHtml
        await renderMermaidBlocks(container)
        expect(container.querySelectorAll('svg')).toHaveLength(33)
      }
      expect(render).toHaveBeenCalledTimes(34)
    } finally {
      render.mockRestore()
    }
  })

  it('evicts the least recently used diagram after 32 entries', async () => {
    const render = vi
      .spyOn(mermaid, 'render')
      .mockResolvedValue(createDiagramResult('<svg><text>OK</text></svg>'))
    try {
      const container = document.createElement('div')
      for (const index of [...Array.from({ length: 32 }, (_, i) => i), 0, 32, 0, 1]) {
        container.innerHTML = `<div class="mermaid-wrap"><div class="mermaid">graph TD; Entry${index}-->B</div></div>`
        await renderMermaidBlocks(container)
      }
      expect(render).toHaveBeenCalledTimes(34)
      expect(render.mock.calls.at(-1)?.[1]).toBe('graph TD; Entry1-->B')
    } finally {
      render.mockRestore()
    }
  })

  it('shares concurrent work and only publishes the latest request', async () => {
    const container = document.createElement('div')
    container.innerHTML = renderPreview({
      content: '```mermaid\ngraph TD; Pending-->Done\n```',
    }).bodyHtml
    const stale = vi.fn()
    const current = vi.fn()
    const render = vi
      .spyOn(mermaid, 'render')
      .mockResolvedValue(createDiagramResult('<svg><text>Done</text></svg>'))
    try {
      await Promise.all([
        renderMermaidBlocks(container, 'light', stale),
        renderMermaidBlocks(container, 'light', current),
      ])
      expect(stale).not.toHaveBeenCalled()
      expect(current).toHaveBeenCalledOnce()
      expect(render).toHaveBeenCalledOnce()
    } finally {
      render.mockRestore()
    }
  })

  it('keeps repeated export diagrams self-contained', async () => {
    const render = vi
      .spyOn(mermaid, 'render')
      .mockResolvedValue(
        createDiagramResult(
          '<svg id="chart"><style>#chart .edge{fill:#fff}</style><marker id="arrow"/><path marker-end="url(#arrow)"/></svg>',
        ),
      )
    try {
      const block = '```mermaid\ngraph LR; Start-->End\n```'
      const container = document.createElement('div')
      container.innerHTML = (
        await renderExport({ content: `${block}\n\n${block}`, title: 'Test' })
      ).bodyHtml
      const diagrams = container.querySelectorAll('svg')
      expect(diagrams).toHaveLength(2)
      expect(new Set(Array.from(container.querySelectorAll('[id]'), (el) => el.id)).size).toBe(4)
      for (const svg of diagrams) {
        expect(svg.querySelector('style')?.textContent).toBe(`#${svg.id} .edge{fill:#fff}`)
        expect(svg.querySelector('path')?.getAttribute('marker-end')).toBe(
          `url(#${svg.querySelector('marker')?.id})`,
        )
      }
      expect(container.querySelector('button')).toBeNull()
      expect(render).toHaveBeenCalledTimes(1)
    } finally {
      render.mockRestore()
    }
  })

  it('reuses unchanged diagrams after a prose edit', async () => {
    const container = document.createElement('div')
    const render = vi
      .spyOn(mermaid, 'render')
      .mockResolvedValue(createDiagramResult('<svg><text>Cached</text></svg>'))
    try {
      for (const title of ['Before', 'After']) {
        const content = `# ${title}\n\n\`\`\`mermaid\ngraph LR; Cached-->Result\n\`\`\``
        container.innerHTML = renderPreview({ content }).bodyHtml
        await renderMermaidBlocks(container)
        expect(container.querySelector('svg')?.textContent).toBe('Cached')
      }
      expect(render).toHaveBeenCalledTimes(1)
    } finally {
      render.mockRestore()
    }
  })

  it('reports oversized diagrams instead of offering the Mermaid error graphic', async () => {
    const container = document.createElement('div')
    const source = 'graph LR; A-->B'.padEnd(50_001, 'x')
    container.innerHTML = renderPreview({ content: `\`\`\`mermaid\n${source}\n\`\`\`` }).bodyHtml
    const ready = vi.fn()
    await renderMermaidBlocks(container, 'light', ready)
    expect(container.querySelector('.mermaid-error')?.textContent).toContain(
      'over the limit of 50000',
    )
    expect(ready).not.toHaveBeenCalled()
  })

  it('typesets math in diagram labels', async () => {
    const { bodyHtml, diagnostics } = await renderExport({
      content: '```mermaid\nflowchart LR\n  A["$$x^2$$"] --> B\n```',
      title: 'Math',
    })
    const container = document.createElement('div')
    container.innerHTML = bodyHtml

    expect(diagnostics).toEqual([])
    expect(container.querySelector('svg [aria-label="x^2"] path')).not.toBeNull()
    expect(container.querySelector('svg')?.textContent).not.toContain('$$')
  })

  it.each([
    ['light', '#eeeeee'],
    ['dark', '#1f2020'],
  ] as const)('writes %s diagram colors that work outside a browser', async (theme, nodeColor) => {
    const { bodyHtml } = await renderExport({
      content: '```mermaid\nflowchart LR\n  A --> B\n```',
      theme,
      title: 'Colors',
    })

    expect(bodyHtml).toContain(`fill="${nodeColor}"`)
    expect(bodyHtml).not.toMatch(/var\(--|color\(from/)
  })

  it('maps nested diagrams to their original lines including container prefixes', () => {
    const quoted = '> ```mermaid\n> graph LR; A-->B\n> ```'
    const listed = '  ```mermaid\n  graph TD; C-->D\n  ```'
    const content = `# Title\n\n> Note\n>\n${quoted}\n> More\n\n- Item\n\n${listed}`
    const { sourceMap } = renderPreview({ content })
    const diagrams = sourceMap.filter((entry) => entry.type === 'code')
    expect(diagrams.map(({ end, start }) => content.slice(start, end))).toEqual([quoted, listed])
  })

  it('pairs the original Mermaid source with only the sanitized preview SVG', async () => {
    const source = 'graph LR\n  A --> B'
    const container = document.createElement('div')
    container.innerHTML = renderPreview({ content: `\`\`\`mermaid\n${source}\n\`\`\`` }).bodyHtml
    const render = vi
      .spyOn(mermaid, 'render')
      .mockResolvedValue(
        createDiagramResult(
          '<svg viewBox="0 0 80 40" onload="bad()"><script>bad()</script><foreignObject><div>HTML</div></foreignObject><text onclick="bad()">B</text></svg>',
        ),
      )
    const ready = vi.fn()
    try {
      await renderMermaidBlocks(container, 'light', ready)
      const svg = container.querySelector('svg')
      expect(svg?.textContent).toBe('B')
      expect(svg?.querySelector('[onclick]')).toBeNull()
      expect(svg?.querySelector('foreignObject')).toBeNull()
      expect(svg?.hasAttribute('onload')).toBe(false)
      expect(ready).toHaveBeenCalledWith({ source, svg })
    } finally {
      render.mockRestore()
    }
  })

  it('renders raw live preview html with source map anchors', () => {
    const rendered = renderPreview({
      content: '# Title\n\n<iframe src="https://example.com"></iframe>',
    })

    expect(rendered.bodyHtml).toContain('data-source-start="0"')
    expect(rendered.bodyHtml).toContain('<h1')
    expect(rendered.sourceMap.map((entry) => entry.type)).toContain('heading')
  })

  it('renders export html without editor source markers', async () => {
    const rendered = await renderExport({
      content: '# Export\n\n> Quoted\n>\n> - Nested item\n\n- Parent\n  - Child\n\nBody copy',
      title: 'Export',
    })

    expect(rendered.title).toBe('Export')
    expect(rendered.bodyHtml).toContain('<h1>Export</h1>')
    expect(rendered.bodyHtml).not.toContain('data-source-start')
    expect(rendered.bodyHtml).not.toContain('markdown-source-')
    expect(rendered.bodyHtml).not.toContain('source-gutter')
  })

  it('keeps code highlighting and language labels through sanitizing', async () => {
    const content = '```ts\nconst answer = 42\n```'
    const exported = document.createElement('div')
    exported.innerHTML = (await renderExport({ content, title: 'Code' })).bodyHtml
    const preview = document.createElement('div')
    preview.innerHTML = sanitizeRenderedMarkdownPreviewHtml(
      renderPreview({ content }).bodyHtml,
      'web',
    )

    for (const container of [exported, preview]) {
      expect(container.querySelector('pre')?.dataset.language).toBe('ts')
      expect(container.querySelector('.hljs-keyword')?.textContent).toBe('const')
      expect(container.querySelector('code')?.textContent).toBe('const answer = 42')
    }
    expect(exported.querySelector('button')).toBeNull()
  })

  it('loads optional renderers when export needs them', async () => {
    renderers.resetMarkdownRenderersForTests()
    try {
      const { bodyHtml } = await renderExport({
        content: '```ts\nconst answer = 42\n```\n\n$x$',
        title: 'Code and math',
      })
      const exported = document.createElement('div')
      exported.innerHTML = bodyHtml

      expect(exported.querySelector('.hljs-keyword')?.textContent).toBe('const')
      expect(exported.querySelector('.katex')).not.toBeNull()
    } finally {
      await Promise.all([renderers.loadCodeHighlighter(), renderers.loadMathRenderer()])
    }
  })

  it('fails the export when a renderer cannot load', async () => {
    renderers.resetMarkdownRenderersForTests()
    const load = vi.spyOn(renderers, 'loadRequestedRenderers').mockResolvedValueOnce({
      highlight: { reason: new Error('Highlight unavailable'), status: 'rejected' },
      math: null,
    })
    try {
      await expect(
        renderExport({ content: '```ts\nconst answer = 42\n```', title: 'Code' }),
      ).rejects.toThrow('Highlight unavailable')
    } finally {
      load.mockRestore()
      await Promise.all([renderers.loadCodeHighlighter(), renderers.loadMathRenderer()])
    }
  })

  it('keeps mermaid failures local to the rendered document', async () => {
    const renderSpy = vi.spyOn(mermaid, 'render').mockRejectedValue(new Error('Broken diagram'))

    try {
      const rendered = await renderExport({
        content: '```mermaid\ngraph TD; A-->B;\n```',
        title: 'Diagram',
      })

      expect(rendered.bodyHtml).toContain('Mermaid error: Broken diagram')
      expect(rendered.diagnostics).toEqual([
        expect.objectContaining({
          code: 'mermaid-render-failed',
          message: 'Broken diagram',
          severity: 'warning',
        }),
      ])
    } finally {
      renderSpy.mockRestore()
    }
  })

  it('links the table of contents to heading levels 1 to 3, including repeated headings', async () => {
    const content = [
      '# Guide',
      '## Setup *now*',
      '#### Too deep',
      '## Setup *now*',
      '### Use `a < b`',
      '<h2 id="own id">Raw</h2>',
      '<h2 id="own id">Raw copy</h2>',
      '<p id="export-heading-1">Taken</p>',
    ].join('\n\n')
    const container = document.createElement('div')

    const rendered = await renderExport({ content, hasTableOfContents: true, title: 'Guide' })
    container.innerHTML = rendered.bodyHtml

    const links = [...container.querySelectorAll<HTMLAnchorElement>('nav a')]
    const targets = links.map((link) => {
      const id = decodeURIComponent(link.hash.slice(1))
      const matches = [...container.querySelectorAll('[id]')].filter((node) => node.id === id)
      expect(matches).toHaveLength(1)
      return `${matches[0]?.tagName} ${matches[0]?.textContent}`
    })
    expect(container.firstElementChild?.tagName).toBe('NAV')
    expect(links.map((link) => link.textContent)).toEqual([
      'Guide',
      'Setup now',
      'Setup now',
      'Use a < b',
      'Raw',
      'Raw copy',
    ])
    expect(targets).toEqual([
      'H1 Guide',
      'H2 Setup now',
      'H2 Setup now',
      'H3 Use a < b',
      'H2 Raw',
      'H2 Raw copy',
    ])
    expect(new Set(links.map((link) => link.hash)).size).toBe(6)
    expect(container.querySelector('[id="own id"]')?.textContent).toBe('Raw')
  })

  it('names an image-only heading by its alternative text in the table of contents', async () => {
    const container = document.createElement('div')

    const rendered = await renderExport({
      content:
        '# ![Acme](logo.png) ![Docs](docs.png)\n\n## ![Icon](icon.png) Setup\n\n## ![](line.png)',
      hasTableOfContents: true,
      title: 'Guide',
    })
    container.innerHTML = rendered.bodyHtml

    const links = [...container.querySelectorAll('nav a')]
    expect(links.map((link) => link.textContent)).toEqual(['Acme Docs', 'Setup'])
    const target = links[0]?.getAttribute('href')?.slice(1)
    expect(container.querySelector('h1')?.id).toBe(target)
  })

  it('reports when a document has no headings for a table of contents', async () => {
    const withoutHeadings = await renderExport({
      content: '#### Too deep',
      hasTableOfContents: true,
      title: 'Notes',
    })
    const withHeadings = await renderExport({ content: '### Deep enough', title: 'Notes' })

    expect(withoutHeadings.hasContentsHeadings).toBe(false)
    expect(withoutHeadings.bodyHtml).not.toContain('<nav')
    expect(withHeadings.hasContentsHeadings).toBe(true)
    expect(withHeadings.bodyHtml).not.toContain('<nav')
  })

  it('renders export diagrams in the selected theme', async () => {
    const initialize = vi.spyOn(mermaid, 'initialize')
    const render = vi
      .spyOn(mermaid, 'render')
      .mockResolvedValue(createDiagramResult('<svg><text>OK</text></svg>'))
    const content = '```mermaid\ngraph TD; A-->B;\n```'

    try {
      await renderExport({ content, title: 'Diagram' })
      await renderExport({ content, theme: 'dark', title: 'Diagram' })

      expect(initialize.mock.calls.map(([config]) => config.theme)).toEqual([
        'neutral',
        'classic-dark',
      ])
    } finally {
      initialize.mockRestore()
      render.mockRestore()
    }
  })

  it.each(['desktop', 'web'] as const)(
    'keeps accessible MathML without stray TeX through %s sanitizing',
    (runtime) => {
      const preview = document.createElement('div')
      preview.innerHTML = sanitizeRenderedMarkdownPreviewHtml(
        renderPreview({ content: 'Area $\\frac{a}{b}$' }).bodyHtml,
        runtime,
      )

      expect(preview.querySelector('math mfrac')?.textContent).toBe('ab')
      expect(preview.querySelector('math')?.textContent).toBe('ab')
      expect(preview.querySelector('.katex-html')?.getAttribute('aria-hidden')).toBe('true')
    },
  )

  it('exports valid math and reports invalid math without stopping the document', async () => {
    const rendered = await renderExport({
      content: 'Valid $x$, invalid $\\frac{a$\n\n$$\ny\n$$\n\nLast paragraph',
      title: 'Math',
    })
    const exported = document.createElement('div')
    exported.innerHTML = rendered.bodyHtml

    expect([...exported.querySelectorAll('math')].map((math) => math.textContent)).toEqual([
      'x',
      'y',
    ])
    expect(exported.querySelector('.math-error code')?.textContent).toBe('$\\frac{a$')
    expect(exported.textContent).toContain('Last paragraph')
    expect(exported.querySelector('[data-source-start]')).toBeNull()
    expect(rendered.diagnostics).toEqual([
      {
        code: 'math-render-failed',
        message: expect.stringMatching(/\S/),
        severity: 'warning',
      },
    ])
  })

  it.each([
    ['![Graph of $y = x^2$](chart.png)', 'Graph of $y = x^2$'],
    ['![Bold **$a$** and invalid $\\frac{a$](chart.png)', 'Bold $a$ and invalid $\\frac{a$'],
  ])('keeps the math source in the image description of %s', async (content, description) => {
    const preview = document.createElement('div')
    preview.innerHTML = sanitizeRenderedMarkdownPreviewHtml(
      renderPreview({ content }).bodyHtml,
      'web',
    )
    const rendered = await renderExport({ content, title: 'Image' })
    const exported = document.createElement('div')
    exported.innerHTML = rendered.bodyHtml

    expect(preview.querySelector('img')?.alt).toBe(description)
    expect(exported.querySelector('img')?.alt).toBe(description)
    expect(rendered.diagnostics).toEqual([])
  })

  it('lists the math in a heading once in the table of contents', async () => {
    const { bodyHtml } = await renderExport({
      content: '# Energy $E$ today',
      hasTableOfContents: true,
      title: 'Math',
    })
    const exported = document.createElement('div')
    exported.innerHTML = bodyHtml

    expect(exported.querySelector('.markdown-contents a')?.textContent).toBe('Energy E today')
  })

  it('embeds the math fonts only in a document that contains math', async () => {
    const build = async (content: string) => {
      const { bodyHtml } = await renderExport({ content, title: 'Math' })
      return buildExportHtml({ bodyHtml, title: 'Math' })
    }
    const withMath = await build('$x$')
    const embeddedFonts = withMath.match(/url\(data:font\/woff2;base64,[\w+/=]+\)/g)

    expect(embeddedFonts).toHaveLength(katexCss.match(/\.woff2\)/g)?.length ?? 0)
    // No font can load from a path, because the exported file has no folder beside it.
    expect(withMath.match(/url\((?!data:)[^)]*\)/g)).toBeNull()
    for (const content of ['Costs $5', '`<span class="katex">`', '$\\frac{a$']) {
      expect(await build(content)).not.toContain('KaTeX_')
    }
  })

  it('builds standalone html around a rendered markdown body', async () => {
    const html = await buildExportHtml({
      bodyHtml: '<h1>Export</h1>',
      title: 'Export',
    })

    expect(html).toContain('<!DOCTYPE html>')
    expect(html).toContain('<title>Export</title>')
    expect(html).toContain('markdown-export-frame')
  })

  it('applies the dark theme to the document, the canvas, and the printed page', async () => {
    const html = await buildExportHtml({ bodyHtml: '<p>Body</p>', theme: 'dark', title: 'Export' })
    const exported = new DOMParser().parseFromString(html, 'text/html')

    expect(exported.querySelector('.markdown-document')?.classList).toContain(
      'markdown-document-theme--dark',
    )
    expect(html).toContain(':root { color-scheme: dark; }')
    expect(html).toContain(
      '@page { margin: 14mm 12mm; background: #18221c; print-color-adjust: exact; }',
    )
    expect(html).not.toContain('#f7f5f0')
  })

  it.each(['light', 'dark'] as const)(
    'prints the %s page, header, and footer in the colors of the document styles',
    async (theme) => {
      const pageRule = createPageRule({
        pageSetup: A4,
        presentation: {
          ...DEFAULT_EXPORT_PRESENTATION,
          hasPageNumbers: true,
          hasTitleHeader: true,
          theme,
        },
        title: 'Notes',
      })
      const html = await buildExportHtml({ bodyHtml: '', pageRule, theme, title: 'Notes' })
      const documentStyles = documentCss
        .split(`.markdown-document-theme--${theme} {`)[1]
        ?.split('}')[0]
      const background = documentStyles?.match(/--md-doc-bg: (#\w+);/)?.[1]
      const mutedText = documentStyles?.match(/--md-doc-text-muted: (#\w+);/)?.[1]

      expect(html).toContain(`@media print { html, body { background: ${background}; } }`)
      expect(pageRule.match(/ color: #\w+;/g)).toEqual([
        ` color: ${mutedText};`,
        ` color: ${mutedText};`,
      ])
      // White paper needs no page background.
      expect(pageRule.match(/ background: (#\w+);/)?.[1] ?? '#ffffff').toBe(background)
    },
  )

  it('adds no page rule for the browser page setup unless a setting needs one', () => {
    const pageSetup = { ...A4, paperSize: 'browser-default' } as const

    expect(
      createPageRule({ pageSetup, presentation: DEFAULT_EXPORT_PRESENTATION, title: 'Notes' }),
    ).toBe('')
    expect(
      createPageRule({
        pageSetup,
        presentation: { ...DEFAULT_EXPORT_PRESENTATION, hasPageNumbers: true, theme: 'dark' },
        title: 'Notes',
      }),
    ).toMatch(
      /^@page \{ background: #18221c; print-color-adjust: exact; @bottom-center \{ content: "Page " counter\(page\)/,
    )
  })

  it('prints the title header and the page numbers independently', () => {
    const header = createPageRule({
      pageSetup: A4,
      presentation: { ...DEFAULT_EXPORT_PRESENTATION, hasTitleHeader: true },
      title: 'Notes',
    })
    const footer = createPageRule({
      pageSetup: A4,
      presentation: { ...DEFAULT_EXPORT_PRESENTATION, hasPageNumbers: true },
      title: 'Notes',
    })

    expect(header).toContain('@page { size: A4 portrait; margin: 14mm 12mm; @top-center {')
    expect(header).toContain('content: "Notes";')
    expect(header).not.toContain('@bottom-center')
    expect(footer).toContain('content: "Page " counter(page) " of " counter(pages);')
    expect(footer).not.toContain('@top-center')
  })

  it.each([
    { isPrinted: false, marginVerticalMm: 7 },
    { isPrinted: true, marginVerticalMm: 8 },
  ])(
    'prints the header and footer at $marginVerticalMm mm: $isPrinted',
    ({ isPrinted, marginVerticalMm }) => {
      const rule = createPageRule({
        pageSetup: { ...A4, marginVerticalMm },
        presentation: {
          ...DEFAULT_EXPORT_PRESENTATION,
          hasPageNumbers: true,
          hasTitleHeader: true,
        },
        title: 'Notes',
      })

      expect(rule.includes('@top-center')).toBe(isPrinted)
      expect(rule.includes('@bottom-center')).toBe(isPrinted)
    },
  )

  it('escapes the title so that it cannot leave the header text', () => {
    const rule = createPageRule({
      pageSetup: A4,
      presentation: { ...DEFAULT_EXPORT_PRESENTATION, hasTitleHeader: true },
      title: 'a"\\</style>\n}é',
    })

    expect(rule).toContain('content: "a\\22 \\5c \\3c \\2f style\\3e \\a \\7d \\e9 ";')
    expect(rule).not.toContain('</style>')
  })

  it('shortens a header title to 100 characters without splitting a character', () => {
    function createHeader(title: string): string {
      return createPageRule({
        pageSetup: A4,
        presentation: { ...DEFAULT_EXPORT_PRESENTATION, hasTitleHeader: true },
        title,
      })
    }

    expect(createHeader('x'.repeat(100))).toContain(`content: "${'x'.repeat(100)}";`)
    expect(createHeader('x'.repeat(101))).toContain(`content: "${'x'.repeat(99)}\\2026 ";`)
    expect(createHeader('😀'.repeat(101))).toContain(`${'\\1f600 '.repeat(99)}\\2026 ";`)
  })
})
