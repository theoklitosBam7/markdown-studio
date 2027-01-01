import Foundation

/// The path without symbolic links, or nil when there is no such file.
func realPath(_ path: String) -> String? {
  guard let resolved = realpath(path, nil) else { return nil }
  defer { free(resolved) }
  return String(cString: resolved)
}

/// Joins a path without reading the disk, so `..` cannot hide where it leads.
func joinPath(_ folder: String, _ relativePath: String) -> String {
  let path = relativePath.hasPrefix("/") ? relativePath : "\(folder)/\(relativePath)"
  var parts: [Substring] = []
  for part in path.split(separator: "/") where part != "." {
    if part == ".." { _ = parts.popLast() } else { parts.append(part) }
  }
  return "/" + parts.joined(separator: "/")
}

func isInside(_ folder: String, _ path: String) -> Bool {
  path != folder && path.hasPrefix(folder.hasSuffix("/") ? folder : folder + "/")
}

func parentFolder(_ path: String) -> String { (path as NSString).deletingLastPathComponent }

func fileExtension(_ path: String) -> String { (path as NSString).pathExtension.lowercased() }
