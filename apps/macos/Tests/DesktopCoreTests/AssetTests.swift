import Foundation
import Testing

@testable import DesktopCore

@Suite struct AssetTests {
  let desktop = try! TestDesktop()

  private func get(_ url: String, range: String? = nil) async -> AssetResponse {
    await desktop.desktop.asset(for: URL(string: url)!, range: range)
  }

  private func grant(_ name: String) async throws -> (id: String, base: String) {
    await desktop.host.choose(document: desktop.path(name))
    try await desktop.send("documents:open")
    let grant =
      try await desktop.send(
        "html-preview:requestAssetGrant", ["documentPath": desktop.path(name)]) as! [String: Any]
    return (grant["grantId"] as! String, grant["assetBaseUrl"] as! String)
  }

  // MARK: The app itself

  @Test func servesTheBuiltAppAndNothingBesideIt() async throws {
    _ = try desktop.write("renderer/index.html", "<html>")
    _ = try desktop.write("renderer/assets/app.js", "start()")
    _ = try desktop.write("secret.js", "secret")

    let index = await get("markdown-studio-app://local/")
    let script = await get("markdown-studio-app://local/assets/app.js")

    #expect(index.status == 200)
    #expect(index.headers["Content-Type"] == "text/html")
    #expect(script.headers["Content-Type"] == "text/javascript")
    #expect(script.body == Data("start()".utf8))
    #expect(await get("markdown-studio-app://local/..%2Fsecret.js").status == 403)
    #expect(await get("markdown-studio-app://local/missing.js").status == 404)
  }

  // MARK: Images of a Markdown Document

  private func image(_ document: String, _ relativePath: String) async -> AssetResponse {
    // `URLSearchParams` in the page writes a space as `+` and a plus sign as `%2B`.
    func encode(_ value: String) -> String {
      value.addingPercentEncoding(withAllowedCharacters: .alphanumerics)!.replacing(
        "%20", with: "+")
    }
    let query =
      "documentPath=\(encode(desktop.path(document)))&relativePath=\(encode(relativePath))"
    return await get("markdown-studio-asset://local/?\(query)")
  }

  @Test func servesOnlyImagesFromTheAssetsFolder() async throws {
    _ = try desktop.write("a b+c/.markdown-studio/assets/diagram.png", "png")
    _ = try desktop.write("a b+c/.markdown-studio/assets/notes.txt", "text")
    _ = try desktop.write("a b+c/private.png", "private")
    try FileManager.default.createSymbolicLink(
      atPath: desktop.path("a b+c/.markdown-studio/assets/link.png"),
      withDestinationPath: desktop.path("a b+c/private.png"))
    let document = "a b+c/notes.md"

    let served = await image(document, "./.markdown-studio/assets/diagram.png")

    #expect(served.status == 200)
    #expect(served.headers["Content-Type"] == "image/png")
    #expect(served.body == Data("png".utf8))
    #expect(await image(document, "./private.png").status == 400)
    #expect(await image(document, "./.markdown-studio/assets/../../private.png").status == 403)
    #expect(await image(document, "./.markdown-studio/assets/link.png").status == 403)
    #expect(await image(document, "./.markdown-studio/assets/notes.txt").status == 415)
    #expect(await image(document, "./.markdown-studio/assets/missing.png").status == 404)
  }

  // MARK: HTML Preview

  @Test func servesTheFilesBesideAnHtmlDocument() async throws {
    _ = try desktop.write("report/index.html", "")
    _ = try desktop.write("report/css/my site.css", "body {}")
    _ = try desktop.write("report/notes.txt", "private")
    let base = try await grant("report/index.html").base

    let css = await get("\(base)css/my%20site.css")

    #expect(css.status == 200)
    #expect(css.headers["Content-Type"] == "text/css")
    #expect(css.headers["Cache-Control"] == "no-store")
    #expect(css.body == Data("body {}".utf8))
    #expect(await get("\(base)notes.txt").status == 415)
    #expect(await get("\(base)css").status == 404)
    #expect(await get(base).status == 400)
  }

  @Test func refusesPathsThatLeaveTheFolderOfTheGrant() async throws {
    _ = try desktop.write("report/index.html", "")
    _ = try desktop.write("report-private/outside.css", "private")
    try FileManager.default.createSymbolicLink(
      atPath: desktop.path("report/link.css"),
      withDestinationPath: desktop.path("report-private/outside.css"))
    let base = try await grant("report/index.html").base

    #expect(await get("\(base)..%2Freport-private%2Foutside.css").status == 403)
    #expect(await get("\(base)link.css").status == 403)
    #expect(await get("\(base)%2Fetc%2Fhosts.css").status == 403)
  }

  @Test func endsAGrantWhenThePageReleasesIt() async throws {
    _ = try desktop.write("index.html", "")
    _ = try desktop.write("site.css", "")
    let grant = try await grant("index.html")
    #expect(await get("\(grant.base)site.css").status == 200)

    try await desktop.send("html-preview:releaseAssetGrant", grant.id)

    #expect(await get("\(grant.base)site.css").status == 404)
  }

  @Test func givesAGrantOnlyForAnOpenHtmlDocument() async throws {
    _ = try desktop.write("never-opened.html", "")
    _ = try desktop.write("notes.md", "")

    await #expect(throws: DesktopError("An asset grant is not authorized for this path.")) {
      try await desktop.send(
        "html-preview:requestAssetGrant", ["documentPath": desktop.path("never-opened.html")])
    }
    await #expect(throws: DesktopError("Asset grants are only available for an HTML Document.")) {
      try await grant("notes.md")
    }
  }

  // WebKit plays audio and video only from a server that answers with parts of the file.
  @Test func answersWithTheRequestedPartOfAFile() async throws {
    _ = try desktop.write("index.html", "")
    _ = try desktop.write("clip.mp4", "0123456789")
    let base = try await grant("index.html").base

    let start = await get("\(base)clip.mp4", range: "bytes=0-1")
    let end = await get("\(base)clip.mp4", range: "bytes=7-")
    let long = await get("\(base)clip.mp4", range: "bytes=8-99")
    let outside = await get("\(base)clip.mp4", range: "bytes=10-")

    #expect(start.status == 206)
    #expect(start.body == Data("01".utf8))
    #expect(start.headers["Content-Range"] == "bytes 0-1/10")
    #expect(end.body == Data("789".utf8))
    #expect(long.headers["Content-Range"] == "bytes 8-9/10")
    #expect(outside.status == 416)
  }
}
