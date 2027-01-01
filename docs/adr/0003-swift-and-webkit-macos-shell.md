# Build the macOS app with Swift and the system WebKit

Most of the size of the Electron app was the browser engine that it carried. macOS already has one. We decided to replace Electron with `apps/macos`: a Swift window that shows the same Vue app in a `WKWebView`. The app is about 8 MB, and the installed Electron app 0.17.0 was 380 MB. `packages/app` stays shared with the web app. We rejected an interface in Blood, because it would need a second implementation of each feature. We also left Blood out of the file logic, because reading a file takes much less than a millisecond and the time goes to Live Preview.

Status: accepted

## Consequences

- The app needs macOS 15. Electron ran on macOS 13 and later, so users on 13 and 14 stay on version 0.17.0. `update-homebrew-tap.sh` sets the same minimum in the Homebrew cask.
- The package keeps the name `@markdown-studio/desktop`, so its version, changelog, and `desktop-v` tags continue.
- The page loads from a private address, `markdown-studio-app://local/`. There is no local server and no open port.
- `DesktopCore` has the files, validation, and access rules, with no window code. `DesktopShell` has the window, menus, panels, and PDF Export. The rules for each message are in Swift, and `packages/desktop-contract` has the channels and types that the page uses.
- WebKit ignores the header, footer, and page background of the CSS `@page` rule. The page sends them as data, and the app draws them with PDFKit. Page breaks differ from Electron.
- The app uses the same folder as before, `~/Library/Application Support/Markdown Studio`, so the last document, the Workspace Draft, and the Document Folders carry over. The theme, layout, editor display, and export settings do not, because the app cannot read Chromium's storage. Users start with the default settings and set them again. We rejected a copy of the settings in a file, because it would need one more Electron release before the switch.
- Cypress tests the Editor Workspace in Chrome. Only the Swift tests run it in WebKit, and WebKit changes with each macOS version.
