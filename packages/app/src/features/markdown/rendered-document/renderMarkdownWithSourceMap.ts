import hljs from 'highlight.js/lib/common'
import { marked, type Token, type Tokens } from 'marked'

import { escapeHtml } from '@/utils/escapeHtml'

import type { MarkdownSourceMapEntry } from '../types'
import type { SourceRange } from '../utils/sourceNavigation'

type AnnotatedToken = {
  checkboxEnd?: number
  checkboxStart?: number
  sourceEnd?: number
  sourceId?: string
  sourceStart?: number
} & Token

interface RenderedMarkdown {
  html: string
  sourceMap: MarkdownSourceMapEntry[]
}

const renderOptions = {
  breaks: false,
  gfm: true,
}

interface LineMapper {
  endFor(line: number, raw: string): number
  starts: number[]
}

export function renderMarkdownWithSourceMap(content: string): RenderedMarkdown {
  const tokens = marked.lexer(content, renderOptions)
  const sourceMap: MarkdownSourceMapEntry[] = []
  annotateTokens(tokens, 0, sourceMap)

  return {
    html: marked.parser(tokens, {
      ...renderOptions,
      renderer: createRenderer(),
    }),
    sourceMap,
  }
}

function addAnchor(
  token: Token,
  start: number,
  end: number,
  sourceMap: MarkdownSourceMapEntry[],
  checkbox?: SourceRange,
): void {
  const id = `block-${sourceMap.length}`
  const annotatedToken = token as AnnotatedToken
  annotatedToken.sourceEnd = end
  annotatedToken.sourceId = id
  annotatedToken.sourceStart = start
  annotatedToken.checkboxEnd = checkbox?.end
  annotatedToken.checkboxStart = checkbox?.start
  sourceMap.push({
    checkboxEnd: checkbox?.end,
    checkboxStart: checkbox?.start,
    depth: token.type === 'heading' ? (token as Tokens.Heading).depth : undefined,
    end,
    id,
    start,
    text: token.type === 'heading' ? (token as Tokens.Heading).text : undefined,
    type: token.type,
  })
}

// Marked strips container prefixes from child tokens but preserves line breaks,
// so child offsets map back through the outer container's source lines.
function annotateContainer(
  container: { items?: Token[]; raw: string; tokens?: Token[]; type: string },
  offset: number,
  sourceMap: MarkdownSourceMapEntry[],
): void {
  const lines = createLineMapper(container.raw, offset)

  function visitList(items: Token[], startLine: number, allowCheckboxes: boolean): void {
    let line = startLine

    for (const item of items) {
      const breaks = item.raw.split('\n').length - 1
      const start = lines.starts[line] ?? offset
      const end = lines.endFor(line, item.raw)
      const checkbox = allowCheckboxes ? findCheckboxRange(item.raw, start) : undefined
      addAnchor(item, start, end, sourceMap, checkbox)
      visitTokens((item as Tokens.ListItem).tokens ?? [], line)
      line += breaks
    }
  }

  function visitTokens(tokens: Token[], startLine: number): void {
    let line = startLine

    for (const token of tokens) {
      const breaks = token.raw.split('\n').length - 1

      if (token.type === 'list') {
        visitList((token as Tokens.List).items, line, false)
      } else {
        if (shouldAnchorBlock(token)) {
          const start = lines.starts[line] ?? offset
          addAnchor(token, start, lines.endFor(line, token.raw), sourceMap)
        }
        if (token.type === 'blockquote') {
          const blockquoteTokens = (token as Tokens.Blockquote).tokens
          if (blockquoteTokens) visitTokens(blockquoteTokens, line)
        }
      }

      line += breaks
    }
  }

  if (container.type === 'list' && container.items) {
    visitList(container.items, 0, true)
    return
  }

  if (container.tokens) visitTokens(container.tokens, 0)
}

function annotateTokens(
  tokens: Token[],
  offset = 0,
  sourceMap: MarkdownSourceMapEntry[] = [],
): number {
  let cursor = offset

  for (const token of tokens) {
    const start = cursor
    const end = start + token.raw.length
    cursor = end

    if (shouldAnchorBlock(token)) {
      addAnchor(token, start, end, sourceMap)
    }

    if (token.type === 'list') {
      annotateContainer(token, start, sourceMap)
    } else if (token.type === 'blockquote') {
      annotateContainer(token, start, sourceMap)
    }
  }

  return cursor
}

function buildAttrs(token: AnnotatedToken): string {
  if (
    token.sourceId === undefined ||
    token.sourceStart === undefined ||
    token.sourceEnd === undefined
  ) {
    return ''
  }

  const checkboxAttrs =
    token.checkboxStart === undefined || token.checkboxEnd === undefined
      ? ''
      : ` data-checkbox-start="${token.checkboxStart}" data-checkbox-end="${token.checkboxEnd}"`

  return ` id="markdown-source-${token.sourceId}" data-source-id="${token.sourceId}" data-source-start="${token.sourceStart}" data-source-end="${token.sourceEnd}"${checkboxAttrs}`
}

function createLineMapper(raw: string, offset: number): LineMapper {
  const starts = [offset]
  for (const match of raw.matchAll(/\n/g)) starts.push(offset + match.index + 1)
  const containerEnd = offset + raw.length

  return {
    endFor(line, tokenRaw) {
      const breaks = tokenRaw.split('\n').length - 1
      const nextLine = line + breaks + (tokenRaw.endsWith('\n') ? 0 : 1)
      return nextLine < starts.length ? starts[nextLine]! - 1 : containerEnd
    },
    starts,
  }
}

function createRenderer() {
  const baseRenderer = new marked.Renderer()
  const renderer = new marked.Renderer()

  renderer.blockquote = function (token: Tokens.Blockquote): string {
    return injectAttrs(
      baseRenderer.blockquote.call(this, token),
      'blockquote',
      buildAttrs(token as AnnotatedToken),
    )
  }

  renderer.code = function (token: Tokens.Code): string {
    const attrs = buildAttrs(token as AnnotatedToken)
    if (token.lang === 'mermaid') {
      const source = escapeHtml(token.text)
      return `<div class="mermaid-wrap"${attrs}><div class="mermaid">${source}</div></div>`
    }

    const language = token.lang?.split(/\s/)[0] ?? ''
    if (!language) return `<pre${attrs}><code>${escapeHtml(token.text)}</code></pre>`

    const escapedLanguage = escapeHtml(language)
    const code = hljs.getLanguage(language)
      ? hljs.highlight(token.text, { ignoreIllegals: true, language }).value
      : escapeHtml(token.text)
    return `<pre${attrs} data-language="${escapedLanguage}"><code class="language-${escapedLanguage}">${code}</code></pre>`
  }

  renderer.heading = function (token: Tokens.Heading): string {
    return injectAttrs(
      baseRenderer.heading.call(this, token),
      `h${token.depth}`,
      buildAttrs(token as AnnotatedToken),
    )
  }

  renderer.hr = function (token: Tokens.Hr): string {
    return injectAttrs(baseRenderer.hr.call(this, token), 'hr', buildAttrs(token as AnnotatedToken))
  }

  renderer.html = function (token: Tokens.HTML | Tokens.Tag): string {
    const attrs = buildAttrs(token as AnnotatedToken)
    if (!attrs || token.block === false) {
      return baseRenderer.html.call(this, token)
    }

    return `<div class="html-block"${attrs}>${token.text}</div>`
  }

  renderer.listitem = function (token: Tokens.ListItem): string {
    return injectAttrs(
      baseRenderer.listitem.call(this, token),
      'li',
      buildAttrs(token as AnnotatedToken),
    )
  }

  renderer.paragraph = function (token: Tokens.Paragraph): string {
    return injectAttrs(
      baseRenderer.paragraph.call(this, token),
      'p',
      buildAttrs(token as AnnotatedToken),
    )
  }

  renderer.table = function (token: Tokens.Table): string {
    return injectAttrs(
      baseRenderer.table.call(this, token),
      'table',
      buildAttrs(token as AnnotatedToken),
    )
  }

  return renderer
}

function findCheckboxRange(raw: string, start: number): SourceRange | undefined {
  const match = raw.match(/^\s*(?:[-+*]|\d+[.)])\s+(\[[ xX]\])/)
  if (!match) return undefined

  const checkboxStart = start + match[0].lastIndexOf(match[1]!)
  return { end: checkboxStart + 3, start: checkboxStart }
}

function injectAttrs(markup: string, tagName: string, attrs: string): string {
  if (!attrs) return markup

  return markup.replace(new RegExp(`<${tagName}(?=[\\s>])`), `<${tagName}${attrs}`)
}

function shouldAnchorBlock(token: Token): boolean {
  return ['blockquote', 'code', 'heading', 'hr', 'html', 'paragraph', 'table'].includes(token.type)
}
