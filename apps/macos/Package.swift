// swift-tools-version: 6.0
import PackageDescription

let package = Package(
  name: "MarkdownStudio",
  platforms: [.macOS(.v15)],
  targets: [
    // Files, validation, and access rules. It has no window code.
    .target(name: "DesktopCore"),
    // The window, menus, web view, and PDF export.
    .target(name: "DesktopShell", dependencies: ["DesktopCore"]),
    .executableTarget(name: "MarkdownStudio", dependencies: ["DesktopShell"]),
    .testTarget(
      name: "DesktopCoreTests", dependencies: ["DesktopCore"], exclude: ["message-cases.json"]),
    .testTarget(name: "DesktopShellTests", dependencies: ["DesktopCore", "DesktopShell"]),
  ]
)
