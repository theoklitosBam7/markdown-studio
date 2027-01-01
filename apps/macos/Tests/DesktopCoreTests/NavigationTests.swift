import Foundation
import Testing

@testable import DesktopCore

@Suite struct NavigationTests {
  private func decide(_ url: String, _ frame: NavigationFrame) -> NavigationDecision {
    decideNavigation(to: URL(string: url)!, in: frame)
  }

  @Test func keepsTheAppInTheMainFrame() {
    #expect(decide("markdown-studio-app://local/", .main) == .allow)
    #expect(decide("markdown-studio-app://local/#/", .main) == .allow)
    #expect(decide("markdown-studio-app://local/assets/app.js", .main) == .block)
    #expect(decide("markdown-studio-app://other/", .main) == .block)
  }

  @Test(arguments: [NavigationFrame.main, .newWindow])
  func opensAWebLinkInTheBrowser(frame: NavigationFrame) {
    for link in ["https://example.com/a", "http://localhost:3000/", "mailto:someone@example.com"] {
      #expect(decide(link, frame) == .openExternal(URL(string: link)!))
    }
  }

  @Test(arguments: [NavigationFrame.main, .newWindow, .child])
  func blocksLinksToFilesAndScripts(frame: NavigationFrame) {
    for link in ["file:///etc/hosts", "javascript:alert(1)", "markdown-studio-preview://local/a"] {
      #expect(decide(link, frame) == .block)
    }
  }

  @Test func keepsAPreviewInItsFrame() {
    #expect(decide("about:blank", .child) == .allow)
    #expect(decide("about:srcdoc", .child) == .allow)
    #expect(decide("https://example.com/", .child) == .block)
    #expect(decide("markdown-studio-app://local/", .child) == .block)
  }
}
