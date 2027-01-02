import { beforeAll, describe, expect, it } from 'vite-plus/test'

import { prepareMarkdownRenderers } from '..'
import { loadCodeHighlighter, loadMathRenderer, resetMarkdownRenderersForTests } from '../renderers'
import { renderMarkdownWithSourceMap } from '../renderMarkdownWithSourceMap'

beforeAll(async () => {
  await Promise.all([loadCodeHighlighter(), loadMathRenderer()])
})

describe('renderMarkdownWithSourceMap', () => {
  it('marks code highlighting and math as pending until their renderers load', async () => {
    resetMarkdownRenderersForTests()
    try {
      const content = '```ts\nconst answer = 42\n```\n\n$x$'
      const pending = renderMarkdownWithSourceMap(content)

      expect(pending).toMatchObject({ needsHighlight: 'common', needsMath: true })
      expect(pending.html).not.toContain('hljs-')
      expect(pending.html).not.toContain('class="katex"')

      await Promise.all([loadCodeHighlighter(), loadMathRenderer()])
      const ready = renderMarkdownWithSourceMap(content)

      expect(ready).toMatchObject({ needsHighlight: false, needsMath: false })
      expect(ready.html).toContain('hljs-keyword')
      expect(ready.html).toContain('class="katex"')
    } finally {
      await Promise.all([loadCodeHighlighter(), loadMathRenderer()])
    }
  })

  it('loads only shell grammars until another language is needed', async () => {
    resetMarkdownRenderersForTests()
    try {
      const shell = '```sh\necho "$HOME"\n```\n\n```console\n$ echo ok\n```'
      const typescript = '```ts\nconst answer = 42\n```'
      const mixed = shell + '\n\n' + typescript
      expect(renderMarkdownWithSourceMap(mixed).needsHighlight).toBe('common')
      expect(renderMarkdownWithSourceMap(typescript + '\n\n' + shell).needsHighlight).toBe('common')
      await prepareMarkdownRenderers(renderMarkdownWithSourceMap(shell))

      const ready = renderMarkdownWithSourceMap(shell)
      expect(ready.html).toContain('hljs-variable')
      expect(ready.html).toContain('hljs-meta')
      expect(ready.needsHighlight).toBe(false)

      const pending = renderMarkdownWithSourceMap(mixed)
      expect(pending.needsHighlight).toBe('common')
      await prepareMarkdownRenderers(pending)
      expect(renderMarkdownWithSourceMap(mixed).html).toContain('hljs-keyword')
    } finally {
      await Promise.all([loadCodeHighlighter(), loadMathRenderer()])
    }
  })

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
      'paragraph',
      'list_item',
      'list_item',
      'table',
      'code',
      'hr',
    ])
    expect(sourceMap[0]).toMatchObject({ start: 0, type: 'heading' })
    expect(sourceMap[1]?.start).toBe(content.indexOf('Paragraph text'))
    expect(sourceMap[3]?.start).toBe(content.indexOf('> Quote'))
    expect(sourceMap[4]?.start).toBe(content.indexOf('- First'))
    expect(sourceMap[5]?.start).toBe(content.indexOf('- Second'))
    expect(sourceMap[7]?.start).toBe(content.indexOf('```js'))
    expect(html).toContain('data-source-start="0"')
    expect(html).toContain('<li id="markdown-source-block-4" data-source-id=')
    expect(html).toContain('<table id="markdown-source-block-6" data-source-id=')
  })

  it('anchors nested list items and blockquote content on their own source lines', () => {
    const content = [
      '> Quote paragraph',
      '>',
      '> - item one',
      '>   - nested item',
      '>',
      '> Second paragraph',
      '',
      '- top',
      '  - nested',
      '    continued',
      '',
      '- second',
    ].join('\n')

    const { html, sourceMap } = renderMarkdownWithSourceMap(content)

    const byText = new Map(sourceMap.map((entry) => [content.slice(entry.start, entry.end), entry]))
    expect(byText.has('> Quote paragraph')).toBe(true)
    expect(byText.has('> - item one\n>   - nested item')).toBe(true)
    expect(byText.has('>   - nested item')).toBe(true)
    expect(byText.has('> Second paragraph')).toBe(true)
    expect(byText.has('- top\n  - nested\n    continued\n')).toBe(true)
    expect(byText.has('  - nested\n    continued')).toBe(true)
    expect(byText.has('- second')).toBe(true)
    expect(html).toContain('<p id="markdown-source-block-1"')
    expect(html).toContain('<li id="markdown-source-block-3"')
    expect(html).toContain('<li id="markdown-source-block-7"')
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

  it.each([
    ['$x*y*z$', ['x∗y∗z']],
    ['*See $a*b$ here* and $c_1$ _now_', ['a∗b', 'c1']],
    ['**$5** and **$6**', []],
    ['Costs $5 and $10', []],
    ['Costs $5/month, or $50/year ($10 off)', []],
    ['Costs \\$5 and $x$', ['x']],
    ['$a \\$ b$', ['a$b']],
    ['$ x$ and $x $', []],
    ['$x\\ $ and $y$', ['y']],
    ['$x$2', []],
    ['`$x$` and ``$y$``', []],
    ['Inline $$x^2$$ display', ['x2']],
    ['# Energy $E$', ['E']],
    ['| A |\n| - |\n| $x$ |', ['x']],
  ])('finds inline math in %j', (content, expected) => {
    const { html, mathErrors } = renderMarkdownWithSourceMap(content)

    expect(readMath(html)).toEqual(expected)
    expect(mathErrors).toEqual([])
  })

  it('keeps display math together and maps it to its source lines', () => {
    const matrix = '$$\n\\begin{matrix}\na & b \\\\\nc & d\n\\end{matrix}\n$$'
    const spaced = '$$\na\n\n+ b\n$$'
    const content = [
      'Before',
      matrix,
      '',
      spaced,
      '',
      '- item',
      '',
      '  $$',
      '  x',
      '  $$',
      '',
      '> $$y$$',
    ].join('\n')

    const { html, sourceMap } = renderMarkdownWithSourceMap(content)

    expect(readMath(html)).toEqual(['abcd', 'a+b', 'x', 'y'])
    expect(
      sourceMap
        .filter(({ type }) => type === 'displayMath')
        .map(({ end, start }) => content.slice(start, end).trimEnd()),
    ).toEqual([matrix, spaced, '  $$\n  x\n  $$', '> $$y$$'])

    const container = document.createElement('div')
    container.innerHTML = html
    expect(
      [...container.querySelectorAll<HTMLElement>('.math-display')].map((element) =>
        Number(element.dataset.sourceStart),
      ),
    ).toEqual(sourceMap.filter(({ type }) => type === 'displayMath').map(({ start }) => start))
  })

  it('accepts a TeX space at the end of display math', () => {
    const { html, mathErrors } = renderMarkdownWithSourceMap('$$x\\ $$\n\nThen $$y\\ $$ inline')

    expect(mathErrors).toEqual([])
    expect(readMath(html).map((math) => math.trim())).toEqual(['x', 'y'])
  })

  it.each([
    ['a code fence', '```\n$$\nx\n$$\n```'],
    ['an indented code block', '    $$\n    x\n    $$'],
    ['separate code fences', '$$ is the process ID.\n\n```sh\necho $$\n```'],
    ['an unclosed equation', 'Text\n$$\nx'],
    ['an empty equation', '$$\n\n$$'],
  ])('leaves dollar signs in %s as text', (_, content) => {
    const { html, sourceMap } = renderMarkdownWithSourceMap(content)

    expect(readMath(html)).toEqual([])
    expect(sourceMap.map(({ type }) => type)).not.toContain('displayMath')
  })

  it.each([
    ['inline', 'Text $\\frac{a$ and $b$', '$\\frac{a$'],
    ['display', '$$\n\\frac{a\n$$\n\nThen $b$', '$$\n\\frac{a\n$$'],
  ])('reports invalid %s math next to its source', (_, content, source) => {
    const { html, mathErrors } = renderMarkdownWithSourceMap(content)
    const container = document.createElement('div')
    container.innerHTML = html

    expect(container.querySelector('.math-error code')?.textContent).toBe(source)
    expect(mathErrors).toEqual([expect.stringMatching(/\S/)])
    expect(container.querySelector('.math-error')?.textContent).toContain(
      `Math error: ${mathErrors[0]}`,
    )
    expect(readMath(html)).toEqual(['b'])
  })

  it.each([
    '\\href{javascript:alert(1)}{x}',
    '\\url{https://example.com}',
    '\\includegraphics{https://example.com/a.png}',
    '\\htmlStyle{position: fixed}{x}',
    '\\htmlId{app}{x}',
  ])('rejects the untrusted command in %s', (source) => {
    const { html, mathErrors } = renderMarkdownWithSourceMap(`$${source}$`)
    const command = source.slice(0, source.indexOf('{'))

    expect(mathErrors).toEqual([`${command} is not available in math`])
    expect(html).not.toMatch(/<(?:a|img)\b|position: fixed;|id="app"/)
  })
})

/** Reads the MathML text. KaTeX writes `*` as the operator ∗ and adds no TeX to it. */
function readMath(html: string): string[] {
  const container = document.createElement('div')
  container.innerHTML = html
  return [...container.querySelectorAll('math')].map((math) => math.textContent)
}
