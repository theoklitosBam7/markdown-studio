import type { Theme } from '@/types/editor'

import type { RenderedMarkdownDiagnostic } from '../rendered-document'

export type ExportFormat = 'html' | 'pdf'
export type ExportOrientation = 'landscape' | 'portrait'
export interface ExportPageSetup {
  readonly marginHorizontalMm: number
  readonly marginVerticalMm: number
  readonly orientation: ExportOrientation
  readonly paperSize: ExportPaperSize
}
export type ExportPaperSize = 'a4' | 'browser-default' | 'letter'
/** What the exported document looks like and contains, apart from its Page Setup. */
export interface ExportPresentation {
  readonly hasPageNumbers: boolean
  readonly hasTableOfContents: boolean
  readonly hasTitleHeader: boolean
  readonly theme: Theme
}
export type ExportRuntime = 'desktop' | 'web'
/** One open Export settings dialog, from the Export command to the output or Cancel. */
export interface ExportSession {
  readonly diagnostics: readonly RenderedMarkdownDiagnostic[]
  readonly errorMessage: null | string
  readonly format: ExportFormat
  readonly hasContentsHeadings: boolean
  readonly status: 'exporting' | 'failed' | 'preparing' | 'ready'
  readonly title: string
}

export const EXPORT_MARGIN_LIMITS_MM = { max: 50, min: 0 } as const
/** A two-line header fits in this margin. Smaller margins clip the text or let it touch the page edge. */
export const MIN_HEADER_FOOTER_MARGIN_MM = 8

export const DEFAULT_EXPORT_PAGE_SETUP: Readonly<Record<ExportRuntime, ExportPageSetup>> = {
  desktop: {
    marginHorizontalMm: 12,
    marginVerticalMm: 14,
    orientation: 'portrait',
    paperSize: 'letter',
  },
  web: {
    marginHorizontalMm: 12,
    marginVerticalMm: 14,
    orientation: 'portrait',
    paperSize: 'browser-default',
  },
}

export const DEFAULT_EXPORT_PRESENTATION: ExportPresentation = {
  hasPageNumbers: false,
  hasTableOfContents: false,
  hasTitleHeader: false,
  theme: 'light',
}

/** The browser sets the margins for its default page, so their size is unknown here. */
export function hasHeaderFooterSpace(pageSetup: ExportPageSetup): boolean {
  return (
    pageSetup.paperSize === 'browser-default' ||
    pageSetup.marginVerticalMm >= MIN_HEADER_FOOTER_MARGIN_MM
  )
}

export function isValidExportMargin(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= EXPORT_MARGIN_LIMITS_MM.min &&
    value <= EXPORT_MARGIN_LIMITS_MM.max
  )
}

/** Reads an untrusted stored page setup. Each invalid field gets the runtime's default. */
export function parseExportPageSetup(value: unknown, runtime: ExportRuntime): ExportPageSetup {
  const defaults = DEFAULT_EXPORT_PAGE_SETUP[runtime]
  if (typeof value !== 'object' || value === null) return defaults

  const { marginHorizontalMm, marginVerticalMm, orientation, paperSize } = value as Record<
    string,
    unknown
  >

  return {
    marginHorizontalMm: isValidExportMargin(marginHorizontalMm)
      ? marginHorizontalMm
      : defaults.marginHorizontalMm,
    marginVerticalMm: isValidExportMargin(marginVerticalMm)
      ? marginVerticalMm
      : defaults.marginVerticalMm,
    orientation:
      orientation === 'landscape' || orientation === 'portrait'
        ? orientation
        : defaults.orientation,
    paperSize: paperSize === 'a4' || paperSize === 'letter' ? paperSize : defaults.paperSize,
  }
}

/** Reads an untrusted stored presentation. Each invalid field gets its default. */
export function parseExportPresentation(value: unknown): ExportPresentation {
  if (typeof value !== 'object' || value === null) return DEFAULT_EXPORT_PRESENTATION

  const { hasPageNumbers, hasTableOfContents, hasTitleHeader, theme } = value as Record<
    string,
    unknown
  >

  // The switches are off by default, so any value other than true gives the default.
  return {
    hasPageNumbers: hasPageNumbers === true,
    hasTableOfContents: hasTableOfContents === true,
    hasTitleHeader: hasTitleHeader === true,
    theme: theme === 'dark' ? 'dark' : 'light',
  }
}
