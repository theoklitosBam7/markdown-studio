import AppKit
import DesktopCore
import WebKit

/// The window that shows the Editor Workspace.
@MainActor final class EditorWindow: NSObject {
  let web: WKWebView
  let window: NSWindow
  var onClose: (() -> Void)?
  private let host = PanelHost()
  private var titleObserver: NSKeyValueObservation?

  init(supportFolder: URL, resourcesFolder: URL, dataStore: WKWebsiteDataStore) {
    let desktop = Desktop(
      supportFolder: supportFolder, resourcesFolder: resourcesFolder, host: host)
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = dataStore
    // The diagram viewer has a full screen button.
    configuration.preferences.isElementFullscreenEnabled = true
    let assets = AssetLoader(desktop: desktop)
    for scheme in [AssetScheme.app, AssetScheme.document, AssetScheme.preview] {
      configuration.setURLSchemeHandler(assets, forURLScheme: scheme)
    }
    let content = configuration.userContentController
    content.addScriptMessageHandler(
      MessageHandler(desktop: desktop), contentWorld: .page, name: "desktop")
    // The app cannot start without this file, and the build always adds it.
    let bridge = try! String(
      contentsOf: resourcesFolder.appending(path: "bridge.js"), encoding: .utf8)
    content.addUserScript(
      WKUserScript(source: bridge, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    web = WKWebView(frame: .zero, configuration: configuration)
    window = NSWindow(
      contentRect: .zero, styleMask: [.titled, .closable, .miniaturizable, .resizable],
      backing: .buffered, defer: false)
    super.init()

    host.desktop = desktop
    host.window = window
    web.navigationDelegate = self
    web.uiDelegate = self
    web.underPageBackgroundColor = NSColor(hex: "#f7f5f0")
    window.backgroundColor = web.underPageBackgroundColor
    window.contentView = web
    window.delegate = self
    window.isReleasedWhenClosed = false
    window.minSize = NSSize(width: 980, height: 720)
    window.setFrame(NSRect(x: 0, y: 0, width: 1440, height: 960), display: false)
    window.tabbingMode = .disallowed
    window.title = "Markdown Studio"
    window.center()
    titleObserver = web.observe(\.title) { [weak window] web, _ in
      MainActor.assumeIsolated {
        if let title = web.title, !title.isEmpty { window?.title = title }
      }
    }
  }

  func load() {
    web.load(URLRequest(url: URL(string: "\(AssetScheme.app)://local/")!))
  }

  func send(_ command: AppCommand) {
    web.evaluateJavaScript(
      "window.dispatchEvent(new CustomEvent('markdown-studio:command', { detail: '\(command.rawValue)' }))"
    )
  }
}

// MARK: Menu actions

/// The window passes a menu action to its delegate, so the items are off while no window is open.
extension EditorWindow: NSWindowDelegate, NSMenuItemValidation {
  @objc func sendCommand(_ item: NSMenuItem) {
    if let command = item.representedObject as? AppCommand { send(command) }
  }

  @objc func showActualSize(_ sender: Any?) { web.pageZoom = 1 }
  @objc func zoomIn(_ sender: Any?) { web.pageZoom = min(web.pageZoom + 0.1, 3) }
  @objc func zoomOut(_ sender: Any?) { web.pageZoom = max(web.pageZoom - 0.1, 0.5) }

  func validateMenuItem(_ item: NSMenuItem) -> Bool { window.attachedSheet == nil }

  func windowWillClose(_ notification: Notification) { onClose?() }
}

// MARK: Web view

extension EditorWindow: WKNavigationDelegate, WKUIDelegate {
  // The window waits for the page, so that it does not open empty.
  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    guard !window.isVisible, !window.isMiniaturized else { return }
    window.makeKeyAndOrderFront(nil)
    window.makeFirstResponder(web)
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load() }

  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async
    -> WKNavigationActionPolicy
  {
    let frame: NavigationFrame =
      switch action.targetFrame?.isMainFrame {
      case true?: .main
      case false?: .child
      case nil: .newWindow
      }
    return handleNavigation(action, in: frame) ? .allow : .cancel
  }

  func webView(
    _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
    for action: WKNavigationAction, windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    handleNavigation(action, in: .newWindow)
    return nil
  }

  /// Opens an external link in its program, and returns whether the web view can load the address.
  @discardableResult
  private func handleNavigation(_ action: WKNavigationAction, in frame: NavigationFrame) -> Bool {
    guard let url = action.request.url else { return false }
    switch decideNavigation(to: url, in: frame) {
    case .allow: return true
    case .block: return false
    case .openExternal(let url):
      host.openExternal(url)
      return false
    }
  }

  func webView(
    _ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
    initiatedByFrame frame: WKFrameInfo
  ) async -> Bool {
    let alert = NSAlert()
    alert.messageText = message
    alert.addButton(withTitle: "OK")
    alert.addButton(withTitle: "Cancel")
    return await alert.beginSheetModal(for: window) == .alertFirstButtonReturn
  }
}
