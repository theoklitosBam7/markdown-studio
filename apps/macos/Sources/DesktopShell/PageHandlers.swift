import DesktopCore
import WebKit

/// Answers the requests for the private addresses in `AssetScheme`.
@MainActor final class AssetLoader: NSObject, WKURLSchemeHandler {
  private let desktop: Desktop
  private var loads: [ObjectIdentifier: Task<Void, Never>] = [:]

  init(desktop: Desktop) { self.desktop = desktop }

  func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
    guard let url = task.request.url else { return }
    let range = task.request.value(forHTTPHeaderField: "Range")
    loads[ObjectIdentifier(task)] = Task {
      let asset = await desktop.asset(for: url, range: range)
      // WebKit raises an exception when a stopped task gets an answer.
      guard !Task.isCancelled else { return }
      loads[ObjectIdentifier(task)] = nil
      task.didReceive(
        HTTPURLResponse(
          url: url, statusCode: asset.status, httpVersion: "HTTP/1.1", headerFields: asset.headers)!
      )
      task.didReceive(asset.body)
      task.didFinish()
    }
  }

  func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {
    loads.removeValue(forKey: ObjectIdentifier(task))?.cancel()
  }
}

/// Passes the messages of `bridge.ts` to the core. An HTML Preview can reach this handler too, so
/// it answers only the app itself.
@MainActor final class MessageHandler: NSObject, WKScriptMessageHandlerWithReply {
  private let desktop: Desktop

  init(desktop: Desktop) { self.desktop = desktop }

  func userContentController(
    _ controller: WKUserContentController, didReceive message: WKScriptMessage
  ) async -> (Any?, String?) {
    guard message.frameInfo.isMainFrame,
      message.frameInfo.securityOrigin.protocol == AssetScheme.app,
      let body = message.body as? String
    else { return (nil, "This page cannot use the desktop.") }
    do {
      return (String(decoding: try await desktop.reply(to: Data(body.utf8)), as: UTF8.self), nil)
    } catch {
      return (nil, error.localizedDescription)
    }
  }
}
