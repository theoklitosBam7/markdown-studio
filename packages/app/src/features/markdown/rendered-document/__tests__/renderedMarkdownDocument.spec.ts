import mermaid from 'mermaid'
import { describe, expect, it, vi } from 'vite-plus/test'

import { buildExportHtml, renderExport, renderMermaidBlocks, renderPreview } from '..'

describe('Rendered Markdown Document', () => {
  it('reports oversized diagrams instead of offering the Mermaid error graphic', async () => {
    const container = document.createElement('div')
    const source = 'graph LR; A-->B'.padEnd(50_001, 'x')
    container.innerHTML = renderPreview({ content: `\`\`\`mermaid\n${source}\n\`\`\`` }).bodyHtml
    const ready = vi.fn()
    await renderMermaidBlocks(container, 'light', ready)
    expect(container.querySelector('.mermaid-error')?.textContent).toContain('50000 characters')
    expect(ready).not.toHaveBeenCalled()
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
    const render = vi.spyOn(mermaid, 'render').mockResolvedValue({
      diagramType: 'flowchart',
      svg: '<svg viewBox="0 0 80 40" onload="bad()"><script>bad()</script><foreignObject><div onclick="bad()">B</div></foreignObject></svg>',
    })
    const ready = vi.fn()
    try {
      await renderMermaidBlocks(container, 'light', ready)
      const svg = container.querySelector('svg')
      expect(svg?.textContent).toBe('B')
      expect(svg?.querySelector('[onclick]')).toBeNull()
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
      content: '# Export\n\nBody copy',
      title: 'Export',
    })

    expect(rendered.title).toBe('Export')
    expect(rendered.bodyHtml).toContain('<h1>Export</h1>')
    expect(rendered.bodyHtml).not.toContain('data-source-start')
    expect(rendered.bodyHtml).not.toContain('markdown-source-')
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

  it('builds standalone html around a rendered markdown body', () => {
    const html = buildExportHtml({
      bodyHtml: '<h1>Export</h1>',
      title: 'Export',
    })

    expect(html).toContain('<!DOCTYPE html>')
    expect(html).toContain('<title>Export</title>')
    expect(html).toContain('markdown-export-frame')
  })
})
