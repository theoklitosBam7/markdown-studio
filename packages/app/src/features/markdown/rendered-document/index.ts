import DOMPurify from 'dompurify'
import mermaid, { type MermaidConfig } from 'mermaid'

import type { Theme } from '@/types/editor'

import { escapeHtml } from '@/utils/escapeHtml'

import type { MarkdownSourceMapEntry } from '../types'
import type { ExportPageSetup } from '../types/exportSettings'

import markdownDocumentCss from '../styles/markdown-document.css?raw'
import { renderMarkdownWithSourceMap } from './renderMarkdownWithSourceMap'

export { extractHeadings } from './extractHeadings'
export { renderMarkdownWithSourceMap }

export interface RenderedDiagram {
  source: string
  svg: SVGSVGElement
}

export interface RenderedMarkdownDiagnostic {
  code: 'mermaid-render-failed'
  message: string
  severity: 'warning'
  sourceId?: string
}

export interface RenderedMarkdownExport {
  bodyHtml: string
  diagnostics: RenderedMarkdownDiagnostic[]
  title: string
}

export interface RenderedMarkdownExportInput {
  content: string
  title: string
}

export interface RenderedMarkdownPreview {
  bodyHtml: string
  sourceMap: MarkdownSourceMapEntry[]
}

export interface RenderedMarkdownPreviewInput {
  content: string
}

interface BuildMarkdownDocumentHtmlOptions {
  bodyHtml: string
  pageRule?: string
  title: string
}

export function buildExportHtml(options: BuildMarkdownDocumentHtmlOptions): string {
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="utf-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1" />',
    `  <title>${escapeHtml(options.title)}</title>`,
    '  <style>',
    '    :root { color-scheme: light; }',
    '    html, body { margin: 0; padding: 0; background: #f7f5f0; }',
    '    body { padding: 40px 24px 56px; }',
    '    .markdown-export-page { min-height: 100vh; }',
    '    .markdown-export-frame {',
    '      max-width: 880px;',
    '      margin: 0 auto;',
    '      background: #ffffff;',
    '      border: 1px solid #e2ddd5;',
    '      border-radius: 18px;',
    '      box-shadow: 0 18px 40px rgba(26, 24, 20, 0.08);',
    '      padding: 48px 56px;',
    '    }',
    `    ${options.pageRule ?? '@page { margin: 14mm 12mm; }'}`,
    '    @media print {',
    '      html, body { background: #ffffff; }',
    '      body { padding: 0; }',
    '      .markdown-export-frame {',
    '        max-width: none;',
    '        margin: 0;',
    '        border: none;',
    '        border-radius: 0;',
    '        box-shadow: none;',
    '        padding: 0;',
    '      }',
    '    }',
    markdownDocumentCss,
    '  </style>',
    '</head>',
    '<body>',
    '  <main class="markdown-export-page markdown-document-theme--light">',
    '    <article class="markdown-export-frame markdown-document">',
    options.bodyHtml,
    '    </article>',
    '  </main>',
    '</body>',
    '</html>',
  ].join('\n')
}

/** The browser default needs no rule, so the user's print dialog controls the page. */
export function createPageRule(pageSetup: ExportPageSetup): string {
  if (pageSetup.paperSize === 'browser-default') return ''

  const paperSize = pageSetup.paperSize === 'a4' ? 'A4' : 'Letter'
  return `@page { size: ${paperSize} ${pageSetup.orientation}; margin: ${pageSetup.marginVerticalMm}mm ${pageSetup.marginHorizontalMm}mm; }`
}

export function getDefaultTitle(input: null | string | undefined): string {
  if (!input) {
    return 'Untitled'
  }

  const fileName = input.split(/[\\/]/).pop() ?? input
  return fileName.replace(/\.[^./\\]+$/, '') || 'Untitled'
}

export function getSuggestedFileName(
  input: null | string | undefined,
  extension: 'html' | 'pdf',
): string {
  const title = getDefaultTitle(input)
  return `${title}.${extension}`
}

export async function renderExport(
  input: RenderedMarkdownExportInput,
): Promise<RenderedMarkdownExport> {
  const rendered = renderMarkdownWithSourceMap(input.content)
  const sanitizedHtml = sanitizeRenderedMarkdownExportHtml(rendered.html)
  const parser = new DOMParser()
  const documentNode = parser.parseFromString(
    `<div class="markdown-document markdown-document-theme--light">${sanitizedHtml}</div>`,
    'text/html',
  )
  const container = documentNode.body.firstElementChild

  if (!(container instanceof HTMLElement)) {
    return {
      bodyHtml: '',
      diagnostics: [],
      title: input.title,
    }
  }

  stripRenderedMarkdownSourceAttributes(container)
  const diagnostics = await renderMermaidBlocks(container)

  return {
    bodyHtml: container.innerHTML,
    diagnostics,
    title: input.title,
  }
}

const diagramCache = new Map<string, Promise<SVGSVGElement>>()
const maxCachedDiagrams = 32
const latestRequest = new WeakMap<HTMLElement, symbol>()
let renderQueue = Promise.resolve()

export async function renderMermaidBlocks(
  container: HTMLElement,
  theme: Theme = 'light',
  onRendered?: (diagram: RenderedDiagram) => void,
): Promise<RenderedMarkdownDiagnostic[]> {
  const request = Symbol()
  latestRequest.set(container, request)
  const wasConnected = container.isConnected
  const isCurrent = () =>
    latestRequest.get(container) === request && (!wasConnected || container.isConnected)
  const diagnostics: RenderedMarkdownDiagnostic[] = []
  const diagrams = container.querySelectorAll<HTMLElement>('.mermaid')
  // Earlier misses can evict templates needed later in this same pass.
  const retained = new Map(diagramCache)

  for (const [index, diagram] of diagrams.entries()) {
    const source = diagram.textContent ?? ''
    const wrap = diagram.closest<HTMLElement>('.mermaid-wrap')
    if (!wrap) continue

    try {
      const template = await diagramTemplate(source.trim(), theme, index, retained)
      if (!isCurrent()) break
      const diagramSvg = document.importNode(template, true)
      namespaceDiagram(diagramSvg, createMermaidId(index))
      wrap.replaceChildren(diagramSvg)
      onRendered?.({ source, svg: diagramSvg })
    } catch (error) {
      if (!isCurrent()) break
      const message = error instanceof Error ? error.message : String(error)
      wrap.innerHTML = `<div class="mermaid-error">Mermaid error: ${escapeHtml(message)}</div>`
      diagnostics.push({
        code: 'mermaid-render-failed',
        message,
        severity: 'warning',
        sourceId: wrap.dataset.sourceId,
      })
    }
  }

  return diagnostics
}

export function renderPreview(input: RenderedMarkdownPreviewInput): RenderedMarkdownPreview {
  const rendered = renderMarkdownWithSourceMap(input.content)

  return {
    bodyHtml: rendered.html,
    sourceMap: rendered.sourceMap,
  }
}

export function resetDiagramCacheForTests(): void {
  diagramCache.clear()
}

export function resolveDesktopAssetUrls(html: string, documentPath: string): string {
  const isFullDocument = /^\s*<!doctype html>/i.test(html)
  const parser = new DOMParser()
  const documentNode = parser.parseFromString(html, 'text/html')

  for (const image of documentNode.querySelectorAll<HTMLImageElement>('img[src]')) {
    const relativePath = image.getAttribute('src')
    if (!relativePath?.startsWith('./.markdown-studio/assets/')) continue

    const assetUrl = new URL('markdown-studio-asset://local/')
    assetUrl.searchParams.set('documentPath', documentPath)
    assetUrl.searchParams.set('relativePath', relativePath)
    image.setAttribute('src', assetUrl.toString())
  }

  return isFullDocument
    ? `<!doctype html>\n${documentNode.documentElement.outerHTML}`
    : documentNode.body.innerHTML
}

export function sanitizeRenderedMarkdownPreviewHtml(
  html: string,
  runtime: 'desktop' | 'web',
  documentPath?: null | string,
): string {
  const sanitizedHtml = DOMPurify.sanitize(html, {
    ADD_ATTR: ['data-source-end', 'data-source-id', 'data-source-start', 'id'],
    FORBID_ATTR:
      runtime === 'desktop' ? ['allow', 'allowfullscreen', 'frameborder', 'scrolling'] : [],
    FORBID_TAGS: runtime === 'desktop' ? ['iframe'] : [],
  })

  if (runtime !== 'desktop' || !documentPath) return sanitizedHtml

  return resolveDesktopAssetUrls(sanitizedHtml, documentPath)
}

function createMermaidId(index: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `markdown-export-${index}-${crypto.randomUUID()}`
  }

  return `markdown-export-${index}-${Math.random().toString(36).slice(2, 10)}`
}

function diagramTemplate(
  code: string,
  theme: Theme,
  index: number,
  retained: ReadonlyMap<string, Promise<SVGSVGElement>>,
): Promise<SVGSVGElement> {
  const config = {
    fontFamily: 'DM Sans, sans-serif',
    securityLevel: 'strict',
    startOnLoad: false,
    suppressErrorRendering: true,
    theme: theme === 'dark' ? 'dark' : 'neutral',
  } as const
  const key = JSON.stringify([config, code])
  const cached = diagramCache.get(key)
  if (cached) {
    diagramCache.delete(key)
    diagramCache.set(key, cached)
    return cached
  }
  const evicted = retained.get(key)
  if (evicted) return evicted

  // Mermaid shares its configuration across all previews and exports.
  const pending = renderQueue.then(() => renderDiagram(code, config, index))
  renderQueue = pending.then(
    () => undefined,
    () => {
      if (diagramCache.get(key) === pending) diagramCache.delete(key)
    },
  )
  diagramCache.set(key, pending)
  if (diagramCache.size > maxCachedDiagrams) {
    diagramCache.delete(diagramCache.keys().next().value!)
  }
  return pending
}

// Copies of one cached SVG can share a document, so each needs its own IDs and references.
function namespaceDiagram(svg: SVGSVGElement, prefix: string): void {
  const ids = new Map<string, string>()
  for (const element of [svg, ...svg.querySelectorAll('[id]')]) {
    if (!element.id) continue
    const id = `${prefix}-${ids.size}`
    ids.set(element.id, id)
    element.id = id
  }

  function replaceUrls(value: string): string {
    return value.replace(/url\(['"]?#([^'"\s)]+)['"]?\)/g, (match, id) =>
      ids.has(id) ? `url(#${ids.get(id)})` : match,
    )
  }

  for (const element of [svg, ...svg.querySelectorAll('*')]) {
    if (element.localName === 'style') {
      element.textContent = replaceUrls(element.textContent ?? '').replace(
        /#([\w-]+)(?=[^{}]*\{)/g,
        (match, id) => (ids.has(id) ? `#${ids.get(id)}` : match),
      )
    }
    for (const attribute of element.attributes) {
      const { localName, value } = attribute
      if (localName === 'href' && value.startsWith('#')) {
        const target = ids.get(value.slice(1))
        if (target) attribute.value = `#${target}`
      } else if (localName === 'aria-labelledby' || localName === 'aria-describedby') {
        attribute.value = value.replace(/\S+/g, (id) => ids.get(id) ?? id)
      } else if (value.includes('url(')) {
        attribute.value = replaceUrls(value)
      }
    }
  }
}

async function renderDiagram(
  code: string,
  config: MermaidConfig,
  index: number,
): Promise<SVGSVGElement> {
  mermaid.initialize(config)
  const { maxTextSize } = mermaid.mermaidAPI.getConfig()
  if (maxTextSize !== undefined && code.length > maxTextSize) {
    throw new Error(`Diagram exceeds the limit of ${maxTextSize} characters.`)
  }
  const { svg } = await mermaid.render(createMermaidId(index), code)
  const fragment = DOMPurify.sanitize(svg, {
    ADD_TAGS: ['foreignObject'],
    HTML_INTEGRATION_POINTS: { foreignobject: true },
    RETURN_DOM_FRAGMENT: true,
  })
  const template = fragment.firstElementChild
  if (!(template instanceof SVGSVGElement) || !template.childElementCount) {
    throw new Error('No diagram was rendered.')
  }
  return template
}

function sanitizeRenderedMarkdownExportHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    FORBID_ATTR: ['allow', 'allowfullscreen', 'frameborder', 'scrolling'],
    FORBID_TAGS: ['iframe'],
  })
}

function stripRenderedMarkdownSourceAttributes(container: HTMLElement): void {
  const elements = container.querySelectorAll<HTMLElement>('*')

  for (const element of elements) {
    element.removeAttribute('data-source-end')
    element.removeAttribute('data-source-id')
    element.removeAttribute('data-source-start')

    if (element.id.startsWith('markdown-source-')) {
      element.removeAttribute('id')
    }
  }
}
