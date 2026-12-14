import hljs from 'highlight.js/lib/common'
import { marked, type Token, type Tokens } from 'marked'

import { escapeHtml } from '@/utils/escapeHtml'

import type { MarkdownSourceMapEntry } from '../types'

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

function annotateNestedDiagrams(
  container: { raw: string; tokens?: Token[] },
  offset: number,
  sourceMap: MarkdownSourceMapEntry[],
): void {
  if (!container.tokens || !container.raw.includes('mermaid')) return

  // Marked strips quote and list prefixes from child tokens, but preserves line breaks.
  const starts = [offset]
  for (const match of container.raw.matchAll(/\n/g)) starts.push(offset + match.index + 1)

  function visit(tokens: Token[], line: number): void {
    for (const token of tokens) {
      const breaks = token.raw.split('\n').length - 1
      if (token.type === 'code' && token.lang === 'mermaid') {
        const start = starts[line]!
        const nextLine = line + breaks + (token.raw.endsWith('\n') ? 0 : 1)
        const end = nextLine < starts.length ? starts[nextLine]! - 1 : offset + container.raw.length
        const id = `block-${sourceMap.length}`
        Object.assign(token, { sourceEnd: end, sourceId: id, sourceStart: start })
        sourceMap.push({ end, id, start, type: 'code' })
      } else if (token.type === 'blockquote' || token.type === 'list_item') {
        if (token.tokens) visit(token.tokens, line)
      } else if (token.type === 'list') {
        visit(token.items, line)
      }
      line += breaks
    }
  }

  visit(container.tokens, 0)
}

function annotateTokens(
  tokens: Token[],
  offset = 0,
  sourceMap: MarkdownSourceMapEntry[] = [],
): number {
  let cursor = offset

  for (const token of tokens) {
    const annotatedToken = token as AnnotatedToken
    const start = cursor
    const end = start + token.raw.length
    cursor = end

    if (shouldAnchorBlock(token)) {
      const id = `block-${sourceMap.length}`
      annotatedToken.sourceId = id
      annotatedToken.sourceStart = start
      annotatedToken.sourceEnd = end
      sourceMap.push({
        depth: token.type === 'heading' ? token.depth : undefined,
        end,
        id,
        start,
        text: token.type === 'heading' ? token.text : undefined,
        type: token.type,
      })
    }

    if (token.type === 'blockquote') annotateNestedDiagrams(token, start, sourceMap)

    if (token.type === 'list') {
      let itemCursor = start
      for (const item of token.items) {
        const itemStart = itemCursor
        const itemEnd = itemStart + item.raw.length
        itemCursor = itemEnd

        const annotatedItem = item as AnnotatedToken
        const checkboxMatch = item.raw.match(/^\s*(?:[-+*]|\d+[.)])\s+(\[[ xX]\])/)
        const checkboxStart = checkboxMatch
          ? itemStart + checkboxMatch[0].lastIndexOf(checkboxMatch[1]!)
          : undefined
        const checkboxEnd = checkboxStart === undefined ? undefined : checkboxStart + 3
        const id = `block-${sourceMap.length}`
        annotatedItem.checkboxEnd = checkboxEnd
        annotatedItem.checkboxStart = checkboxStart
        annotatedItem.sourceId = id
        annotatedItem.sourceStart = itemStart
        annotatedItem.sourceEnd = itemEnd
        sourceMap.push({
          checkboxEnd,
          checkboxStart,
          end: itemEnd,
          id,
          start: itemStart,
          type: item.type,
        })
        annotateNestedDiagrams(item, itemStart, sourceMap)
      }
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

function injectAttrs(markup: string, tagName: string, attrs: string): string {
  if (!attrs) return markup

  return markup.replace(new RegExp(`<${tagName}(?=[\\s>])`), `<${tagName}${attrs}`)
}

function shouldAnchorBlock(token: Token): boolean {
  return ['blockquote', 'code', 'heading', 'hr', 'html', 'paragraph', 'table'].includes(token.type)
}
