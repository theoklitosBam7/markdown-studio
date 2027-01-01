import AppKit
import DesktopCore
import UniformTypeIdentifiers

/// Shows the system panels on the window.
@MainActor final class PanelHost: DesktopHost {
  weak var desktop: Desktop?
  weak var window: NSWindow?
  private weak var openPanel: NSOpenPanel?
  private let documentTypes = contentTypes(htmlExtensions + markdownExtensions)

  func chooseDocument() async -> String? {
    let panel = NSOpenPanel()
    panel.allowedContentTypes = documentTypes
    let filter = NSPopUpButton()
    filter.addItems(withTitles: ["Documents", "All Files"])
    filter.target = self
    filter.action = #selector(changeFilter)
    filter.sizeToFit()
    panel.accessoryView = filter
    panel.isAccessoryViewDisclosed = true
    openPanel = panel
    return await choose(panel)
  }

  /// An empty list of types lets the user choose each file.
  @objc private func changeFilter(_ filter: NSPopUpButton) {
    openPanel?.allowedContentTypes = filter.indexOfSelectedItem == 0 ? documentTypes : []
  }

  func chooseFolder() async -> String? {
    let panel = NSOpenPanel()
    panel.canChooseDirectories = true
    panel.canChooseFiles = false
    return await choose(panel)
  }

  func chooseSavePath(_ kind: SaveKind, suggested: String) async -> String? {
    let panel = NSSavePanel()
    let extensions =
      switch kind {
      case .html: ["html"]
      case .markdown: markdownExtensions
      case .pdf: ["pdf"]
      }
    panel.allowedContentTypes = contentTypes(extensions)
    panel.allowsOtherFileTypes = true
    panel.isExtensionHidden = false
    let file = URL(filePath: suggested)
    panel.nameFieldStringValue = file.lastPathComponent
    if suggested.hasPrefix("/") { panel.directoryURL = file.deletingLastPathComponent() }
    return await choose(panel)
  }

  func makePdf(html: String, page: PdfPage) async throws -> Data {
    guard let desktop else { throw CancellationError() }
    return try await PdfExport(html: html, page: page, desktop: desktop).run()
  }

  func openExternal(_ url: URL) {
    NSWorkspace.shared.open(url)
  }

  private func choose(_ panel: NSSavePanel) async -> String? {
    guard let window, await panel.beginSheetModal(for: window) == .OK else { return nil }
    return panel.url?.path(percentEncoded: false)
  }
}

private func contentTypes(_ extensions: [String]) -> [UTType] {
  extensions.compactMap { UTType(filenameExtension: $0) }
}
