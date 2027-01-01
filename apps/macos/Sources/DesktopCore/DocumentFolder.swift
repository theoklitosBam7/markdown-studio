import CryptoKit
import Foundation

public let htmlExtensions = ["html", "htm"]
public let markdownExtensions = ["md", "markdown", "mdown", "txt"]

/// A directory that the user opened to browse its documents.
struct DocumentFolder {
  /// Comes from the path, so the page holds nothing that reads outside the folders that are open.
  let id: String
  let path: String

  init(path: String) {
    self.path = path
    let digest = Insecure.SHA1.hash(data: Data(path.utf8))
    id = String(digest.map { String(format: "%02x", $0) }.joined().prefix(16))
  }

  var json: [String: Any] {
    ["id": id, "name": (path as NSString).lastPathComponent, "path": path]
  }

  /// The real path, or nil when it does not exist or a link leads out of the folder.
  func resolve(_ relativePath: String) -> String? {
    guard let root = realPath(path), let requested = realPath("\(path)/\(relativePath)"),
      requested == root || isInside(root, requested)
    else { return nil }
    return requested
  }

  /// The folders and documents directly inside a path, or nil when it is not readable.
  func list(_ relativePath: String) -> [[String: Any]]? {
    guard let directory = resolve(relativePath),
      let names = try? FileManager.default.contentsOfDirectory(atPath: directory)
    else { return nil }

    return
      names
      .compactMap { name in Entry(name: name, path: "\(directory)/\(name)") }
      .sorted()
      .map {
        [
          "kind": $0.isFolder ? "folder" : "file", "name": $0.name,
          "relativePath": relativePath == "." ? $0.name : "\(relativePath)/\($0.name)",
        ]
      }
  }
}

private struct Entry: Comparable {
  let isFolder: Bool
  let name: String

  /// A link shows as its target. The check of the real path runs when the user opens it.
  init?(name: String, path: String) {
    var info = stat()
    guard !name.hasPrefix("."), stat(path, &info) == 0 else { return nil }
    let kind = info.st_mode & S_IFMT
    isFolder = kind == S_IFDIR
    self.name = name
    let isDocument =
      kind == S_IFREG
      && (htmlExtensions + markdownExtensions).contains(fileExtension(name))
    guard isDocument || (isFolder && name != "node_modules") else { return nil }
  }

  static func < (left: Entry, right: Entry) -> Bool {
    if left.isFolder != right.isFolder { return left.isFolder }
    return left.name.compare(
      right.name, options: [.caseInsensitive, .diacriticInsensitive], locale: .current)
      == .orderedAscending
  }
}
