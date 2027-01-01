import Foundation

/// Saves an image beside its Markdown Document, under a name that no other image has.
func saveImage(_ data: Data, documentPath: String, filename: String) throws -> [String: Any] {
  let folder = parentFolder(documentPath) + "/.markdown-studio/assets"
  try FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true)

  let name = (filename as NSString).deletingPathExtension.lowercased()
    .split { !("a"..."z").contains($0) && !("0"..."9").contains($0) }
    .joined(separator: "-")
  let base = name.isEmpty ? "image" : name

  for number in 0... {
    let candidate = "\(base)\(number == 0 ? "" : "-\(number)").\(fileExtension(filename))"
    do {
      try data.write(to: URL(filePath: "\(folder)/\(candidate)"), options: .withoutOverwriting)
      return ["filename": candidate, "relativePath": "./.markdown-studio/assets/\(candidate)"]
    } catch CocoaError.fileWriteFileExists {}
  }
  fatalError("The numbers do not end.")
}
