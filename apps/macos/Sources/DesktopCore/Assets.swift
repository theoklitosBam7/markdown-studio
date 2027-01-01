import Foundation

/// The private addresses that the web view asks this app for. They need no server and no port.
public enum AssetScheme {
  /// The built app.
  public static let app = "markdown-studio-app"
  /// Images that the user added to a Markdown Document.
  public static let document = "markdown-studio-asset"
  /// Files beside an HTML Document, while its preview has a grant.
  public static let preview = "markdown-studio-preview"
}

public struct AssetResponse: Sendable {
  public var status: Int
  public var headers: [String: String] = [:]
  public var body = Data()
}

extension Desktop {
  public func asset(for url: URL, range: String?) -> AssetResponse {
    switch url.scheme {
    case AssetScheme.app: appAsset(url)
    case AssetScheme.document: documentAsset(url)
    case AssetScheme.preview: previewAsset(url, range)
    default: AssetResponse(status: 400)
    }
  }

  func createGrant(_ documentPath: String) throws -> [String: Any] {
    guard htmlExtensions.contains(fileExtension(documentPath)) else {
      throw DesktopError("Asset grants are only available for an HTML Document.")
    }
    guard let document = realPath(documentPath) else {
      throw DesktopError("Failed to read file: \(documentPath)")
    }
    let id = UUID().uuidString.replacing("-", with: "").lowercased()
    grants[id] = parentFolder(document)
    return ["assetBaseUrl": "\(AssetScheme.preview)://local/\(id)/", "grantId": id]
  }

  private func appAsset(_ url: URL) -> AssetResponse {
    let name = url.path(percentEncoded: false)
    return file(
      in: rendererFolder, name == "/" ? "index.html" : String(name.dropFirst()),
      types: previewTypes.merging(["html": "text/html"]) { $1 })
  }

  private func documentAsset(_ url: URL) -> AssetResponse {
    let query =
      URLComponents(url: url, resolvingAgainstBaseURL: false)?
      .percentEncodedQueryItems ?? []
    // The page writes a space as `+`, as HTML forms do.
    func value(_ name: String) -> String? {
      query.first { $0.name == name }?.value?.replacing("+", with: " ").removingPercentEncoding
    }
    guard let documentPath = value("documentPath"), documentPath.hasPrefix("/"),
      let relativePath = value("relativePath"),
      relativePath.hasPrefix("./.markdown-studio/assets/")
    else { return AssetResponse(status: 400) }

    return file(
      in: joinPath(parentFolder(documentPath), ".markdown-studio/assets"),
      String(relativePath.dropFirst("./.markdown-studio/assets/".count)), types: imageTypes)
  }

  private func previewAsset(_ url: URL, _ range: String?) -> AssetResponse {
    let parts = url.path(percentEncoded: false).dropFirst().split(
      separator: "/", maxSplits: 1, omittingEmptySubsequences: false)
    guard url.host() == "local", parts.count == 2, !parts[1].isEmpty else {
      return AssetResponse(status: 400)
    }
    guard let folder = grants[String(parts[0])] else { return AssetResponse(status: 404) }
    var response = file(in: folder, String(parts[1]), types: previewTypes)
    response.headers["Cache-Control"] = "no-store"
    return response.part(range)
  }

  /// A file inside the folder. Neither `..` nor a symbolic link can lead out of it.
  private func file(in folder: String, _ name: String, types: [String: String]) -> AssetResponse {
    let path = joinPath(folder, name)
    guard isInside(joinPath("/", folder), path) else { return AssetResponse(status: 403) }
    guard let root = realPath(folder), let target = realPath(path) else {
      return AssetResponse(status: 404)
    }
    guard isInside(root, target) else { return AssetResponse(status: 403) }

    var isDirectory: ObjCBool = false
    FileManager.default.fileExists(atPath: target, isDirectory: &isDirectory)
    if isDirectory.boolValue { return AssetResponse(status: 404) }
    guard let type = types[fileExtension(target)] else { return AssetResponse(status: 415) }
    guard let data = try? Data(contentsOf: URL(filePath: target), options: .mappedIfSafe) else {
      return AssetResponse(status: 404)
    }
    return AssetResponse(
      status: 200, headers: ["Content-Length": "\(data.count)", "Content-Type": type], body: data)
  }
}

extension AssetResponse {
  /// WebKit plays audio and video only when it can ask for parts of the file.
  fileprivate func part(_ range: String?) -> AssetResponse {
    guard status == 200, let match = range?.wholeMatch(of: /bytes=(\d+)-(\d*)/),
      let start = Int(match.1)
    else { return self }
    guard start < body.count else {
      return AssetResponse(status: 416, headers: ["Content-Range": "bytes */\(body.count)"])
    }
    let end = max(start, min(Int(match.2) ?? .max, body.count - 1))
    var part = self
    part.status = 206
    part.body = body.subdata(in: start..<end + 1)
    part.headers["Content-Length"] = "\(part.body.count)"
    part.headers["Content-Range"] = "bytes \(start)-\(end)/\(body.count)"
    return part
  }
}

/// The images that a Markdown Document can have. The app saves and shows only these.
let imageTypes = [
  "gif": "image/gif", "jpeg": "image/jpeg", "jpg": "image/jpeg", "png": "image/png",
  "svg": "image/svg+xml", "webp": "image/webp",
]

private let previewTypes = imageTypes.merging([
  "avif": "image/avif", "bmp": "image/bmp", "css": "text/css", "ico": "image/x-icon",
  "js": "text/javascript", "json": "application/json", "m4a": "audio/mp4",
  "map": "application/json", "mjs": "text/javascript", "mp3": "audio/mpeg", "mp4": "video/mp4",
  "oga": "audio/ogg", "ogg": "audio/ogg", "ogv": "video/ogg", "otf": "font/otf",
  "ttf": "font/ttf", "wav": "audio/wav", "webm": "video/webm",
  "webmanifest": "application/manifest+json", "woff": "font/woff", "woff2": "font/woff2",
]) { $1 }
