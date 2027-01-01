import AppKit

@MainActor public final class AppDelegate: NSObject, NSApplicationDelegate {
  private var editor: EditorWindow?

  public func applicationDidFinishLaunching(_ notification: Notification) {
    NSApp.mainMenu = makeAppMenu()
    openWindow()
  }

  // The app stays in the Dock after its window closes, and a click there opens a new one.
  public func applicationShouldHandleReopen(
    _ sender: NSApplication, hasVisibleWindows: Bool
  ) -> Bool {
    if editor == nil { openWindow() }
    return true
  }

  private func openWindow() {
    // Version 0.17 and earlier used the same folder, so the open document carries over.
    let supportFolder = URL.applicationSupportDirectory.appending(path: "Markdown Studio")
    let editor = EditorWindow(
      supportFolder: supportFolder, resourcesFolder: Bundle.main.resourceURL!, dataStore: .default()
    )
    editor.onClose = { [weak self] in self?.editor = nil }
    editor.load()
    self.editor = editor
  }
}
