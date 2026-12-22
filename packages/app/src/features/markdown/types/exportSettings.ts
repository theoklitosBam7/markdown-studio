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
export type ExportRuntime = 'desktop' | 'web'
/** One open Export settings dialog, from the Export command to the output or Cancel. */
export interface ExportSession {
  readonly diagnostics: readonly RenderedMarkdownDiagnostic[]
  readonly errorMessage: null | string
  readonly format: ExportFormat
  readonly status: 'exporting' | 'failed' | 'preparing' | 'ready'
  readonly title: string
}

export const EXPORT_MARGIN_LIMITS_MM = { max: 50, min: 0 } as const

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
