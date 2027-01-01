import Foundation
import Testing

@testable import DesktopCore

@Suite struct DocumentTests {
  let desktop = try! TestDesktop()

  // MARK: Open, Save and Save As

  @Test func opensTheChosenDocument() async throws {
    let path = try desktop.write("notes.md", "# Νόημα\r\n")
    await desktop.host.choose(document: path)

    let document = try await desktop.send("documents:open") as? [String: Any]

    #expect(document?["content"] as? String == "# Νόημα\r\n")
    #expect(document?["path"] as? String == path)
    #expect(document?["modifiedAt"] is Double)
  }

  @Test func answersNullWhenTheUserCancels() async throws {
    #expect(try await desktop.send("documents:open") is NSNull)
    #expect(try await desktop.send("documents:saveAs", ["content": "x"]) is NSNull)
  }

  @Test func savesToTheKnownPathWithoutADialog() async throws {
    let path = try desktop.write("notes.md", "old")

    let result = try await desktop.send("documents:save", ["content": "new\r\n", "path": path])

    #expect((result as? [String: Any])?["path"] as? String == path)
    #expect(try desktop.read("notes.md") == "new\r\n")
    #expect(await desktop.host.suggestedPaths.isEmpty)
  }

  @Test func keepsASymbolicLinkWhenItSavesThroughIt() async throws {
    let target = try desktop.write("target.md", "old")
    let link = desktop.path("link.md")
    try FileManager.default.createSymbolicLink(atPath: link, withDestinationPath: target)

    _ = try await desktop.send("documents:save", ["content": "new", "path": link])

    #expect(try desktop.read("target.md") == "new")
    #expect(try FileManager.default.destinationOfSymbolicLink(atPath: link) == target)
  }

  @Test func asksForAPathWhenTheDocumentHasNone() async throws {
    await desktop.host.choose(savePath: desktop.path("new.md"))

    let result = try await desktop.send("documents:save", ["content": "text", "path": NSNull()])

    #expect((result as? [String: Any])?["path"] as? String == desktop.path("new.md"))
    #expect(await desktop.host.suggestedPaths == ["Untitled.md"])
  }

  @Test func addsTheMarkdownExtensionToASuggestedName() async throws {
    _ = try await desktop.send("documents:saveAs", ["content": "", "suggestedPath": "notes.v2"])
    _ = try await desktop.send("documents:saveAs", ["content": "", "suggestedPath": "Notes.MD"])

    #expect(await desktop.host.suggestedPaths == ["notes.v2.md", "Notes.MD"])
  }

  @Test func namesTheFileInASaveError() async throws {
    let path = desktop.path("missing/notes.md")

    await #expect(throws: DesktopError("Failed to save file: \(path)")) {
      try await desktop.send("documents:save", ["content": "", "path": path])
    }
  }

  // MARK: Modification checks

  @Test func refusesToCheckAPathThatTheUserNeverOpened() async throws {
    let path = try desktop.write("private.md", "# Private")

    await #expect(
      throws: DesktopError("Document modification check is not authorized for this path.")
    ) {
      try await desktop.check(path, 0)
    }
  }

  @Test func reportsWhetherAnOpenDocumentChanged() async throws {
    let path = try desktop.write("notes.md", "# One")
    await desktop.host.choose(document: path)
    let opened = try #require(try await desktop.send("documents:open") as? [String: Any])
    let time = try #require(opened["modifiedAt"] as? Double)

    #expect(try await desktop.check(path, time)["status"] as? String == "unchanged")

    try FileManager.default.setAttributes(
      [.modificationDate: Date(timeIntervalSinceNow: 60)], ofItemAtPath: path)
    let changed = try await desktop.check(path, time)
    #expect(changed["status"] as? String == "changed")
    #expect((changed["document"] as? [String: Any])?["content"] as? String == "# One")

    try FileManager.default.removeItem(atPath: path)
    #expect(try await desktop.check(path, time)["status"] as? String == "missing")
  }

  // MARK: Last document and Workspace Draft

  @Test func restoresTheLastDocumentAfterARestart() async throws {
    let path = try desktop.write("notes.md", "# Notes")
    await desktop.host.choose(document: path)
    _ = try await desktop.send("documents:open")

    let restarted = desktop.restarted()
    let restored = try await restarted.send("documents:restoreLastOpened") as? [String: Any]

    #expect(restored?["content"] as? String == "# Notes")
    #expect(try await restarted.check(path, 0)["status"] as? String == "changed")
  }

  @Test func restoresADraftAndKeepsItsPathNull() async throws {
    try await desktop.saveDraft(path: nil, label: " draft.md ")

    let draft = try await desktop.restarted().send("documents:restoreWorkspaceDraft")
    let document = (draft as? [String: Any])?["activeDocument"] as? [String: Any]

    #expect((draft as? [String: Any])?["version"] as? Int == 1)
    #expect(document?["label"] as? String == "draft.md")
    #expect(document?["path"] is NSNull)
    let time = try #require((draft as? [String: Any])?["updatedAt"] as? String)
    let date = try Date(time, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true))
    #expect(abs(date.timeIntervalSinceNow) < 60)
  }

  @Test func doesNotTrustAPathThatComesFromADraft() async throws {
    let opened = try desktop.write("opened.md", "")
    let other = try desktop.write("other.md", "# Private")
    await desktop.host.choose(document: opened)
    _ = try await desktop.send("documents:open")
    try await desktop.saveDraft(path: other)

    let restarted = desktop.restarted()
    _ = try await restarted.send("documents:restoreWorkspaceDraft")

    await #expect(throws: DesktopError.self) { try await restarted.check(other, 0) }
  }

  @Test func trustsADraftPathThatIsTheLastOpenedDocument() async throws {
    let path = try desktop.write("notes.md", "")
    await desktop.host.choose(document: path)
    _ = try await desktop.send("documents:open")
    try await desktop.saveDraft(path: path)

    let restarted = desktop.restarted()
    _ = try await restarted.send("documents:restoreWorkspaceDraft")

    #expect(try await restarted.check(path, 0)["status"] as? String == "changed")
  }

  @Test func clearsTheDraftAfterASave() async throws {
    try await desktop.saveDraft(path: nil)
    _ = try await desktop.send(
      "documents:save", ["content": "", "path": desktop.path("notes.md")])

    #expect(try await desktop.send("documents:restoreWorkspaceDraft") is NSNull)
  }

  @Test func readsTheStateThatTheElectronAppWrote() async throws {
    let path = try desktop.write("notes.md", "# Notes")
    let folder = desktop.folder.path(percentEncoded: false)
    let state = """
      {"documentFolderPaths":["\(folder)"],"lastOpenedPath":"\(path)","workspaceDraft":
      {"activeDocument":{"content":"edited","label":"notes.md","path":"\(path)","savedContent":"# Notes"},
      "updatedAt":"2026-04-30T00:00:00.000Z","version":1}}
      """
    try desktop.writeState(state)

    let last = try await desktop.send("documents:restoreLastOpened") as? [String: Any]
    let draft = try await desktop.send("documents:restoreWorkspaceDraft") as? [String: Any]
    let folders = try await desktop.send("folders:restore") as? [String: Any]

    #expect(last?["path"] as? String == path)
    #expect((draft?["activeDocument"] as? [String: Any])?["content"] as? String == "edited")
    #expect((folders?["folders"] as? [Any])?.count == 1)
  }

  @Test func ignoresOnlyTheDamagedPartOfTheState() async throws {
    let path = try desktop.write("notes.md", "# Notes")
    try desktop.writeState(
      #"{"documentFolderPaths":"broken","lastOpenedPath":"\#(path)","workspaceDraft":{"version":2}}"#
    )

    let last = try await desktop.send("documents:restoreLastOpened") as? [String: Any]

    #expect(last?["path"] as? String == path)
    #expect(try await desktop.send("documents:restoreWorkspaceDraft") is NSNull)
  }

  // MARK: Export and links

  @Test func exportsHtmlToTheChosenPath() async throws {
    await desktop.host.choose(savePath: desktop.path("out.html"))

    _ = try await desktop.send(
      "exports:html", ["documentHtml": "<p>é</p>", "suggestedPath": "/tmp/a.b/notes.md"])

    #expect(try desktop.read("out.html") == "<p>é</p>")
    #expect(await desktop.host.suggestedPaths == ["/tmp/a.b/notes.html"])
  }

  @Test func opensACheckedLinkInTheBrowser() async throws {
    _ = try await desktop.send("shell:openExternal", "https://example.com/a?b=c#d")

    #expect(await desktop.host.openedLinks == ["https://example.com/a?b=c#d"])
  }

  @Test func knowsAHomebrewInstallByItsMarker() async throws {
    #expect(try await desktop.send("install:isHomebrew") as? Bool == false)

    _ = try desktop.write(".homebrew-install", "")

    #expect(try await desktop.send("install:isHomebrew") as? Bool == true)
  }
}
