import { describe, expect, it } from 'vite-plus/test'

import { renderMarkdownWithSourceMap } from '../renderMarkdownWithSourceMap'

describe('renderMarkdownWithSourceMap', () => {
  it('tracks source offsets for common markdown blocks', () => {
    const content = [
      '# Heading',
      '',
      'Paragraph text',
      '',
      '> Quote',
      '',
      '- First',
      '- Second',
      '',
      '| A | B |',
      '| - | - |',
      '| 1 | 2 |',
      '',
      '```js',
      'console.log(1)',
      '```',
      '',
      '---',
    ].join('\n')

    const { html, sourceMap } = renderMarkdownWithSourceMap(content)

    expect(sourceMap.map((entry) => entry.type)).toEqual([
      'heading',
      'paragraph',
      'blockquote',
      'list_item',
      'list_item',
      'table',
      'code',
      'hr',
    ])
    expect(sourceMap[0]).toMatchObject({ start: 0, type: 'heading' })
    expect(sourceMap[1]?.start).toBe(content.indexOf('Paragraph text'))
    expect(sourceMap[3]?.start).toBe(content.indexOf('- First'))
    expect(sourceMap[4]?.start).toBe(content.indexOf('- Second'))
    expect(sourceMap[6]?.start).toBe(content.indexOf('```js'))
    expect(html).toContain('data-source-start="0"')
    expect(html).toContain('<li id="markdown-source-block-3" data-source-id=')
    expect(html).toContain('<table id="markdown-source-block-5" data-source-id=')
  })

  it('exposes heading depth and text for the document outline', () => {
    const content = [
      '# Document title',
      '## Section',
      '### Subsection',
      '#### Detail',
      '##### Note',
      '###### Fine print',
      '',
      'Paragraph text',
    ].join('\n')

    const { sourceMap } = renderMarkdownWithSourceMap(content)

    expect(
      sourceMap
        .filter((entry) => entry.type === 'heading')
        .map(({ depth, start, text }) => ({ depth, start, text })),
    ).toEqual([
      { depth: 1, start: 0, text: 'Document title' },
      { depth: 2, start: content.indexOf('## Section'), text: 'Section' },
      { depth: 3, start: content.indexOf('### Subsection'), text: 'Subsection' },
      { depth: 4, start: content.indexOf('#### Detail'), text: 'Detail' },
      { depth: 5, start: content.indexOf('##### Note'), text: 'Note' },
      { depth: 6, start: content.indexOf('###### Fine print'), text: 'Fine print' },
    ])
  })

  it('tracks task list checkbox source offsets', () => {
    const content = '- [ ] First task\n- [x] Second task'

    const { html, sourceMap } = renderMarkdownWithSourceMap(content)

    expect(sourceMap).toEqual([
      expect.objectContaining({ checkboxEnd: 5, checkboxStart: 2, type: 'list_item' }),
      expect.objectContaining({ checkboxEnd: 22, checkboxStart: 19, type: 'list_item' }),
    ])
    expect(html).toContain('data-checkbox-start="2" data-checkbox-end="5"')
    expect(html).toContain('data-checkbox-start="19" data-checkbox-end="22"')
  })

  it('highlights fenced code in a supported language and labels the language', () => {
    const content = ['Intro', '', '```ts', 'const answer = 42', '```'].join('\n')

    const { html, sourceMap } = renderMarkdownWithSourceMap(content)

    expect(html).toContain('data-language="ts"')
    expect(html).toContain('<span class="hljs-keyword">const</span>')
    expect(html).toContain('<span class="hljs-number">42</span>')
    expect(html).toContain(`data-source-start="${content.indexOf('```ts')}"`)
    expect(sourceMap[1]).toMatchObject({ end: content.length, type: 'code' })
  })

  it('escapes fenced code in an unknown or missing language without highlighting', () => {
    const content = ['```klingon', '<b>qapla</b> & "x"', '```', '', '```', 'a < b', '```'].join(
      '\n',
    )

    const { html } = renderMarkdownWithSourceMap(content)

    expect(html).toContain('data-language="klingon"')
    expect(html).toContain('&lt;b&gt;qapla&lt;/b&gt; &amp; &quot;x&quot;')
    expect(html).toContain('a &lt; b')
    expect(html).not.toContain('hljs-')
    expect(html.match(/data-language=/g)).toHaveLength(1)
  })

  it('escapes HTML inside highlighted code', () => {
    const source = '<script>alert("x & y")</script>'
    const { html } = renderMarkdownWithSourceMap(`\`\`\`html\n${source}\n\`\`\``)
    const container = document.createElement('div')
    container.innerHTML = html

    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('code')?.textContent).toBe(source)
    expect(container.querySelector('.hljs-tag')).not.toBeNull()
  })

  it('leaves Mermaid fences on the Embedded Diagram path', () => {
    const { html } = renderMarkdownWithSourceMap('```mermaid\ngraph TD\n  A --> B\n```')

    expect(html).toContain('<div class="mermaid">graph TD\n  A --&gt; B</div>')
    expect(html).not.toContain('hljs-')
    expect(html).not.toContain('data-language')
  })

  it('keeps repeated blocks distinct by offset', () => {
    const content = ['Repeat me', '', 'Repeat me'].join('\n')

    const { sourceMap } = renderMarkdownWithSourceMap(content)

    expect(sourceMap).toHaveLength(2)
    expect(sourceMap[0]?.start).toBe(0)
    expect(sourceMap[1]?.start).toBe('Repeat me\n\n'.length)
    expect(sourceMap[0]?.id).not.toBe(sourceMap[1]?.id)
  })
})
