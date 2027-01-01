import Foundation
import Testing

@testable import DesktopCore

/// Messages that the page can send, and the error that each bad one must give.
nonisolated(unsafe) private let messageCases: [[String: Any]] = {
  let file = URL(filePath: #filePath).deletingLastPathComponent()
    .appending(path: "message-cases.json")
  let data = try! Data(contentsOf: file)
  return try! JSONSerialization.jsonObject(with: data) as! [[String: Any]]
}()

@Suite struct MessageTests {
  @Test(arguments: messageCases.map { $0["name"] as! String })
  func checksTheMessage(name: String) throws {
    let messageCase = try #require(messageCases.first { $0["name"] as? String == name })
    let message = try JSONSerialization.data(
      withJSONObject: ["channel": messageCase["channel"]!, "payload": messageCase["payload"]!])

    var error: String?
    do { _ = try DesktopRequest(message: message) } catch let failure {
      error = failure.localizedDescription
    }

    #expect(error == messageCase["error"] as? String)
  }

  @Test func refusesAnUnknownChannel() {
    #expect(throws: DesktopError.self) {
      try DesktopRequest(message: Data(#"{"channel":"documents:delete"}"#.utf8))
    }
  }
}
