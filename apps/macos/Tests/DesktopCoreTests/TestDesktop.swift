import Foundation

@testable import DesktopCore

/// Real files in a temporary folder, with the dialogs replaced by fixed answers.
final class TestDesktop: Sendable {
  let folder: URL
  let host: FakeHost
  let desktop: Desktop
  private let ownsFolder: Bool

  convenience init() throws {
    let folder = FileManager.default.temporaryDirectory
      .appending(path: "markdown-studio-\(UUID().uuidString)", directoryHint: .isDirectory)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    // The temporary folder is behind a symbolic link, and the app answers with real paths.
    self.init(
      folder: URL(filePath: realPath(folder.path(percentEncoded: false))!), ownsFolder: true)
  }

  private init(folder: URL, ownsFolder: Bool) {
    self.folder = folder
    self.ownsFolder = ownsFolder
    host = FakeHost()
    desktop = Desktop(
      supportFolder: folder.appending(path: "support"), resourcesFolder: folder, host: host)
  }

  deinit {
    if ownsFolder { try? FileManager.default.removeItem(at: folder) }
  }

  /// The same files with a new app that has not opened anything yet.
  func restarted() -> TestDesktop { TestDesktop(folder: folder, ownsFolder: false) }

  @discardableResult
  func send(_ channel: String, _ payload: Any? = nil) async throws -> Any {
    var message: [String: Any] = ["channel": channel]
    message["payload"] = payload
    let reply = try await desktop.reply(to: JSONSerialization.data(withJSONObject: message))
    return try JSONSerialization.jsonObject(with: reply, options: .fragmentsAllowed)
  }

  func check(_ path: String, _ modifiedAt: Double) async throws -> [String: Any] {
    try await send(
      "documents:checkModification", ["modifiedAt": modifiedAt, "path": path]) as! [String: Any]
  }

  func saveDraft(path: String?, label: String = "notes.md") async throws {
    let document: [String: Any] = [
      "content": "edited", "label": label, "path": path ?? NSNull(), "savedContent": "",
    ]
    try await send("documents:saveWorkspaceDraft", ["activeDocument": document])
  }

  func path(_ name: String) -> String { folder.appending(path: name).path(percentEncoded: false) }

  func write(_ name: String, _ text: String) throws -> String {
    let file = folder.appending(path: name)
    try FileManager.default.createDirectory(
      at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
    try Data(text.utf8).write(to: file)
    return path(name)
  }

  func read(_ name: String) throws -> String {
    try String(contentsOf: folder.appending(path: name), encoding: .utf8)
  }

  func writeState(_ text: String) throws {
    _ = try write("support/document-state.json", text)
  }
}

actor FakeHost: DesktopHost {
  private(set) var openedLinks: [String] = []
  private(set) var suggestedPaths: [String] = []
  private var document: String?
  private var folder: String?
  private var savePath: String?

  func choose(document: String? = nil, folder: String? = nil, savePath: String? = nil) {
    self.document = document
    self.folder = folder
    self.savePath = savePath
  }

  func chooseDocument() -> String? { document }
  func chooseFolder() -> String? { folder }
  func chooseSavePath(_ kind: SaveKind, suggested: String) -> String? {
    suggestedPaths.append(suggested)
    return savePath
  }
  func makePdf(html: String, page: PdfPage) throws -> Data { Data("%PDF".utf8) }
  func openExternal(_ url: URL) { openedLinks.append(url.absoluteString) }
}
