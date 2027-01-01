import Foundation

/// An error that the page shows to the user.
public struct DesktopError: LocalizedError, Equatable {
  let message: String
  public init(_ message: String) { self.message = message }
  public var errorDescription: String? { message }
}

/// A checked message from the page. The channels are those of `packages/desktop-contract`.
enum DesktopRequest {
  case addFolder
  case checkModification(path: String, modifiedAt: Double)
  case clearLastOpened
  case clearWorkspaceDraft
  case exportHtml(html: String, suggestedPath: String?)
  case exportPdf(html: String, suggestedPath: String?, page: PdfPage)
  case isHomebrew
  case listFolder(FolderPath)
  case openDocument
  case openExternal(URL)
  case openFolderDocument(FolderPath)
  case releaseAssetGrant(id: String)
  case removeFolder(id: String)
  case requestAssetGrant(documentPath: String)
  case restoreFolders
  case restoreLastOpened
  case restoreWorkspaceDraft
  case save(content: String, path: String?)
  case saveAs(content: String, suggestedPath: String?)
  case saveImage(data: Data, documentPath: String, filename: String)
  case saveWorkspaceDraft(DraftDocument)

  init(message: Data) throws {
    let message = try JSONSerialization.jsonObject(with: message) as? [String: Any]
    let payload = message?["payload"]

    switch message?["channel"] as? String {
    case "documents:checkModification":
      let input = try object(payload, "Document check payload must be an object.")
      guard let modifiedAt = number(input["modifiedAt"]) else {
        throw DesktopError("A document modification time is required.")
      }
      self = .checkModification(path: try path(input["path"]), modifiedAt: modifiedAt)
    case "documents:clearLastOpened": self = .clearLastOpened
    case "documents:clearWorkspaceDraft": self = .clearWorkspaceDraft
    case "documents:open": self = .openDocument
    case "documents:openPath": self = .openFolderDocument(try FolderPath(payload))
    case "documents:restoreLastOpened": self = .restoreLastOpened
    case "documents:restoreWorkspaceDraft": self = .restoreWorkspaceDraft
    case "documents:save":
      let input = try object(payload, "Save payload must be an object.")
      self = .save(
        content: try text(input["content"]),
        path: input["path"] is NSNull ? nil : try path(input["path"]))
    case "documents:saveAs":
      let input = try object(payload, "Save-as payload must be an object.")
      self = .saveAs(
        content: try text(input["content"]), suggestedPath: try optionalPath(input["suggestedPath"])
      )
    case "documents:saveWorkspaceDraft":
      let input = try object(payload, "Workspace draft payload must be an object.")
      self = .saveWorkspaceDraft(try DraftDocument(input["activeDocument"]))
    case "exports:html":
      let input = try object(payload, "Export payload must be an object.")
      self = .exportHtml(
        html: try text(input["documentHtml"]),
        suggestedPath: try optionalPath(input["suggestedPath"]))
    case "exports:pdf":
      let input = try object(payload, "Export payload must be an object.")
      self = .exportPdf(
        html: try text(input["documentHtml"]),
        suggestedPath: try optionalPath(input["suggestedPath"]),
        page: try PdfPage(input["page"]))
    case "folders:add": self = .addFolder
    case "folders:list": self = .listFolder(try FolderPath(payload))
    case "folders:remove": self = .removeFolder(id: try path(payload))
    case "folders:restore": self = .restoreFolders
    case "html-preview:releaseAssetGrant":
      self = .releaseAssetGrant(id: try grantId(payload))
    case "html-preview:requestAssetGrant":
      let input = try object(payload, "HTML preview asset grant payload must be an object.")
      self = .requestAssetGrant(documentPath: try path(input["documentPath"]))
    case "images:save":
      let input = try object(payload, "Save image payload must be an object.")
      // JSON has no bytes, so the page sends them as Base64.
      guard let data = (input["data"] as? String).flatMap({ Data(base64Encoded: $0) }) else {
        throw DesktopError("Image data must be binary.")
      }
      guard let filename = input["filename"] as? String,
        imageTypes[fileExtension(filename)] != nil
      else {
        throw DesktopError("Unsupported image format.")
      }
      self = .saveImage(
        data: data, documentPath: try path(input["documentPath"]), filename: filename)
    case "install:isHomebrew": self = .isHomebrew
    case "shell:openExternal": self = .openExternal(try externalUrl(payload))
    default: throw DesktopError("Unknown desktop message.")
    }
  }
}

/// A Document Folder and a path inside it. The page never sends an absolute path to read.
struct FolderPath {
  let folderId: String
  let relativePath: String

  init(_ value: Any?) throws {
    let input = try object(value, "Folder listing payload must be an object.")
    folderId = try path(input["folderId"])
    relativePath = try path(input["relativePath"])
    let isAbsolute = relativePath.prefixMatch(of: /[\\\/]|[A-Za-z]:/) != nil
    if isAbsolute || relativePath.split(whereSeparator: { "\\/".contains($0) }).contains("..") {
      throw DesktopError("A relative path is required.")
    }
  }
}

/// The document inside a Workspace Draft.
struct DraftDocument {
  let content: String
  let label: String
  let path: String?
  let savedContent: String

  init(_ value: Any?) throws {
    let document = try object(value, "Workspace draft document must be an object.")
    content = try text(document["content"])
    let label = try text(document["label"]).trimmingCharacters(in: .whitespacesAndNewlines)
    self.label = label.isEmpty ? "Untitled.md" : label
    path = document["path"] is NSNull ? nil : try DesktopCore.path(document["path"])
    savedContent = try text(document["savedContent"])
  }

  /// A draft without a path needs an explicit null, or the contract rejects it.
  var json: [String: Any] {
    ["content": content, "label": label, "path": path ?? NSNull(), "savedContent": savedContent]
  }
}

/// The PDF page that the user chose in Page Setup and Export Presentation.
public struct PdfPage: Sendable {
  public let backgroundColor: String
  public let hasPageNumbers: Bool
  public let headerFooterColor: String
  public let headerTitle: String?
  public let heightMm: Double
  public let marginHorizontalMm: Double
  public let marginVerticalMm: Double
  public let widthMm: Double

  public init(_ value: Any?) throws {
    let page = try object(value, "PDF page must be an object.")
    backgroundColor = try color(page["backgroundColor"])
    hasPageNumbers = page["hasPageNumbers"] as? Bool == true
    headerFooterColor = try color(page["headerFooterColor"])
    headerTitle = page["headerTitle"] is NSNull ? nil : try text(page["headerTitle"])
    heightMm = try length(page["heightMm"])
    marginHorizontalMm = try length(page["marginHorizontalMm"])
    marginVerticalMm = try length(page["marginVerticalMm"])
    widthMm = try length(page["widthMm"])
    if heightMm <= 2 * marginVerticalMm || widthMm <= 2 * marginHorizontalMm {
      throw DesktopError("A PDF page needs space between its margins.")
    }
  }
}

// MARK: Checks

func object(_ value: Any?, _ message: String) throws -> [String: Any] {
  guard let object = value as? [String: Any] else { throw DesktopError(message) }
  return object
}

func path(_ value: Any?) throws -> String {
  let path = (value as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
  if path.isEmpty { throw DesktopError("A non-empty file path is required.") }
  return path
}

private func optionalPath(_ value: Any?) throws -> String? {
  value == nil || value is NSNull ? nil : try path(value)
}

private func text(_ value: Any?) throws -> String {
  guard let text = value as? String else {
    throw DesktopError("Markdown content must be a string.")
  }
  return text
}

/// JSON booleans are also `NSNumber`, and they are not numbers in the contract.
private func number(_ value: Any?) -> Double? {
  guard let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID() else {
    return nil
  }
  return number.doubleValue
}

private func length(_ value: Any?) throws -> Double {
  guard let length = number(value), length.isFinite, length >= 0 else {
    throw DesktopError("A PDF page length must be zero or more.")
  }
  return length
}

private func color(_ value: Any?) throws -> String {
  guard let color = value as? String, color.wholeMatch(of: /#[a-f0-9]{6}/) != nil else {
    throw DesktopError("A PDF page color must be a hex color.")
  }
  return color
}

private func grantId(_ value: Any?) throws -> String {
  guard let id = value as? String, id.wholeMatch(of: /[a-f0-9]{32}/) != nil else {
    throw DesktopError("A valid HTML preview asset grant is required.")
  }
  return id
}

private func externalUrl(_ value: Any?) throws -> URL {
  guard let url = (value as? String).flatMap({ URL(string: $0) }), let scheme = url.scheme else {
    throw DesktopError("Invalid URL")
  }
  guard isExternal(url) else {
    throw DesktopError("Unsupported external URL protocol: \(scheme.lowercased()):")
  }
  return url
}

/// Only these links leave the app, and they open in the program that the user chose for them.
func isExternal(_ url: URL) -> Bool {
  ["http", "https", "mailto"].contains(url.scheme?.lowercased())
}
