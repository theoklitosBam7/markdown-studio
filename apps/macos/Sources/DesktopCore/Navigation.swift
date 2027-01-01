import Foundation

public enum NavigationFrame: Sendable { case child, main, newWindow }

public enum NavigationDecision: Equatable, Sendable {
  case allow
  case block
  case openExternal(URL)
}

/// The window shows only the app, and an HTML Preview cannot leave its frame.
public func decideNavigation(to url: URL, in frame: NavigationFrame) -> NavigationDecision {
  switch frame {
  case .child:
    return ["about:blank", "about:srcdoc"].contains(url.absoluteString) ? .allow : .block
  case .main where url.scheme == AssetScheme.app && url.host() == "local" && url.path() == "/":
    return .allow
  case .main, .newWindow:
    return isExternal(url) ? .openExternal(url) : .block
  }
}
