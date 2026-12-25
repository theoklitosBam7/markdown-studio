# Markdown Studio

[![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/theoklitosBam7/markdown-studio)

A beautiful, modern Markdown editor with live preview, Mermaid diagram support, and a clean writing experience. Available as both a web app and a desktop application.

<p align="center">
  <a href="assets/promo.mp4">Watch the 8-second promo video</a>
</p>

## What is Markdown Studio?

Markdown Studio is a split-pane Markdown editor that lets you write on one side and see the rendered result instantly on the other. It supports the full CommonMark specification plus Mermaid diagrams for flowcharts, sequence diagrams, entity relationships, Gantt charts, and more.

**Key highlights:**

- Clean, distraction-free writing environment
- Real-time preview as you type
- Built-in diagram support via Mermaid
- Dark and light themes
- File management (open, save, save as)
- Read-only preview for self-contained HTML files
- Document Folder browsing in the desktop app
- Example templates to get you started
- Available as a web app, desktop application, or installable PWA

## Quick Start

### Web App (Recommended)

Use Markdown Studio instantly in your browser at **https://pwa.markdownstudio.eu/**

Features at a glance:

- **Live preview.** See your rendered Markdown as you type
- **Mermaid diagrams.** Create flowcharts, sequence diagrams, and more
- **PWA install.** Install as a standalone desktop app for offline use
- **Auto-save.** Drafts persist automatically between sessions

### Install as PWA

Install Markdown Studio as a standalone desktop app:

1. Visit https://pwa.markdownstudio.eu/ in Chrome, Edge, or Safari
2. Click the **Install** button in the toolbar or use your browser's install option (look for the install icon in the address bar)
3. Launch from your desktop or Start menu. It works offline.

**PWA features:**

- **Offline support.** Service worker caches the app for use without internet
- **Auto-save drafts.** Unsaved work persists to browser storage
- **Automatic updates.** New versions deploy automatically; a banner notifies you when an update is available
- **Native feel.** Runs in its own window, separate from the browser

### Run Locally via NPX (Offline option)

For local-only use without internet:

```sh
npx markdown-studio@latest
```

This serves the web build locally and opens your browser. The launcher is useful when you want a fully offline-capable instance without relying on the hosted URL.

Optional flags:

```sh
npx markdown-studio@latest --port 4173
npx markdown-studio@latest --host 127.0.0.1 --no-open
npx markdown-studio@latest --version
```

**Browser behavior:**

- Chromium browsers can use the File System Access API on `localhost`
- Other browsers fall back to the existing picker and download flows
- The server binds to `127.0.0.1` by default for security

### Download Desktop App

Markdown Studio is available as a native macOS application.

**Install via Homebrew (Recommended)**

If you have [Homebrew](https://brew.sh/) installed, this is the easiest way to install and update:

```sh
brew install --cask theoklitosBam7/tap/markdown-studio
```

To update to the latest version:

```sh
brew upgrade --cask theoklitosBam7/tap/markdown-studio
```

> [!NOTE]
> If you previously installed Markdown Studio by downloading the DMG directly, uninstall it first by dragging `Markdown Studio.app` from `/Applications` to the Trash before switching to the Homebrew install. Otherwise you may end up with two copies.

**Direct Download**

Get the macOS application from GitHub Releases:

**[Download the latest release](https://github.com/theoklitosBam7/markdown-studio/releases/latest)**

Download the `Markdown Studio-<version>-arm64.dmg` asset for Apple Silicon, open the DMG, and drag the app to your `/Applications` folder.

> [!IMPORTANT]
> **Action required for the macOS security warning**
>
> macOS may show a warning that `Markdown Studio.app` is **damaged and can't be opened**. This happens because the app is unsigned.
>
> **Fix.** Clear the quarantine attribute in Terminal:
>
> ```sh
> xattr -dr com.apple.quarantine /Applications/Markdown\ Studio.app
> ```
>
> **Alternative.** Open `System Settings`, then `Privacy & Security`, and allow the app to run from there.

### Development

Build and run the app locally from source:

**Web app:**

```sh
vp install
vpr dev
```

**Desktop app:**

```sh
vp install
vpr dev:desktop    # Development mode
vpr build:desktop # Production build
vpr dist:mac      # Create macOS distribution package (unsigned)
```

## Repository Maintenance

### Project language

`GLOSSARY.md` is the canonical project-language reference. Use its terms when naming concepts, writing documentation, opening issues, and describing changes. For example, prefer **Shortcut** over "keybind" or "hotkey", **Editor Workspace** over "page", and **Live Preview** over "preview pane" when those concepts match the change.

Architecture decisions live in [`docs/adr`](./docs/adr). Read the decision that covers a boundary before you change it. Coding conventions live in [`CODING_STANDARDS.md`](./CODING_STANDARDS.md), and the workflow rules live in [`AGENTS.md`](./AGENTS.md).

### Commit scopes and release notes

Release notes group commits by Conventional Commit scope. The `commit-msg` hook enforces the allowed scopes from `commitlint.config.ts`, and `scripts/generate-release-notes.mjs` maps them into release-note groups.

Recommended examples:

- `feat(editor): add keyboard shortcuts help`
- `fix(file-operations): preserve document identity on save`
- `docs(docs): clarify release-note scopes`
- `test(testing): cover shortcut dispatch rules`

The generator also normalizes alias scopes such as `app`, `markdown`, `electron`, and `workflows`. Those appear in older commits, and `commitlint` rejects them in new ones. When a change spans editing and preview, prefer `editor`, because `markdown` normalizes to `preview`.

### Labels

The canonical GitHub label taxonomy lives in `.github/labels.yml`. Labels are
triage and navigation signals only; they are not release-note inputs.

Maintainers can run the manual **Sync labels** workflow from GitHub Actions to
apply the taxonomy. Keep `dry_run` enabled for the first run to review the
planned creates and updates in the logs. Leave `delete_missing` disabled unless
you have already reviewed legacy labels such as `bug` and `enhancement` and
intentionally want to remove labels that are absent from `.github/labels.yml`.

## Features

### For Writers

- **Split-pane editor.** Write on the left, preview on the right
- **View modes.** Toggle between split view, editor-only, or preview-only modes
- **Live Markdown rendering.** See changes instantly as you type
- **HTML Document preview.** Open a `.html` or `.htm` file in a read-only sandboxed frame. Scripts stay off until you enable them for the active preview. Desktop previews load local styles, images, fonts, and media from the file's folder.
- **Readable code blocks.** Fenced code shows syntax highlighting and its language, and Live Preview adds Copy Code and optional line numbers
- **Mermaid diagram support.** Create flowcharts, sequence diagrams, ER diagrams, and Gantt charts using simple text syntax
- **Mathematical notation.** Write inline and display equations with TeX commands, and export them with their fonts
- **Theme switching.** Toggle between light and dark modes with smooth animated transitions
- **Document statistics.** Track word, character, line, and diagram counts in real time
- **Example documents.** Load pre-made templates to learn Markdown or Mermaid syntax
- **Copy to clipboard.** Quickly copy your Markdown source with visual feedback
- **PWA install support.** Install as a standalone desktop-like app from supported browsers
- **Auto-save drafts.** Web app automatically persists unsaved work to localStorage
- **Offline ready.** Service worker caching keeps the app usable without an internet connection
- **Document Folders.** Keep folders open in the desktop app and move between their Markdown files

### For Developers

- **Safe HTML rendering.** Content is sanitized with DOMPurify
- **File System Access API.** Open and save files directly in supported browsers
- **Line endings.** Saving keeps the line endings of a file. If you edit a file with mixed line endings, every line gets the most frequent one
- **Desktop file operations.** Native open, save, and save as in the Electron app
- **Constrained folder reads.** Every folder listing is resolved with `realpath` and confined to the folder the user opened
- **Scoped HTML preview assets.** Relative assets in desktop HTML previews use a per-preview grant confined to the HTML Document's folder
- **Responsive design.** Works on desktop and mobile devices
- **Keyboard shortcuts.** Efficient editing with familiar shortcuts
- **Scroll synchronization.** Source map tracking enables editor-preview sync
- **Service worker.** Offline caching and automatic update detection in the web app

## Usage

### Writing Markdown

Simply start typing in the editor pane. The preview pane updates automatically as you write.

### Navigating from the Live Preview to source

In Split mode, point at a rendered block to show its source gutter. A 2 px accent bar appears in the left margin of that block, with a line chip such as `L12` at the top. Select the chip to move the editor caret to the start of the block. The chip tooltip names the line and shows the exact-jump gesture.

Hold Cmd and click on macOS, or hold Ctrl and click on Windows and Linux, to jump to the word you clicked. Markdown Studio selects the matching word in the editor and flashes it briefly. If the target has no matching word, it moves the caret to the start of the block.

Double-click stays with the browser: it selects the word under the pointer and does not move focus to the editor.

While you edit, the dimmed gutter bar marks the block that holds the editor caret. Nested list items, list items inside blockquotes, and paragraphs inside blockquotes have their own source anchors.

To reveal the Live Preview selection from the keyboard, run **Reveal Live Preview Selection in Editor** from the Command Palette, or press `Cmd+Shift+L` on macOS or `Ctrl+Shift+L` on Windows and Linux. With no Live Preview selection, it reveals the first block in view. The Command is available in the Command Palette and the Keyboard Shortcuts help.

The line chip is not a Tab stop. Source Navigation is available in Split mode on desktop-width viewports only. Exports do not include gutters, chips, or source attributes.

### Switching View Modes

Click the view toggle buttons to switch between:

- **Editor.** Write without distractions
- **Split.** Side-by-side editing and preview, the default view
- **Preview.** Focus on the rendered output

The editor automatically adapts to your preferred layout.

### Resizing the editor and sidebar

In Split mode, drag the divider between the Markdown editor and Live Preview to change their widths. Select **Pane widths** to enter an editor percentage. Double-click the divider or choose **Reset to equal widths** to save a 50/50 split. With the divider focused, Left and Right Arrow change the editor share by one percentage point. Hold Shift to change it by five points. Home and End select the available minimum and maximum. Escape cancels an active drag.

When the sidebar is open on a desktop-width layout, drag its divider to change its width. Select **Sidebar width** to enter a width in pixels. Double-click its divider or choose **Reset sidebar width** to save the default 248 px width. The sidebar divider uses 10 px arrow steps, or 50 px with Shift. Home and End select its current minimum and maximum. The outline and the desktop-only Document Folder browser share one width and one reset. Resizing controls are not shown on mobile; mobile sizing remains unchanged.

Select **Apply** or press Enter to apply a value in either width panel. Click outside, select its close button, or press Escape to dismiss it without applying an unfinished value. Escape returns focus to the panel's trigger. Opening one width panel closes the other.

Window and sidebar limits can temporarily reduce the displayed widths. Markdown Studio keeps your saved choices and restores them when space returns. Each reset changes only its own preference.

### Changing editor display

Choose **Editor display** beside the desktop view and theme controls, from the mobile menu's Appearance group, or with **Editor display settings...** in the Command Palette. Changes apply as you edit. Use **Reset editor display** to restore all display defaults.

The defaults are 16 px text, a 1.7 line-height ratio, word wrap on, two spaces for Tab, and an 80-character writing column. The writing column is approximate: wide characters and tabs can use more than one character cell. Tab width changes how existing tab characters look and how many spaces future Tab presses insert. It does not rewrite existing text.

These preferences affect source editing only, not Live Preview or exported documents. On small or touch screens, the displayed font stays at least 16 px to prevent focus zoom. A smaller saved choice remains unchanged and applies again on a screen without that limit.

Typing in a numeric display setting, including composition input, does not change source Undo or Redo. To undo ordinary typing in a numeric setting, press Cmd+Z or Ctrl+Z in that setting. In the desktop app, **Edit > Undo** does not undo typing in a numeric setting.

Editor display preferences save in the current browser origin or desktop app profile. They do not sync between web and desktop, browser profiles, or open tabs. Resetting editor display changes only these preferences. Browser storage does not move between profiles, hosts, protocols, or ports. For the npm launcher, use the same host and an explicit port each time to restore saved preferences. Without `--port`, the launcher continues to select a random available port.

### Writing Code Blocks

Put the language after the opening fence, for example ` ```ts ` or ` ```python `. Live Preview and HTML and PDF Export highlight common languages and show the language name above the code. A block with an unknown language or no language shows as plain text.

Select **Copy** on a code block in Live Preview to copy its code. The copy contains only the code, without the language name or line numbers.

To show line numbers beside code blocks, open the Command Palette and run **Show Code Line Numbers in Live Preview**. Run **Hide Code Line Numbers in Live Preview** to remove them. Markdown Studio saves this choice on this device. Exports never show line numbers or the Copy control.

### Writing Math

Write TeX commands between dollar signs. Live Preview and HTML and PDF Export show the equations, and they work offline.

```markdown
The area of a circle is $A = \pi r^2$.

$$
x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
$$
```

Inline math uses single dollar signs. The opening `$` must have no space after it. The closing `$` must have no space before it and no digit after it, so `$5 and $10` stays text. Write `\$` for a dollar sign that must not start an equation.

Display math uses double dollar signs. Start it on its own line and leave nothing after the closing `$$`. It can contain blank lines. Inside a sentence, `$$...$$` still renders as display math, but Source Navigation goes to its paragraph. Dollar signs in inline code and code blocks stay text.

In a table, write `\vert` instead of `|`, because `|` ends the cell.

An invalid equation shows its source and an error, and the rest of the document still renders. Commands that add links, images, or HTML, such as `\href` and `\includegraphics`, are not available. See the [KaTeX documentation](https://katex.org/docs/supported.html) for the supported commands.

### Exporting Documents

Choose **Export HTML** or **Export PDF** from the Export menu, the Command Palette, or the desktop **File** menu. On mobile, choose **Export as HTML** from the menu. The export settings open before Markdown Studio writes any output. Select **Export** to continue, or **Cancel** to stop without creating a file.

The document title defaults to the file name and applies to one export. It does not change the suggested file name for HTML files or desktop PDFs. In the web app, your browser can use the title as the PDF file name. The dialog also lists equations and diagrams that could not be rendered. You can export anyway, and the document shows an error in place of each one.

Choose a **Light** or **Dark** document theme for HTML and PDF. The theme also applies to diagrams, and it does not depend on the theme of the app. Turn on **Table of contents** to add a list of links to heading levels 1 to 3 at the top of the document.

For PDF, you can print the document title in the header and page numbers in the footer. They need top and bottom margins of 8 mm or more. A title longer than 100 characters is shortened in the header. In the web app, they need a browser that supports page margin boxes, such as Chrome or Edge.

For PDF, the **Page Setup** controls the paper size (A4 or Letter), the orientation, and margins from 0 to 50 mm. The desktop app starts with Letter, portrait, and margins of 14 mm at the top and bottom and 12 mm at the sides. The web app starts with **Browser default**, which leaves the page to your browser's print settings. Those settings can also override a paper size you choose here.

All export settings except the document title save on this device, separately from Live Preview and editor display. Use **Reset to defaults** to restore the default settings and document title.

### Creating Diagrams

Choose **Insert Diagram** in the formatting toolbar or Command Palette. Select a flowchart, sequence diagram, entity relationship diagram, state diagram, Gantt chart, or mind map. Markdown Studio inserts a Mermaid block at the cursor or replaces the selected text. Type to change the first selected label. Press Escape before you choose a diagram to cancel.

You can also write Mermaid syntax in a fenced code block.

````markdown
```mermaid
flowchart TD
    A[Start] --> B{Decision}
    B -->|Yes| C[Action 1]
    B -->|No| D[Action 2]
```
````

Diagram labels can contain basic HTML tags such as `<b>`, `<i>`, and `<br>`, and math between `$$`. Most other HTML tags and `fa:` icon codes show as text.

Select **Expand** on a diagram in Live Preview. Drag the diagram or use the arrow keys to pan. Use `+` and `-` to zoom, `0` to fit the diagram, and `Esc` to close the viewer. Fullscreen is available on supported devices.

**Copy source** copies the Mermaid text without the code fences. **Jump to source** selects the full fenced block in the editor. **Download SVG** saves the diagram without changing the Markdown Document.

Supported diagram types include:

- Flowcharts
- Sequence diagrams
- Entity relationship diagrams
- Gantt charts
- And more

### Switching Themes

Click the theme toggle button in the toolbar to switch between light and dark modes. The transition includes a smooth circular reveal animation that emanates from the toggle button.

### Loading Examples

Click the "Examples" button in the toolbar to browse and load pre-made templates. Choose from:

- **Flowchart diagram.** Git feature branch workflow
- **Sequence diagram.** JWT authentication flow
- **Entity relationship diagram.** Blog platform database schema
- **Gantt chart.** Product launch timeline
- **Full kitchen-sink.** Complete Markdown feature demonstration
- **Mathematical notation.** Inline and display equations

The kitchen-sink example loads by default on first visit.

### File Operations

**Desktop App:**

- **Open.** Load an existing `.md`, `.markdown`, `.mdown`, `.txt`, `.html`, or `.htm` file from a native dialog
- **HTML preview.** Open an HTML file in a read-only frame. Scripts stay blocked until you use **Enable scripts for this preview**. Use **Disable scripts for this preview** to return to the static view. Forms, external network assets, and Source Navigation stay blocked in both states. Local CSS, images, fonts, and media load from the HTML Document's folder through a temporary grant.
- **Save.** Save the current Markdown Document
- **Save As.** Save with a new name or location
- **Clear.** Start fresh with an empty editor

The desktop asset grant ends when the HTML Preview closes or another document becomes active. The script control is available only in the desktop app. The choice is not saved. It ends when you disable it or when another HTML Document opens. Enabled scripts run in an opaque-origin frame with only `allow-scripts`. The main process blocks subframe navigation, and scripts cannot reach the parent DOM, the desktop bridge, or network APIs. The per-preview asset grant still confines file reads. Mermaid loaded from a CDN, like other libraries loaded from a CDN, needs network access and does not run in this preview. Use a bundled local Mermaid script through a relative `<script src>` instead. Remove CDN module imports because the preview does not rewrite them to the asset grant.

**Web App:**

- **Open.** Load `.md`, `.html`, or `.htm` files using the File System Access API (Chrome/Edge) or file picker
- **HTML preview.** Open an HTML file in a read-only frame. Scripts stay blocked in the browser runtime because it cannot enforce the frame navigation boundary. Self-contained files render best.
- **Save.** Save to previously opened file, or download if using the fallback
- **Save As.** Save with a new name (uses File System Access API when available, otherwise downloads)

### Browsing Document Folders

The desktop app can keep folders open so you can move between files without the system dialog.

1. Select **Add Folder…** in the Folders panel, from the File menu, or from the Command Palette.
2. Expand a folder to list its Markdown files.
3. Click a file to open it. The open document is highlighted in the tree.

The panel remembers the folders you added between sessions. It lists files with the `.md`, `.markdown`, `.mdown`, `.txt`, `.html`, and `.htm` extensions and hides dotfiles and `node_modules`.

Move through the tree with the arrow keys, expand and collapse with Left and Right, and open a file with Enter. `Cmd+Shift+E` shows the folder panel and `Cmd+Shift+O` adds a folder. Removing a folder from the panel leaves the open document alone.

If another program changes the open document, Markdown Studio reloads it when nothing is unsaved. When you have unsaved edits, it warns you instead, because saving would overwrite the other change.

## Development

### Project Structure

```
apps/
├── web/                   # Browser app workspace
│   ├── src/main.ts        # Web entry point
│   └── vite.config.ts     # Web Vite configuration
├── desktop/               # Electron desktop workspace
│   ├── src/main.ts        # Desktop renderer entry point
│   ├── electron/          # Electron main process code
│   │   ├── ipc/           # IPC handlers for documents and shell
│   │   ├── menu/          # Application menu configuration
│   │   ├── main.ts        # Electron entry point
│   │   └── preload.ts     # Preload script for secure IPC
│   └── electron.vite.config.ts
└── landing-page/          # Marketing site workspace

docs/adr/                  # Architecture decision records
cypress/                   # End-to-end tests for the Editor Workspace
.agents/skills/            # Agent skills used in this repository
.changeset/                # Pending release changesets

packages/app/              # Shared Vue application package
├── src/
│   ├── features/markdown/
│   │   ├── components/    # UI components (EditorPane, PreviewPane, Toolbar, FolderSidebar, etc.)
│   │   ├── composables/   # Business logic (useMarkdownEditor, useDocumentSession, useDocumentFolders)
│   │   └── types/         # TypeScript types for the markdown feature
│   ├── components/        # Shared UI components (ThemeToggle, ViewToggle, Modal, ToolbarButton)
│   ├── composables/       # Shared composables (useTheme, useThemeTransition, useDesktop)
│   ├── router/            # Vue Router configuration
│   ├── utils/             # Utility functions (escapeHtml, platform detection)
│   ├── App.vue            # Root component
│   └── createMarkdownStudioApp.ts

packages/desktop-contract/ # Shared desktop channel/types/validation contract
packages/cli/              # NPX launcher package
├── src/                   # CLI source code
├── public/                # Packaged web assets
└── dist/                  # Built CLI output
```

### Tech Stack

- **Vue 3.** Progressive JavaScript framework with Composition API
- **Vite.** Fast build tool and dev server
- **TypeScript.** Type-safe development
- **Vue Router.** Client-side routing
- **Marked.** Markdown parser and compiler
- **DOMPurify.** HTML sanitization
- **Mermaid.** Diagram generation from text
- **KaTeX.** Math rendering
- **Electron.** Cross-platform desktop app framework
- **Vite+.** Unified toolchain for dev, build, test, lint, and format
- **electron-builder.** Packaging and distribution
- **Vitest.** Unit testing framework through Vite+
- **Cypress.** End-to-end testing

### Available Scripts

```sh
# Development
vpr dev            # Start Vite dev server
vpr dev:desktop    # Start Electron in dev mode

# Building
vpr build          # Type-check and build all buildable workspace apps/packages
vpr build:npm      # Build and stage the npm launcher package
vpr build:desktop  # Build Electron bundles
vpr dist:mac       # Create unsigned macOS package

# Preview
vpr preview          # Preview production build
vpr preview:desktop  # Preview Electron build

# Testing
vpr test:unit     # Run unit tests across the workspace
vpr test:scripts  # Run the repository script tests
vpr test:e2e:dev  # Run Cypress in dev mode
vpr test:e2e      # Run Cypress against production build

# Quality
vpr type-check    # Run TypeScript type checking
vpr check         # Run formatting and lint checks
vpr lint          # Lint code
vpr format        # Format code and Markdown
vpr format:check  # Check formatting without writing changes

# Changesets
vpr changeset:status          # Show the pending changesets
vpr changeset:validate-scopes # Validate changeset package scopes
vpr changeset:pre:enter       # Enter prerelease mode on the next tag
vpr changeset:pre:exit        # Leave prerelease mode

# Dependencies
vp install            # Install dependencies (delegates to pnpm)
vp add <pkg>          # Add a dependency
vp remove <pkg>       # Remove a dependency
```

### Releases

The `Build macOS desktop release` pull request check runs for desktop code, shared app and IPC code, and build inputs such as the lockfile. The standalone `update-homebrew-tap.yml` workflow runs on Ubuntu and uses the DMG from an existing desktop release.

Release intent is tracked with Changesets, and only the shipped artifacts carry release versions:

- `@markdown-studio/desktop` for the macOS desktop app
- `markdown-studio` for the published npm package

Internal workspaces such as `@markdown-studio/app`, `@markdown-studio/web`, `@markdown-studio/desktop-contract`, and `@markdown-studio/landing` are implementation details and stay on `0.0.0`.

Maintainer flow:

1. Add a changeset in the pull request when the change affects a shipped artifact.
2. Merge the pull request to `main`.
3. GitHub Actions opens or updates a version pull request through `.github/workflows/version-packages.yml`.
4. Merge the version pull request once the release versions and changelog entries look correct.
5. Optionally run `.github/workflows/release-desktop.yml` and/or `.github/workflows/publish-npm.yml` with `dry_run=true` to validate the path without publishing. A desktop dry run can use any ref.
6. To release the desktop app, run `release-desktop.yml` with `dry_run=false` from `main`. The workflow checks the commit before it installs dependencies and builds. The protected publish job uploads both installers to a draft before it publishes the release. Prereleases leave the stable Homebrew cask unchanged.
7. To release the npm package, run `publish-npm.yml` from `main` with `dry_run=false`. The workflow installs and tests the tarball before it stages the same file on npm. After npm accepts it for staging, the workflow creates the Git tag and GitHub Release.
8. Review the staged version under **Staged Packages** on npmjs.com and approve it with 2FA to make it public. From a directory outside the repository, you can also run `npm stage list markdown-studio` and `npm stage approve <stage-id>`.

#### Recover an interrupted npm release

If npm accepted the tarball and GitHub failed to create the tag or release, keep the version private during recovery. A rerun cannot stage the same version while it is still pending. [npm staged publishing reference](https://docs.npmjs.com/cli/v11/commands/npm-stage/)

1. From outside the repository, run `npm stage list markdown-studio` to find the stage ID for the failed release. Run `npm stage reject <stage-id>` and complete the 2FA prompt.
2. Fix the cause of the GitHub failure. Rerun the original workflow run to use the same commit. The workflow reuses the release tag if it already points to that commit.
3. After the workflow succeeds, approve the new staged version with 2FA.

If the version is already public, complete the missing GitHub steps for the original commit. Use the Release App to create the tag if it is missing, then create the GitHub Release from that tag.

#### Set up staged npm publishing

1. In GitHub, create the `npm` environment and allow deployments from the `main` branch only.
2. Add `RELEASE_APP_CLIENT_ID` and `RELEASE_APP_PRIVATE_KEY` as secrets in that environment. The Release App needs write access to repository contents.
3. After the staged publishing workflow reaches `main`, configure its trusted publisher just before the first release. Complete the first publish within two days of creating the trust configuration. Run this command from a directory outside the repository.

   ```bash
   npm trust github markdown-studio --file publish-npm.yml --repo theoklitosBam7/markdown-studio --env npm --allow-stage-publish
   ```

4. In the npm package settings, remove the old direct-publish trust for `publish-npm.yml` and select **Require two-factor authentication and disallow tokens**.

#### Set up the desktop release environment

1. In GitHub, create the `desktop` environment and allow deployments from `main` only. Add required reviewers if releases need a second approval.
2. Add `RELEASE_APP_CLIENT_ID` and `RELEASE_APP_PRIVATE_KEY` as secrets in that environment. The Release App needs write access to repository contents.
3. Add `TAP_REPO_TOKEN` as an environment secret with repo scope for `theoklitosBam7/homebrew-tap`.
4. After both environments have their secrets, remove the repository copies of `RELEASE_APP_CLIENT_ID`, `RELEASE_APP_PRIVATE_KEY`, and `TAP_REPO_TOKEN`.

#### Recover an interrupted desktop release

If the GitHub Release succeeded and the Homebrew tap update failed, use the existing published DMG. Do not rerun `release-desktop.yml`, since a published release is immutable and already has its assets.

Run `update-homebrew-tap.yml` from `main` with `version` set to the published desktop version. The workflow derives the release tag, downloads the arm64 DMG that the cask serves, and updates the cask with its version and checksum. Only stable releases update the cask.

Scope changesets by user-visible impact:

- Use `@markdown-studio/desktop` for native desktop behavior, packaging, and Electron-only changes.
- Use `markdown-studio` for the browser launcher package and web experience published to npm.
- Use both package names when shared changes affect both shipped artifacts.

Artifact tags are created by the publish workflows:

- Desktop releases use `desktop-v<version>`
- npm publishes use `npm-v<version>`

GitHub Release notes are generated from the artifact changelogs, not from GitHub's default autogenerated notes:

- `desktop-v*` releases use the matching version section from `apps/desktop/CHANGELOG.md`
- `npm-v*` releases contain only the matching version section from `packages/cli/CHANGELOG.md`
- desktop release notes also list contributors and group commit subjects by scope
- alias scopes such as `app`, `markdown`, `electron`, `workflows`, `markdown-editor`, and `useDocumentActions` are normalized into the stable buckets above
- desktop release notes filter commits after scope normalization to exclude `cli`, `web`, and `other` scopes
- `chore(release): ...` commits are intentionally excluded from generated release notes

Prereleases should be prepared through Changesets prerelease mode. The manual publish workflows read the existing manifest versions and publish prereleases to the appropriate channels automatically.

Convenience commands for prerelease mode:

- `vpr changeset:pre:enter` enters prerelease mode using the `next` tag
- `vpr changeset:pre:exit` exits prerelease mode and returns future version PRs to stable releases

Dry-run behavior:

- `release-desktop.yml` still verifies the checked-out commit, installs dependencies, builds artifacts, checks that the DMG and ZIP exist and are non-empty, and generates release notes. It skips tag creation, GitHub release publishing, and Homebrew cask updates
- `publish-npm.yml` builds, packs, installs, and tests the npm package and generates release notes. It skips npm staging, tag creation, and GitHub release publishing

### Architecture Highlights

- **Composables-based architecture.** Logic is organized into reusable Vue composables such as useTheme, useMarkdownEditor, useDocumentSession, and useDocumentFolders
- **Feature-based folder structure.** Related components and logic live together in `packages/app/src/features/`
- **Desktop/web abstraction.** Clean separation between web and Electron APIs via useDesktop composable
- **Source map tracking.** Line-level mapping enables scroll synchronization between editor and preview
- **Theme transition system.** Smooth animated theme switches with useThemeTransition

## Browser Support

Markdown Studio works in all modern browsers that support:

- ES2020+
- CSS Grid and Flexbox
- CSS Custom Properties
- Clipboard API

## License

MIT
