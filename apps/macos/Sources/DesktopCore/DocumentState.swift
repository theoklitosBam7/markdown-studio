import Foundation

/// What the app remembers between two starts. Version 0.17 and earlier used Electron and wrote the
/// same file and keys.
struct DocumentState {
  let file: URL
  private var values: [String: Any]

  init(file: URL) {
    self.file = file
    let data = try? Data(contentsOf: file)
    values = data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? [:]
  }

  var documentFolderPaths: [String] {
    get {
      guard let paths = values["documentFolderPaths"] as? [Any] else { return [] }
      return (try? paths.map { try path($0) }) ?? []
    }
    set { values["documentFolderPaths"] = newValue }
  }

  var lastOpenedPath: String? {
    get { values["lastOpenedPath"] as? String }
    set { values["lastOpenedPath"] = newValue }
  }

  /// The stored Workspace Draft, or nil when there is none that this version can read.
  var workspaceDraft: [String: Any]? {
    guard let draft = values["workspaceDraft"] as? [String: Any], draft["version"] as? Int == 1,
      let updatedAt = draft["updatedAt"] as? String,
      let document = try? DraftDocument(draft["activeDocument"])
    else { return nil }
    return ["activeDocument": document.json, "updatedAt": updatedAt, "version": 1]
  }

  mutating func setWorkspaceDraft(_ document: DraftDocument?) {
    values["workspaceDraft"] = document.map {
      [
        "activeDocument": $0.json,
        "updatedAt": Date.now.formatted(Date.ISO8601FormatStyle(includingFractionalSeconds: true)),
        "version": 1,
      ]
    }
  }

  func write() throws {
    try FileManager.default.createDirectory(
      at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
    try JSONSerialization.data(withJSONObject: values).write(to: file, options: .atomic)
  }
}
