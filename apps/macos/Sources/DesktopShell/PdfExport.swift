import AppKit
import DesktopCore
import PDFKit
import WebKit

/// Prints a document to PDF in a hidden web view that runs no scripts.
@MainActor final class PdfExport: NSObject, WKNavigationDelegate {
  private let html: String
  private let page: PdfPage
  private let web: WKWebView
  /// WebKit prints only a view that is in a window.
  private let window: NSWindow
  private var loading: CheckedContinuation<Void, any Error>?
  private var printing: CheckedContinuation<Bool, Never>?

  init(html: String, page: PdfPage, desktop: Desktop) {
    self.html = html
    self.page = page
    let configuration = WKWebViewConfiguration()
    configuration.defaultWebpagePreferences.allowsContentJavaScript = false
    configuration.websiteDataStore = .nonPersistent()
    configuration.setURLSchemeHandler(
      AssetLoader(desktop: desktop), forURLScheme: AssetScheme.document)
    let frame = NSRect(origin: .zero, size: page.paperSize)
    web = WKWebView(frame: frame, configuration: configuration)
    window = NSWindow(contentRect: frame, styleMask: [], backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    window.contentView = web
    super.init()
    web.navigationDelegate = self
  }

  func run() async throws -> Data {
    try await withCheckedThrowingContinuation {
      loading = $0
      web.loadHTMLString(html + wholePointMargins, baseURL: nil)
    }
    // The page can finish before the embedded fonts of its formulas are ready.
    _ = try await web.callAsyncJavaScript(
      "await document.fonts.ready", contentWorld: .defaultClient)
    return try decorate(await printPages())
  }

  /// WebKit cuts off the part of a point at the right of the text area, and a border there with it.
  /// This moves each side margin by less than half a point, so that the area has a whole width.
  private var wholePointMargins: String {
    let paperWidth = page.paperSize.width.rounded()
    let textWidth = (paperWidth - 2 * points(page.marginHorizontalMm)).rounded(.down)
    let margin = (paperWidth - textWidth) / 2
    return "<style>@page { margin-left: \(margin)pt; margin-right: \(margin)pt }</style>"
  }

  private func printPages() async throws -> Data {
    let file = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).pdf")
    defer { try? FileManager.default.removeItem(at: file) }

    // WebKit applies the margins of the `@page` rule, so the printer must not add its own.
    let info = NSPrintInfo(dictionary: [.jobSavingURL: file])
    info.jobDisposition = .save
    info.paperSize = page.paperSize
    info.orientation = page.widthMm > page.heightMm ? .landscape : .portrait
    info.topMargin = 0
    info.bottomMargin = 0
    info.leftMargin = 0
    info.rightMargin = 0

    let operation = web.printOperation(with: info)
    operation.showsPrintPanel = false
    operation.showsProgressPanel = false
    operation.view?.frame = NSRect(origin: .zero, size: page.paperSize)
    let isPrinted = await withCheckedContinuation {
      printing = $0
      operation.runModal(
        for: window, delegate: self, didRun: #selector(didPrint(_:success:contextInfo:)),
        contextInfo: nil)
    }
    guard isPrinted else { throw CocoaError(.fileWriteUnknown) }
    return try Data(contentsOf: file)
  }

  @objc nonisolated private func didPrint(
    _ operation: NSPrintOperation, success: Bool, contextInfo: UnsafeMutableRawPointer?
  ) {
    Task { @MainActor in
      printing?.resume(returning: success)
      printing = nil
    }
  }

  /// WebKit prints neither the margin boxes of the `@page` rule nor a background in the margins.
  private func decorate(_ data: Data) throws -> Data {
    let decoration = PageDecoration(page: page)
    guard let pdf = PDFDocument(data: data) else { throw CocoaError(.fileReadCorruptFile) }
    return try withExtendedLifetime(decoration) {
      pdf.delegate = decoration
      guard let decorated = pdf.dataRepresentation() else { throw CocoaError(.fileWriteUnknown) }
      return decorated
    }
  }

  // MARK: Loading

  private func finishLoading(_ result: Result<Void, any Error>) {
    loading?.resume(with: result)
    loading = nil
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    finishLoading(.success(()))
  }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: any Error)
  {
    finishLoading(.failure(error))
  }

  func webView(
    _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
    withError error: any Error
  ) {
    finishLoading(.failure(error))
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    finishLoading(.failure(WKError(.webContentProcessTerminated)))
  }

  /// The document stays in its blank page, as an HTML Preview stays in its frame.
  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async
    -> WKNavigationActionPolicy
  {
    guard let url = action.request.url else { return .cancel }
    return decideNavigation(to: url, in: .child) == .allow ? .allow : .cancel
  }
}

private final class PageDecoration: NSObject, PDFDocumentDelegate {
  let page: PdfPage

  init(page: PdfPage) { self.page = page }

  func classForPage() -> AnyClass { DecoratedPage.self }
}

private final class DecoratedPage: PDFPage {
  override func draw(with box: PDFDisplayBox, to context: CGContext) {
    guard let document, let page = (document.delegate as? PageDecoration)?.page else {
      return super.draw(with: box, to: context)
    }
    let paper = bounds(for: box)
    context.setFillColor(NSColor(hex: page.backgroundColor).cgColor)
    context.fill(paper)
    super.draw(with: box, to: context)

    NSGraphicsContext.saveGraphicsState()
    defer { NSGraphicsContext.restoreGraphicsState() }
    NSGraphicsContext.current = NSGraphicsContext(cgContext: context, flipped: false)
    let margin = points(page.marginVerticalMm)
    if let title = page.headerTitle {
      draw(title, in: paper, centeredAt: paper.maxY - margin / 2, page)
    }
    if page.hasPageNumbers {
      let number = "Page \(document.index(for: self) + 1) of \(document.pageCount)"
      draw(number, in: paper, centeredAt: paper.minY + margin / 2, page)
    }
  }

  private func draw(_ text: String, in paper: NSRect, centeredAt y: CGFloat, _ page: PdfPage) {
    let style = NSMutableParagraphStyle()
    style.alignment = .center
    style.lineBreakMode = .byTruncatingTail
    let line = NSAttributedString(
      string: text,
      attributes: [
        .font: NSFont.systemFont(ofSize: 9),
        .foregroundColor: NSColor(hex: page.headerFooterColor), .paragraphStyle: style,
      ])
    let height = line.size().height
    line.draw(
      in: NSRect(x: paper.minX, y: y - height / 2, width: paper.width, height: height)
        .insetBy(dx: points(page.marginHorizontalMm), dy: 0))
  }
}

extension PdfPage {
  fileprivate var paperSize: NSSize { NSSize(width: points(widthMm), height: points(heightMm)) }
}

private func points(_ millimeters: Double) -> Double { millimeters * 72 / 25.4 }

extension NSColor {
  /// A color such as `#f7f5f0`.
  convenience init(hex: String) {
    let value = Int(hex.dropFirst(), radix: 16) ?? 0
    self.init(
      srgbRed: Double(value >> 16 & 255) / 255, green: Double(value >> 8 & 255) / 255,
      blue: Double(value & 255) / 255, alpha: 1)
  }
}
