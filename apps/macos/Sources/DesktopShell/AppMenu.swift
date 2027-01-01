import AppKit
import WebKit

/// The commands that the app in the page runs. `AppCommand` in the desktop contract has the same.
enum AppCommand: String {
  case addFolder = "folder:add"
  case checkForUpdates = "update:check"
  case exportHtml = "document:exportHtml"
  case exportPdf = "document:exportPdf"
  case find = "editor:find"
  case openDocument = "document:open"
  case refreshFolders = "folder:refresh"
  case replace = "editor:replace"
  case saveDocument = "document:save"
  case saveDocumentAs = "document:saveAs"
}

@MainActor func makeAppMenu() -> NSMenu {
  let services = NSMenuItem(title: "Services", action: nil, keyEquivalent: "")
  services.submenu = NSMenu(title: "Services")
  NSApp.servicesMenu = services.submenu

  let windowMenu = menu(
    "Window",
    [
      item("Minimize", #selector(NSWindow.performMiniaturize), "m"),
      item("Zoom", #selector(NSWindow.performZoom)),
      .separator(),
      item("Bring All to Front", #selector(NSApplication.arrangeInFront)),
    ])
  NSApp.windowsMenu = windowMenu

  let bar = NSMenu()
  for submenu in [
    menu(
      "Markdown Studio",
      [
        item(
          "About Markdown Studio", #selector(NSApplication.orderFrontStandardAboutPanel(_:))),
        item("Check for Updates…", .checkForUpdates),
        .separator(),
        services,
        .separator(),
        item("Hide Markdown Studio", #selector(NSApplication.hide), "h"),
        item(
          "Hide Others", #selector(NSApplication.hideOtherApplications), "h", [.command, .option]),
        item("Show All", #selector(NSApplication.unhideAllApplications)),
        .separator(),
        item("Quit Markdown Studio", #selector(NSApplication.terminate), "q"),
      ]),
    menu(
      "File",
      [
        item("Open…", .openDocument, "o"),
        item("Add Folder…", .addFolder, "o", [.command, .shift]),
        item("Refresh Folders", .refreshFolders),
        item("Save", .saveDocument, "s"),
        item("Save As…", .saveDocumentAs, "s", [.command, .shift]),
        .separator(),
        item("Export as HTML…", .exportHtml, "h", [.command, .option]),
        item("Export as PDF…", .exportPdf, "p", [.command, .option]),
        .separator(),
        item("Close", #selector(NSWindow.performClose), "w"),
      ]),
    menu(
      "Edit",
      [
        item("Undo", Selector(("undo:")), "z"),
        item("Redo", Selector(("redo:")), "z", [.command, .shift]),
        .separator(),
        item("Find", .find, "f"),
        item("Replace", .replace, "h"),
        .separator(),
        item("Cut", #selector(NSText.cut), "x"),
        item("Copy", #selector(NSText.copy(_:)), "c"),
        item("Paste", #selector(NSText.paste), "v"),
        item("Select All", #selector(NSText.selectAll), "a"),
      ]),
    menu(
      "View",
      [
        item("Reload", #selector(WKWebView.reload(_:)), "r"),
        item("Force Reload", #selector(WKWebView.reloadFromOrigin(_:)), "r", [.command, .shift]),
        .separator(),
        item("Actual Size", #selector(EditorWindow.showActualSize), "0"),
        item("Zoom In", #selector(EditorWindow.zoomIn), "+"),
        item("Zoom Out", #selector(EditorWindow.zoomOut), "-"),
        .separator(),
        item(
          "Toggle Full Screen", #selector(NSWindow.toggleFullScreen), "f", [.command, .control]),
      ]),
    windowMenu,
  ] {
    let holder = NSMenuItem()
    holder.submenu = submenu
    bar.addItem(holder)
  }
  return bar
}

@MainActor private func menu(_ title: String, _ items: [NSMenuItem]) -> NSMenu {
  let menu = NSMenu(title: title)
  menu.items = items
  return menu
}

@MainActor private func item(
  _ title: String, _ action: Selector, _ key: String = "",
  _ modifiers: NSEvent.ModifierFlags = .command
) -> NSMenuItem {
  let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
  item.keyEquivalentModifierMask = modifiers
  return item
}

@MainActor private func item(
  _ title: String, _ command: AppCommand, _ key: String = "",
  _ modifiers: NSEvent.ModifierFlags = .command
) -> NSMenuItem {
  let item = item(title, #selector(EditorWindow.sendCommand), key, modifiers)
  item.representedObject = command
  return item
}
