import Foundation
import Testing

@testable import DesktopCore

@Suite struct FolderTests {
  let desktop = try! TestDesktop()

  private func add(_ name: String) async throws -> [String: Any] {
    try FileManager.default.createDirectory(
      atPath: desktop.path(name), withIntermediateDirectories: true)
    await desktop.host.choose(folder: desktop.path(name))
    return try await desktop.send("folders:add") as! [String: Any]
  }

  private func id(_ added: [String: Any]) -> String {
    (added["folder"] as! [String: Any])["id"] as! String
  }

  private func list(_ id: String, _ path: String = ".") async throws -> [String: Any] {
    try await desktop.send("folders:list", ["folderId": id, "relativePath": path])
      as! [String: Any]
  }

  private func names(_ listing: [String: Any]) -> [String]? {
    (listing["entries"] as? [[String: Any]])?.map { "\($0["kind"]!) \($0["relativePath"]!)" }
  }

  @Test func listsFoldersFirstAndHidesOtherFiles() async throws {
    for name in [
      "sub/a.md", "node_modules/b.md", ".git/c.md", "notes.md", "page.html", "index.HTM",
      "todo.txt", "readme.MARKDOWN", "image.png", ".hidden.md", "Ένα.md", "ενα 2.md",
    ] {
      _ = try desktop.write("docs/\(name)", "")
    }

    let listing = try await list(id(try await add("docs")))

    #expect(
      names(listing) == [
        "folder sub", "file index.HTM", "file notes.md", "file page.html", "file readme.MARKDOWN",
        "file todo.txt", "file ενα 2.md", "file Ένα.md",
      ])
  }

  @Test func joinsThePathsOfNestedEntries() async throws {
    _ = try desktop.write("docs/sub/deep/a.md", "")
    let folder = id(try await add("docs"))

    #expect(names(try await list(folder, "sub")) == ["folder sub/deep"])
    #expect(names(try await list(folder, "sub/deep")) == ["file sub/deep/a.md"])
  }

  @Test func opensADocumentOfTheFolderAndRemembersIt() async throws {
    let path = try desktop.write("docs/notes.md", "# Notes")
    let folder = id(try await add("docs"))

    let document =
      try await desktop.send(
        "documents:openPath", ["folderId": folder, "relativePath": "notes.md"]) as? [String: Any]

    #expect(document?["content"] as? String == "# Notes")
    #expect(try await desktop.check(path, 0)["status"] as? String == "changed")
  }

  @Test func followsALinkThatStaysInsideAndRefusesOneThatLeaves() async throws {
    _ = try desktop.write("docs/notes/inner.md", "")
    _ = try desktop.write("docs-private/outside.md", "# Private")
    let files = FileManager.default
    try files.createSymbolicLink(
      atPath: desktop.path("docs/alias"), withDestinationPath: desktop.path("docs/notes"))
    // The name of this folder starts with the name of the open one.
    try files.createSymbolicLink(
      atPath: desktop.path("docs/escape"), withDestinationPath: desktop.path("docs-private"))
    let folder = id(try await add("docs"))

    #expect(names(try await list(folder, "alias")) == ["file alias/inner.md"])
    #expect(try await list(folder, "escape")["ok"] as? Bool == false)
    let document = try await desktop.send(
      "documents:openPath", ["folderId": folder, "relativePath": "escape/outside.md"])
    #expect(document is NSNull)
  }

  @Test func answersThatAFolderIsNotReadable() async throws {
    let folder = id(try await add("docs"))

    #expect(try await list(folder, "missing")["ok"] as? Bool == false)
    #expect(try await list("unknown")["ok"] as? Bool == false)
  }

  @Test func refusesAFolderThatIsAlreadyOpen() async throws {
    _ = try await add("docs")

    let second = try await add("docs")

    #expect(second["reason"] as? String == "duplicate")
    await desktop.host.choose()
    let cancelled = try await desktop.send("folders:add") as? [String: Any]
    #expect(cancelled?["reason"] as? String == "cancelled")
  }

  @Test func restoresTheFoldersThatStillExist() async throws {
    _ = try await add("one")
    let two = try await add("two")
    _ = try await add("three")
    try FileManager.default.removeItem(atPath: desktop.path("one"))
    try await desktop.send("folders:remove", id(two))

    let first = try await desktop.restarted().send("folders:restore") as! [String: Any]
    let second = try await desktop.restarted().send("folders:restore") as! [String: Any]

    #expect((first["folders"] as? [[String: Any]])?.map { $0["name"] as? String } == ["three"])
    #expect(first["removedCount"] as? Int == 1)
    #expect(second["removedCount"] as? Int == 0)
  }

  // MARK: Images

  @Test func savesAnImageBesideTheDocumentWithoutReplacingAnother() async throws {
    func save(_ bytes: [UInt8], _ name: String) async throws -> [String: Any] {
      try await desktop.send(
        "images:save",
        [
          "data": Data(bytes).base64EncodedString(), "documentPath": desktop.path("notes.md"),
          "filename": name,
        ]) as! [String: Any]
    }

    let first = try await save([1], "My Diagram (1).PNG")
    let second = try await save([2], "My Diagram (1).PNG")
    let unnamed = try await save([3], "εικόνα.png")

    #expect(first["filename"] as? String == "my-diagram-1.png")
    #expect(first["relativePath"] as? String == "./.markdown-studio/assets/my-diagram-1.png")
    #expect(second["filename"] as? String == "my-diagram-1-1.png")
    #expect(unnamed["filename"] as? String == "image.png")
    let assets = desktop.folder.appending(path: ".markdown-studio/assets")
    #expect(try Data(contentsOf: assets.appending(path: "my-diagram-1.png")) == Data([1]))
    #expect(try Data(contentsOf: assets.appending(path: "my-diagram-1-1.png")) == Data([2]))
  }

  @Test func refusesAFileThatIsNotAnImage() async throws {
    await #expect(throws: DesktopError("Unsupported image format.")) {
      try await desktop.send(
        "images:save", ["data": "", "documentPath": desktop.path("a.md"), "filename": "a.sh"])
    }
  }
}
