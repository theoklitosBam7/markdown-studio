import type { DeepReadonly, Ref, ShallowRef } from 'vue'

import { computed, readonly, shallowRef } from 'vue'
import { useRouter } from 'vue-router'

import { useDesktop } from '@/composables/useDesktop'
import { revokeObjectUrlLater } from '@/utils/objectUrl'

import type { ExportFormat, ExportPageSetup, ExportSession } from '../types/exportSettings'

import {
  buildExportHtml,
  createPageRule,
  getDefaultTitle,
  getSuggestedFileName,
  renderExport,
  resolveDesktopAssetUrls,
} from '../rendered-document'
import { parseExportPageSetup } from '../types/exportSettings'
import { type ExportPreferences, useExportPreferences } from './useExportPreferences'

interface PreparedExport {
  bodyHtml: string
  currentPath: null | string
  defaultTitle: string
  suggestedPath: string
}

interface PrintJob {
  bodyHtml: string
  pageSetup: ExportPageSetup
  title: string
}

interface StoredPrintJob {
  bodyHtml?: unknown
  jobId?: unknown
  pageSetup?: unknown
  title?: unknown
  type?: unknown
}

interface UseDocumentExportOptions {
  content: DeepReadonly<ShallowRef<string>>
  currentPath: DeepReadonly<Ref<null | string>>
  displayName: DeepReadonly<Ref<string>>
  isMobile: DeepReadonly<Ref<boolean>>
}

interface UseDocumentExportReturn {
  cancel: () => void
  canExportPdf: Readonly<Ref<boolean>>
  confirm: () => Promise<void>
  open: (format: ExportFormat) => Promise<void>
  pdfExportUnavailableReason: Readonly<Ref<string>>
  preferences: ExportPreferences
  reset: () => void
  session: Readonly<ShallowRef<ExportSession | null>>
  setTitle: (title: string) => void
}

const PRINT_JOB_KEY = 'markdown-studio:print-export:'
const PRINT_JOB_WINDOW_NAME_PREFIX = 'markdown-studio:print-export-window:'
const MOBILE_PDF_EXPORT_UNAVAILABLE_REASON =
  "PDF export isn't available on mobile or installed PWAs yet. Use Export as HTML instead."

interface PdfExportSupportInput {
  isDesktop: boolean
  isMobile: boolean
}

export function cleanupPrintJob(jobId: string): void {
  if (typeof window === 'undefined') {
    return
  }

  window.localStorage.removeItem(getPrintJobStorageKey(jobId))
}

export function getPdfExportSupport(input: PdfExportSupportInput): {
  isSupported: boolean
  unavailableReason: string
} {
  if (input.isDesktop) {
    return {
      isSupported: true,
      unavailableReason: '',
    }
  }

  if (input.isMobile) {
    return {
      isSupported: false,
      unavailableReason: MOBILE_PDF_EXPORT_UNAVAILABLE_REASON,
    }
  }

  return {
    isSupported: true,
    unavailableReason: '',
  }
}

export function readPrintJob(jobId: string): null | PrintJob {
  if (typeof window === 'undefined') {
    return null
  }

  const raw = window.localStorage.getItem(getPrintJobStorageKey(jobId))
  if (!raw) {
    return null
  }

  try {
    return parsePrintJob(JSON.parse(raw) as StoredPrintJob)
  } catch {
    return null
  }
}

export function readPrintJobFromWindowName(jobId: string): null | PrintJob {
  if (typeof window === 'undefined' || typeof window.name !== 'string' || !window.name) {
    return null
  }

  try {
    const parsed = JSON.parse(window.name) as StoredPrintJob
    if (parsed.type !== PRINT_JOB_WINDOW_NAME_PREFIX || parsed.jobId !== jobId) return null

    const job = parsePrintJob(parsed)
    if (job) window.name = ''
    return job
  } catch {
    return null
  }
}

export function useDocumentExport(options: UseDocumentExportOptions): UseDocumentExportReturn {
  const desktop = useDesktop()
  const router = useRouter()

  const { reset: resetPreferences, ...preferences } = useExportPreferences(
    desktop.value.isDesktop ? 'desktop' : 'web',
  )
  const session = shallowRef<ExportSession | null>(null)
  let prepared: null | PreparedExport = null

  const pdfExportSupport = computed(() =>
    getPdfExportSupport({
      isDesktop: desktop.value.isDesktop,
      isMobile: options.isMobile.value,
    }),
  )
  const canExportPdf = computed(
    () => typeof window !== 'undefined' && pdfExportSupport.value.isSupported,
  )
  const pdfExportUnavailableReason = computed(() => pdfExportSupport.value.unavailableReason)

  async function open(format: ExportFormat): Promise<void> {
    // The desktop menu stays active behind the dialog, and a new session would discard the title.
    if (session.value) return
    if (format === 'pdf' && !canExportPdf.value) {
      throw new Error(pdfExportUnavailableReason.value || 'PDF export is not available.')
    }

    const documentPath = options.currentPath.value ?? options.displayName.value
    // The dialog exports this snapshot, even when a menu command opens another document.
    const preparing: PreparedExport = {
      bodyHtml: '',
      currentPath: options.currentPath.value,
      defaultTitle: getDefaultTitle(documentPath),
      suggestedPath: getSuggestedFileName(documentPath, format),
    }
    prepared = preparing
    session.value = {
      diagnostics: [],
      errorMessage: null,
      format,
      status: 'preparing',
      title: preparing.defaultTitle,
    }

    try {
      const rendered = await renderExport({
        content: options.content.value,
        title: preparing.defaultTitle,
      })
      if (prepared !== preparing) return
      preparing.bodyHtml = rendered.bodyHtml
      updateSession({ diagnostics: rendered.diagnostics, status: 'ready' })
    } catch (error) {
      if (prepared !== preparing) return
      updateSession({
        errorMessage: `Could not prepare the document. ${getErrorMessage(error)}`,
        status: 'failed',
      })
    }
  }

  function cancel(): void {
    if (session.value?.status === 'exporting') return
    prepared = null
    session.value = null
  }

  async function confirm(): Promise<void> {
    const current = session.value
    if (!prepared || current?.status !== 'ready') return

    updateSession({ errorMessage: null, status: 'exporting' })
    try {
      const title = current.title.trim() || prepared.defaultTitle
      const isExported =
        current.format === 'html'
          ? await exportHtml(prepared, title)
          : await exportPdf(prepared, title)
      if (!isExported) {
        updateSession({ status: 'ready' })
        return
      }
      prepared = null
      session.value = null
    } catch (error) {
      updateSession({ errorMessage: getErrorMessage(error), status: 'ready' })
    }
  }

  function reset(): void {
    resetPreferences()
    if (prepared) updateSession({ title: prepared.defaultTitle })
  }

  return {
    cancel,
    canExportPdf,
    confirm,
    open,
    pdfExportUnavailableReason,
    preferences,
    reset,
    session: readonly(session),
    setTitle: (title) => updateSession({ title }),
  }

  async function exportHtml(source: PreparedExport, title: string): Promise<boolean> {
    const documentHtml = buildExportHtml({ bodyHtml: source.bodyHtml, title })

    if (desktop.value.isDesktop) {
      const result = await desktop.value.exports.exportHtml({
        documentHtml,
        documentTitle: title,
        suggestedPath: source.suggestedPath,
      })
      return result !== null
    }

    downloadFile(documentHtml, source.suggestedPath, 'text/html;charset=utf-8')
    return true
  }

  async function exportPdf(source: PreparedExport, title: string): Promise<boolean> {
    const pageSetup = preferences.pageSetup.value

    if (desktop.value.isDesktop) {
      const documentHtml = buildExportHtml({
        bodyHtml: source.bodyHtml,
        pageRule: createPageRule(pageSetup),
        title,
      })
      const result = await desktop.value.exports.exportPdf({
        documentHtml: source.currentPath
          ? resolveDesktopAssetUrls(documentHtml, source.currentPath)
          : documentHtml,
        documentTitle: title,
        suggestedPath: source.suggestedPath,
      })
      return result !== null
    }

    openPrintWindow({ bodyHtml: source.bodyHtml, pageSetup, title })
    return true
  }

  // Browsers block a pop-up that opens after an await, so this stays synchronous from the click.
  function openPrintWindow(job: PrintJob): void {
    const printJobId = createPrintJobId()
    persistPrintJob(printJobId, job)

    const target = router.resolve({
      name: 'print-export',
      query: { job: printJobId },
    })

    const printWindow = window.open('', '_blank')
    if (printWindow === null) {
      cleanupPrintJob(printJobId)
      throw new Error(
        'The print window could not be opened. Allow pop-ups for this site, then try again.',
      )
    }

    printWindow.name = JSON.stringify({
      ...job,
      jobId: printJobId,
      type: PRINT_JOB_WINDOW_NAME_PREFIX,
    })
    printWindow.location.href = target.href
  }

  function updateSession(patch: Partial<ExportSession>): void {
    if (session.value) session.value = { ...session.value, ...patch }
  }
}

function createPrintJobId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }

  return Math.random().toString(36).slice(2, 10)
}

function downloadFile(content: string, fileName: string, mimeType: string): void {
  const anchor = document.createElement('a')
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }))

  anchor.href = url
  anchor.download = fileName
  anchor.style.display = 'none'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  revokeObjectUrlLater(url)
}

function getErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  // Electron adds its channel name to an error from the main process.
  return message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
}

function getPrintJobStorageKey(jobId: string): string {
  return `${PRINT_JOB_KEY}${jobId}`
}

function parsePrintJob(stored: StoredPrintJob): null | PrintJob {
  const { bodyHtml, pageSetup, title } = stored
  if (typeof bodyHtml !== 'string' || typeof title !== 'string') return null

  return { bodyHtml, pageSetup: parseExportPageSetup(pageSetup, 'web'), title }
}

function persistPrintJob(jobId: string, payload: PrintJob): void {
  const key = getPrintJobStorageKey(jobId)
  const value = JSON.stringify(payload)

  try {
    window.localStorage.setItem(key, value)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'QuotaExceededError') {
      try {
        for (let i = window.localStorage.length - 1; i >= 0; i--) {
          const storageKey = window.localStorage.key(i)
          if (storageKey?.startsWith(PRINT_JOB_KEY)) {
            window.localStorage.removeItem(storageKey)
          }
        }
        window.localStorage.setItem(key, value)
      } catch {
        throw new Error('Unable to persist print job: storage quota exceeded.')
      }
    } else {
      throw error
    }
  }
}
