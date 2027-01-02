import type { DesktopPdfPage } from '@markdown-studio/desktop-contract/types'

import type { InitializeConfig } from 'mermaid'
import DOMPurify from 'dompurify'

import type { Theme } from '@/types/editor'

import { escapeHtml } from '@/utils/escapeHtml'

import type { MarkdownSourceMapEntry } from '../types'
import type { ExportPageSetup, ExportPresentation } from '../types/exportSettings'

import markdownDocumentCss from '../styles/markdown-document.css?raw'
import { hasHeaderFooterSpace } from '../types/exportSettings'
import { loadRequestedRenderers, type RequestedRendererNeeds } from './renderers'
import { renderMarkdownWithSourceMap } from './renderMarkdownWithSourceMap'
import { findContentsHeadings, prependTableOfContents } from './tableOfContents'

export { extractHeadings } from './extractHeadings'
export { renderMarkdownWithSourceMap }

export interface MarkdownRendererFailure {
  kind: 'highlight' | 'math'
  reason: unknown
}

export interface RenderedDiagram {
  source: string
  svg: SVGSVGElement
}

export interface RenderedMarkdownDiagnostic {
  code: 'math-render-failed' | 'mermaid-render-failed'
  message: string
  severity: 'warning'
  sourceId?: string
}

export interface RenderedMarkdownExport {
  bodyHtml: string
  diagnostics: RenderedMarkdownDiagnostic[]
  hasContentsHeadings: boolean
  title: string
}

export interface RenderedMarkdownExportInput {
  content: string
  hasTableOfContents?: boolean
  theme?: Theme
  title: string
}

export interface RenderedMarkdownPreview extends RequestedRendererNeeds {
  bodyHtml: string
  sourceMap: MarkdownSourceMapEntry[]
}

export interface RenderedMarkdownPreviewInput {
  content: string
}

interface BuildMarkdownDocumentHtmlOptions {
  bodyHtml: string
  pageRule?: string
  theme?: Theme
  title: string
}

interface PageRuleOptions {
  pageSetup: ExportPageSetup
  presentation: ExportPresentation
  title: string
}

interface RendererLoadResult {
  failures: MarkdownRendererFailure[]
  loadedAny: boolean
}

// The page rule and the canvas are outside the document element, so they cannot use its variables.
// Keep page equal to --md-doc-bg and headerFooter equal to --md-doc-text-muted.
const EXPORT_THEME_COLORS: Record<Theme, { canvas: string; headerFooter: string; page: string }> = {
  dark: { canvas: '#101612', headerFooter: '#a0afa3', page: '#18221c' },
  light: { canvas: '#f7f5f0', headerFooter: '#6b6560', page: '#ffffff' },
}
const MAX_HEADER_TITLE_LENGTH = 100

export async function buildExportHtml(options: BuildMarkdownDocumentHtmlOptions): Promise<string> {
  const theme = options.theme ?? 'light'
  const hasMath = options.bodyHtml.includes('<span class="katex"')

  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="utf-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1" />',
    `  <title>${escapeHtml(options.title)}</title>`,
    '  <style>',
    '    html, body { margin: 0; padding: 0; }',
    createCanvasCss(theme),
    '    body { padding: 40px 24px 56px; }',
    '    .markdown-export-page { min-height: 100vh; }',
    '    .markdown-export-frame {',
    '      max-width: 880px;',
    '      margin: 0 auto;',
    '      background: var(--md-doc-bg);',
    '      border: 1px solid var(--md-doc-border);',
    '      border-radius: 18px;',
    '      box-shadow: 0 18px 40px rgba(26, 24, 20, 0.08);',
    '      padding: 48px 56px;',
    '    }',
    `    ${options.pageRule ?? formatPageRule(['margin: 14mm 12mm;', ...createPageBackground(theme)])}`,
    '    @media print {',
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
    ...(hasMath ? [(await import('./mathExportCss')).mathExportCss] : []),
    '  </style>',
    '</head>',
    '<body>',
    '  <main class="markdown-export-page">',
    `    <article class="markdown-export-frame markdown-document markdown-document-theme--${theme}">`,
    options.bodyHtml,
    '    </article>',
    '  </main>',
    '</body>',
    '</html>',
  ].join('\n')
}

/** Colors the area around the document on screen, and the rest of the last page in print. */
export function createCanvasCss(theme: Theme): string {
  const { canvas, page } = EXPORT_THEME_COLORS[theme]
  return [
    `:root { color-scheme: ${theme}; }`,
    // Browsers leave out backgrounds in print by default.
    `html, body { background: ${canvas}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }`,
    `@media print { html, body { background: ${page}; } }`,
  ].join('\n')
}

/** The browser default sets no size or margin, so the user's print dialog controls the page. */
export function createPageRule({ pageSetup, presentation, title }: PageRuleOptions): string {
  const hasSpace = hasHeaderFooterSpace(pageSetup)
  const style = `color: ${EXPORT_THEME_COLORS[presentation.theme].headerFooter}; font: 9pt 'DM Sans', 'Segoe UI', sans-serif;`
  const declarations = [
    ...createPageSize(pageSetup),
    ...createPageBackground(presentation.theme),
    ...(hasSpace && presentation.hasTitleHeader
      ? [`@top-center { content: ${createHeaderContent(title)}; ${style} }`]
      : []),
    ...(hasSpace && presentation.hasPageNumbers
      ? [`@bottom-center { content: "Page " counter(page) " of " counter(pages); ${style} }`]
      : []),
  ]

  return declarations.length > 0 ? formatPageRule(declarations) : ''
}

/** The same page as `createPageRule`, for a desktop shell that draws it without the CSS rule. */
export function createPdfPage({ pageSetup, presentation, title }: PageRuleOptions): DesktopPdfPage {
  const { headerFooter, page } = EXPORT_THEME_COLORS[presentation.theme]
  const hasSpace = hasHeaderFooterSpace(pageSetup)
  const [shortSide, longSide] = pageSetup.paperSize === 'a4' ? [210, 297] : [215.9, 279.4]
  const isLandscape = pageSetup.orientation === 'landscape'

  return {
    backgroundColor: page,
    hasPageNumbers: hasSpace && presentation.hasPageNumbers,
    headerFooterColor: headerFooter,
    headerTitle: hasSpace && presentation.hasTitleHeader ? shortenHeaderTitle(title) : null,
    heightMm: isLandscape ? shortSide : longSide,
    marginHorizontalMm: pageSetup.marginHorizontalMm,
    marginVerticalMm: pageSetup.marginVerticalMm,
    widthMm: isLandscape ? longSide : shortSide,
  }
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

export async function prepareMarkdownRenderers(
  needs: RequestedRendererNeeds,
): Promise<RendererLoadResult> {
  if (!needs.needsHighlight && !needs.needsMath) {
    return { failures: [], loadedAny: false }
  }

  const loads = await loadRequestedRenderers(needs)
  const failures: MarkdownRendererFailure[] = []
  if (loads.highlight?.status === 'rejected') {
    failures.push({ kind: 'highlight', reason: loads.highlight.reason })
  }
  if (loads.math?.status === 'rejected') {
    failures.push({ kind: 'math', reason: loads.math.reason })
  }
  const loadedAny = loads.highlight?.status === 'fulfilled' || loads.math?.status === 'fulfilled'
  return { failures, loadedAny }
}

export async function renderExport(
  input: RenderedMarkdownExportInput,
): Promise<RenderedMarkdownExport> {
  let rendered = renderMarkdownWithSourceMap(input.content)
  const { failures, loadedAny } = await prepareMarkdownRenderers(rendered)
  const failure = failures[0]
  if (failure) throw failure.reason
  if (loadedAny) rendered = renderMarkdownWithSourceMap(input.content)
  const sanitizedHtml = sanitizeRenderedMarkdownExportHtml(rendered.html)
  const parser = new DOMParser()
  const documentNode = parser.parseFromString(`<div>${sanitizedHtml}</div>`, 'text/html')
  const container = documentNode.body.firstElementChild

  if (!(container instanceof HTMLElement)) {
    return {
      bodyHtml: '',
      diagnostics: [],
      hasContentsHeadings: false,
      title: input.title,
    }
  }

  stripRenderedMarkdownSourceAttributes(container)
  const headings = findContentsHeadings(container)
  if (input.hasTableOfContents && headings.length > 0) prependTableOfContents(container, headings)
  const diagnostics: RenderedMarkdownDiagnostic[] = [
    ...rendered.mathErrors.map((message) => ({
      code: 'math-render-failed' as const,
      message,
      severity: 'warning' as const,
    })),
    ...(await renderMermaidBlocks(container, input.theme)),
  ]

  return {
    bodyHtml: container.innerHTML,
    diagnostics,
    hasContentsHeadings: headings.length > 0,
    title: input.title,
  }
}

const diagramCache = new Map<string, Promise<SVGSVGElement>>()
const maxCachedDiagrams = 32
const latestRequest = new WeakMap<HTMLElement, symbol>()
let renderQueue = Promise.resolve()
type MermaidRuntime = {
  mermaid: (typeof import('mermaid'))['default']
  ready: Promise<void>
}
let mermaidRuntime: Promise<MermaidRuntime> | undefined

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
    needsHighlight: rendered.needsHighlight,
    needsMath: rendered.needsMath,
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

/** Escapes the title for a CSS string. It must not end the string or the style element. */
function createHeaderContent(title: string): string {
  const escaped = Array.from(shortenHeaderTitle(title), (character) =>
    /[a-z\d ]/i.test(character) ? character : `\\${character.codePointAt(0)?.toString(16)} `,
  )
  return `"${escaped.join('')}"`
}

function createMermaidId(index: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `markdown-export-${index}-${crypto.randomUUID()}`
  }

  return `markdown-export-${index}-${Math.random().toString(36).slice(2, 10)}`
}

/** The body background does not reach the page margins. White paper needs no rule. */
function createPageBackground(theme: Theme): string[] {
  return theme === 'dark'
    ? [`background: ${EXPORT_THEME_COLORS.dark.page};`, 'print-color-adjust: exact;']
    : []
}

function createPageSize(pageSetup: ExportPageSetup): string[] {
  if (pageSetup.paperSize === 'browser-default') return []

  const paperSize = pageSetup.paperSize === 'a4' ? 'A4' : 'Letter'
  return [
    `size: ${paperSize} ${pageSetup.orientation};`,
    `margin: ${pageSetup.marginVerticalMm}mm ${pageSetup.marginHorizontalMm}mm;`,
  ]
}

function diagramTemplate(
  code: string,
  theme: Theme,
  index: number,
  retained: ReadonlyMap<string, Promise<SVGSVGElement>>,
): Promise<SVGSVGElement> {
  const config = {
    fontFamily: 'DM Sans, sans-serif',
    // Other SVG viewers may not support CSS variables and relative colors.
    output: { cssVariables: false },
    securityLevel: 'strict',
    startOnLoad: false,
    suppressErrorRendering: true,
    theme: theme === 'dark' ? 'classic-dark' : 'neutral',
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

function formatPageRule(declarations: string[]): string {
  return `@page { ${declarations.join(' ')} }`
}

// Mermaid is large and most documents have no diagram. Load it only for a document that does.
function loadMermaid(): Promise<MermaidRuntime> {
  mermaidRuntime ??= Promise.all([import('mermaid'), import('@mermaid-js/plugin-math')])
    .then(([mermaidModule, mathModule]) => {
      const mermaid = mermaidModule.default
      return {
        mermaid,
        // The math plugin loads its math renderer only for a diagram that contains math.
        ready: mermaid.registerPlugins([mathModule.math]),
      }
    })
    .catch((error: unknown) => {
      mermaidRuntime = undefined
      throw error
    })
  return mermaidRuntime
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
  config: InitializeConfig,
  index: number,
): Promise<SVGSVGElement> {
  const { mermaid, ready } = await loadMermaid()
  await ready
  mermaid.initialize(config)
  const { svg } = await mermaid.render(createMermaidId(index), code)
  const fragment = DOMPurify.sanitize(svg, {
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

function shortenHeaderTitle(title: string): string {
  const characters = Array.from(title)
  return characters.length > MAX_HEADER_TITLE_LENGTH
    ? `${characters.slice(0, MAX_HEADER_TITLE_LENGTH - 1).join('')}…`
    : title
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
