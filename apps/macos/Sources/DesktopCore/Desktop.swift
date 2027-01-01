import Foundation
import OSLog

public enum SaveKind: Sendable { case html, markdown, pdf }

/// What only the window can do. Tests replace it with fixed answers.
public protocol DesktopHost: Sendable {
  func chooseDocument() async -> String?
  func chooseFolder() async -> String?
  func chooseSavePath(_ kind: SaveKind, suggested: String) async -> String?
  func makePdf(html: String, page: PdfPage) async throws -> Data
  func openExternal(_ url: URL) async
}

/// Answers the messages of the page. It owns all access to files, and it runs apart from the
/// window, so a slow disk does not stop the typing.
public actor Desktop {
  private let host: any DesktopHost
  private let resourcesFolder: URL
  private let stateFile: URL
  /// The documents that the user chose. The page can send any path, so it can check only these.
  private var authorizedPaths: Set<String> = []
  private var folders: [DocumentFolder] = []
  /// The folder that each active HTML Preview can read.
  var grants: [String: String] = [:]
  let rendererFolder: String

  public init(supportFolder: URL, resourcesFolder: URL, host: any DesktopHost) {
    self.host = host
    self.resourcesFolder = resourcesFolder
    stateFile = supportFolder.appending(path: "document-state.json")
    rendererFolder = resourcesFolder.appending(path: "renderer").path(percentEncoded: false)
  }

  public func reply(to message: Data) async throws -> Data {
    let result = try await answer(DesktopRequest(message: message))
    return try JSONSerialization.data(
      withJSONObject: result ?? NSNull(), options: .fragmentsAllowed)
  }

  private func answer(_ request: DesktopRequest) async throws -> Any? {
    switch request {
    case .addFolder: return try await addFolder()
    case .checkModification(let path, let modifiedAt):
      return try checkModification(path, modifiedAt)
    case .clearLastOpened: updateState { $0.lastOpenedPath = nil }
    case .clearWorkspaceDraft: updateState { $0.setWorkspaceDraft(nil) }
    case .exportHtml(let html, let suggestedPath):
      return try await export(.html, "HTML", suggestedPath) { Data(html.utf8) }
    case .exportPdf(let html, let suggestedPath, let page):
      return try await export(.pdf, "PDF", suggestedPath) { [host] in
        try await host.makePdf(html: html, page: page)
      }
    case .isHomebrew:
      let marker = resourcesFolder.appending(path: ".homebrew-install")
      return FileManager.default.fileExists(atPath: marker.path(percentEncoded: false))
    case .listFolder(let input):
      guard let entries = folder(input.folderId)?.list(input.relativePath) else {
        return ["ok": false]
      }
      return ["entries": entries, "ok": true]
    case .openDocument: return try await openDocument()
    case .openExternal(let url): await host.openExternal(url)
    case .openFolderDocument(let input):
      guard let path = folder(input.folderId)?.resolve(input.relativePath),
        let document = readDocument(path)
      else { return nil }
      rememberOpened(path)
      return document
    case .releaseAssetGrant(let id): grants[id] = nil
    case .removeFolder(let id):
      guard folder(id) != nil else { return nil }
      folders.removeAll { $0.id == id }
      try writeFolders()
    case .requestAssetGrant(let documentPath):
      guard authorizedPaths.contains(documentPath) else {
        throw DesktopError("An asset grant is not authorized for this path.")
      }
      return try createGrant(documentPath)
    case .restoreFolders: return try restoreFolders()
    case .restoreLastOpened:
      guard let path = DocumentState(file: stateFile).lastOpenedPath else { return nil }
      guard let document = readDocument(path) else {
        updateState { $0.lastOpenedPath = nil }
        return nil
      }
      authorizedPaths.insert(path)
      return document
    case .restoreWorkspaceDraft:
      let state = DocumentState(file: stateFile)
      // The page wrote this path, so it counts only when it is also the last opened document.
      if let path = state.lastOpenedPath, path == state.workspaceDraft?.draftPath {
        authorizedPaths.insert(path)
      }
      return state.workspaceDraft
    case .save(let content, let path?):
      return try save(content, to: path)
    case .save(let content, nil):
      return try await saveAs(content, suggestedPath: nil)
    case .saveAs(let content, let suggestedPath):
      return try await saveAs(content, suggestedPath: suggestedPath)
    case .saveImage(let data, let documentPath, let filename):
      return try DesktopCore.saveImage(data, documentPath: documentPath, filename: filename)
    case .saveWorkspaceDraft(let document):
      // The page tells the user when a draft is not stored, so this error must reach it.
      var state = DocumentState(file: stateFile)
      state.setWorkspaceDraft(document)
      try state.write()
    }
    return nil
  }

  // MARK: Documents

  private func openDocument() async throws -> [String: Any]? {
    guard let path = await host.chooseDocument() else { return nil }
    guard let document = readDocument(path) else {
      throw DesktopError("Failed to read file: \(path)")
    }
    rememberOpened(path)
    return document
  }

  private func saveAs(_ content: String, suggestedPath: String?) async throws -> [String: Any]? {
    var suggested = suggestedPath ?? "Untitled.md"
    if !suggested.lowercased().hasSuffix(".md") { suggested += ".md" }
    guard let path = await host.chooseSavePath(.markdown, suggested: suggested) else { return nil }
    return try save(content, to: path)
  }

  private func save(_ content: String, to path: String) throws -> [String: Any] {
    do {
      // An atomic write would replace a symbolic link and lose the permissions of the file.
      try Data(content.utf8).write(to: URL(filePath: path))
    } catch {
      throw DesktopError("Failed to save file: \(path)")
    }
    rememberOpened(path)
    return ["path": path]
  }

  private func checkModification(_ path: String, _ modifiedAt: Double) throws -> [String: Any] {
    guard authorizedPaths.contains(path) else {
      throw DesktopError("Document modification check is not authorized for this path.")
    }
    guard let current = modificationTime(path) else { return ["status": "missing"] }
    if current == modifiedAt { return ["status": "unchanged"] }
    guard let document = readDocument(path) else { return ["status": "missing"] }
    return ["document": document, "status": "changed"]
  }

  private func rememberOpened(_ path: String) {
    authorizedPaths.insert(path)
    updateState {
      $0.lastOpenedPath = path
      $0.setWorkspaceDraft(nil)
    }
  }

  /// The document is already open or saved, so a problem with this file must not stop the user.
  private func updateState(_ change: (inout DocumentState) -> Void) {
    var state = DocumentState(file: stateFile)
    change(&state)
    do { try state.write() } catch {
      Logger.desktop.warning("Failed to write the document state: \(error)")
    }
  }

  private func export(
    _ kind: SaveKind, _ name: String, _ suggestedPath: String?, _ make: () async throws -> Data
  ) async throws -> [String: Any]? {
    let base = suggestedPath ?? "Untitled"
    let suggested = base.replacing(/\.[^.\/\\]+$/, with: "") + ".\(name.lowercased())"
    guard let path = await host.chooseSavePath(kind, suggested: suggested) else { return nil }
    do { try await make().write(to: URL(filePath: path)) } catch {
      Logger.desktop.error("Failed to export \(name): \(error)")
      throw DesktopError("Failed to export \(name): \(path)")
    }
    return ["path": path]
  }

  // MARK: Document Folders

  private func folder(_ id: String) -> DocumentFolder? { folders.first { $0.id == id } }

  private func addFolder() async throws -> [String: Any] {
    guard let chosen = await host.chooseFolder(), let path = realPath(chosen) else {
      return ["ok": false, "reason": "cancelled"]
    }
    let added = DocumentFolder(path: path)
    if folder(added.id) != nil { return ["ok": false, "reason": "duplicate"] }
    folders.append(added)
    try writeFolders()
    return ["folder": added.json, "ok": true]
  }

  private func restoreFolders() throws -> [String: Any] {
    let stored = DocumentState(file: stateFile).documentFolderPaths
    folders = stored.compactMap(realPath).map(DocumentFolder.init)
    let removedCount = stored.count - folders.count
    if removedCount > 0 { try writeFolders() }
    return ["folders": folders.map(\.json), "removedCount": removedCount]
  }

  private func writeFolders() throws {
    var state = DocumentState(file: stateFile)
    state.documentFolderPaths = folders.map(\.path)
    try state.write()
  }
}

extension Logger {
  static let desktop = Logger(subsystem: "com.markdownstudio.app", category: "desktop")
}

extension [String: Any] {
  fileprivate var draftPath: String? {
    (self["activeDocument"] as? [String: Any])?["path"] as? String
  }
}

func readDocument(_ path: String) -> [String: Any]? {
  guard let data = try? Data(contentsOf: URL(filePath: path)),
    let modifiedAt = modificationTime(path)
  else { return nil }
  // A file that is not UTF-8 still opens, with marks in place of the unknown bytes.
  return ["content": String(decoding: data, as: UTF8.self), "modifiedAt": modifiedAt, "path": path]
}

/// The time in milliseconds, as `mtimeMs` in Node gives it.
private func modificationTime(_ path: String) -> Double? {
  var info = stat()
  guard stat(path, &info) == 0 else { return nil }
  return Double(info.st_mtimespec.tv_sec) * 1000 + Double(info.st_mtimespec.tv_nsec) / 1_000_000
}
