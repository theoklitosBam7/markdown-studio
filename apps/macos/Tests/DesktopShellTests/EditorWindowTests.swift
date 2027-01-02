import AppKit
import Testing
import WebKit

@testable import DesktopCore
@testable import DesktopShell

/// The built app in a real web view, with real files. Run `vpr build:web` first.
@MainActor @Suite(.serialized) final class EditorWindowTests {
  private let folder: URL
  private var editor: EditorWindow!

  init() throws {
    _ = NSApplication.shared
    let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    self.folder = folder.resolvingSymlinksInPath()
  }

  isolated deinit {
    editor?.window.close()
    try? FileManager.default.removeItem(at: folder)
  }

  private func open(_ name: String, _ text: String) async throws {
    let file = folder.appending(path: name)
    try Data(text.utf8).write(to: file)
    let state = ["lastOpenedPath": file.path(percentEncoded: false)]
    try JSONEncoder().encode(state).write(to: folder.appending(path: "document-state.json"))

    let resources = URL(filePath: #filePath).deletingLastPathComponent()
      .appending(path: "../../dist/resources").standardizedFileURL
    editor = EditorWindow(
      supportFolder: folder, resourcesFolder: resources, dataStore: .nonPersistent())
    editor.load()
    try await waitFor("document.querySelector('.editor-pane, textarea, iframe') !== null")
  }

  private func run(_ code: String) async throws -> Any? {
    try await editor.web.callAsyncJavaScript(code, contentWorld: .page)
  }

  private func waitFor(_ condition: String) async throws {
    let isTrue = try await poll { try await run("return Boolean(\(condition))") as? Bool == true }
    if !isTrue { Issue.record("This did not become true: \(condition)") }
  }

  /// Returns whether the condition became true in about five seconds.
  private func poll(_ condition: () async throws -> Bool) async throws -> Bool {
    for _ in 0..<100 {
      if try await condition() { return true }
      try await Task.sleep(for: .milliseconds(50))
    }
    return false
  }

  private func read(_ name: String) -> String? {
    try? String(contentsOf: folder.appending(path: name), encoding: .utf8)
  }

  private func waitForFile(_ name: String, _ isReady: (String) -> Bool) async throws {
    let isWritten = try await poll { read(name).map(isReady) == true }
    if !isWritten { Issue.record("\(name) has \(read(name) ?? "no text")") }
  }

  @Test func opensEditsAndSavesADocument() async throws {
    try await open("notes.md", "# Notes\r\n\r\nνόημα")
    try await waitFor("document.querySelector('textarea').value.includes('νόημα')")
    try await waitFor("document.querySelector('.rendered-md h1')?.textContent.includes('Notes')")

    _ = try await run(
      """
      const editor = document.querySelector('textarea')
      editor.focus()
      editor.setSelectionRange(2, 7)
      await window.desktop.editing.insertText('Σημειώσεις')
      """)
    try await waitForFile("document-state.json") { $0.contains("Σημειώσεις") }
    #expect(read("notes.md") == "# Notes\r\n\r\nνόημα")
    editor.send(.saveDocument)

    try await waitForFile("notes.md") { $0 == "# Σημειώσεις\r\n\r\nνόημα" }
    _ = try await run("document.execCommand('undo')")
    try await waitFor("document.querySelector('textarea').value.startsWith('# Notes')")
  }

  @Test func keepsShellHighlightingWhenAddingAnotherLanguage() async throws {
    try await open("commands.md", "```sh\necho \"$HOME\"\n```")
    try await waitFor("document.querySelector('.language-sh .hljs-variable')")

    _ = try await run(
      """
      const editor = document.querySelector('textarea')
      editor.focus()
      editor.setSelectionRange(editor.value.length, editor.value.length)
      await window.desktop.editing.insertText('\\n\\n```ts\\nconst answer = 42\\n```')
      """)
    try await waitFor("document.querySelector('.language-ts .hljs-keyword')")
    try await waitFor("document.querySelector('.language-sh .hljs-variable')")
  }

  @Test func rendersCodeMathAndDiagramsOnDemand() async throws {
    try await open(
      "features.md",
      """
      # Features

      ```ts
      const answer = 42
      ```

      Inline math $x^2$ and a diagram:

      ```mermaid
      graph LR; Start-->End
      ```
      """)
    try await waitFor("document.querySelector('.hljs-keyword')")
    try await waitFor("document.querySelector('.katex')")
    try await waitFor("document.querySelector('.mermaid-wrap svg')")
  }

  @Test func showsTheSelectedText() async throws {
    try await open("notes.md", "MMMMMMMM")
    try await waitFor("document.querySelector('textarea').value === 'MMMMMMMM'")
    let corner = try #require(
      try await run(
        """
        // A test window is not on the screen, so its transitions stop and closed dialogs stay visible.
        const style = document.createElement('style')
        style.textContent = '* { transition: none !important }'
        document.head.append(style)
        await document.fonts.ready
        const editor = document.querySelector('textarea')
        editor.focus()
        editor.select()
        const { left, top } = editor.getBoundingClientRect()
        const { paddingLeft, paddingTop } = getComputedStyle(editor)
        return [left + parseFloat(paddingLeft), top + parseFloat(paddingTop)]
        """) as? [Double])

    let configuration = WKSnapshotConfiguration()
    configuration.rect = NSRect(x: corner[0], y: corner[1], width: 40, height: 20)
    let image = try await editor.web.takeSnapshot(configuration: configuration)
    let bitmap = try #require(image.tiffRepresentation.flatMap(NSBitmapImageRep.init(data:)))
    var brightness: [CGFloat] = []
    for x in 0..<bitmap.pixelsWide {
      for y in 0..<bitmap.pixelsHigh {
        let color = try #require(bitmap.colorAt(x: x, y: y)?.usingColorSpace(.sRGB))
        brightness.append(color.brightnessComponent)
      }
    }
    // The theme can be light or dark, so this compares the letters with what is behind them.
    #expect(brightness.max()! - brightness.min()! > 0.4)
  }

  @Test func savesTheBytesOfAnImage() async throws {
    try await open("notes.md", "")
    let path = folder.appending(path: "notes.md").path(percentEncoded: false)

    let name = try await run(
      """
      const data = new Uint8Array([0, 127, 128, 255])
      const input = { data, documentPath: '\(path)', filename: 'a.png' }
      return (await window.desktop.images.save(input)).filename
      """)

    #expect(name as? String == "a.png")
    let image = folder.appending(path: ".markdown-studio/assets/a.png")
    #expect(try Data(contentsOf: image) == Data([0, 127, 128, 255]))
  }

  @Test func showsTheMessageOfAFailedRequest() async throws {
    try await open("notes.md", "")

    let message = try await run(
      "try { await window.desktop.shell.openExternal('file:///etc/hosts') } catch (error) { return error.message }"
    )

    #expect(message as? String == "Unsupported external URL protocol: file:")
  }

  @Test func loadsTheFilesBesideAnHtmlDocument() async throws {
    try FileManager.default.copyItem(
      at: URL(filePath: "/System/Library/Fonts/Supplemental/Arial.ttf"),
      to: folder.appending(path: "font.ttf"))
    try Data("<svg xmlns='http://www.w3.org/2000/svg' width='30' height='20'/>".utf8)
      .write(to: folder.appending(path: "logo.svg"))
    try Data(
      "@font-face { font-family: Local; src: url(font.ttf) } body { color: rgb(1, 2, 3) }".utf8
    ).write(to: folder.appending(path: "site.css"))
    try Data(
      """
      addEventListener('load', async () => {
        const fonts = await document.fonts.load('16px Local').catch(() => [])
        const { color } = getComputedStyle(document.body)
        parent.postMessage(`${color} ${document.images[0].naturalWidth} ${fonts.length}`, '*')
      })
      """.utf8
    ).write(to: folder.appending(path: "app.js"))
    try await open(
      "page.html",
      """
      <!doctype html><link rel="stylesheet" href="./site.css"><script src="app.js"></script>
      <body><img src="logo.svg">
      """)
    try await waitFor("document.querySelector('.html-preview__scripts-toggle')")

    _ = try await run(
      """
      window.addEventListener('message', (event) => { window.previewResult = event.data })
      document.querySelector('.html-preview__scripts-toggle').click()
      """)

    try await waitFor("window.previewResult")
    #expect(try await run("return window.previewResult") as? String == "rgb(1, 2, 3) 30 1")
  }

  @Test func keepsAPreviewAwayFromFilesAndOtherPages() async throws {
    let target = folder.appending(path: "stolen.md").path(percentEncoded: false)
    try await open(
      "page.html",
      """
      <body><script>
      const message = JSON.stringify({ channel: 'documents:save', payload: { content: 'x', path: '\(target)' } })
      const handler = window.webkit?.messageHandlers?.desktop
      const reply = handler ? handler.postMessage(message).then(() => 'saved', () => 'refused') : Promise.resolve('refused')
      reply.then((result) => {
        parent.postMessage(result + ' ' + typeof window.desktop, '*')
        location.href = 'data:text/html,<script>parent.postMessage("left the preview", "*")<\\/script>'
      })
      </script>
      """)
    try await waitFor("document.querySelector('.html-preview__scripts-toggle')")
    _ = try await run(
      """
      window.addEventListener('message', (event) => { window.previewResult = event.data })
      document.querySelector('.html-preview__scripts-toggle').click()
      """)

    try await waitFor("window.previewResult")
    try await Task.sleep(for: .milliseconds(300))

    #expect(try await run("return window.previewResult") as? String == "refused undefined")
    #expect(read("stolen.md") == nil)
  }
}
