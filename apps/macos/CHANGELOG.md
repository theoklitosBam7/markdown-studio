# @markdown-studio/desktop

## 0.18.2

### Patch Changes

- 897fdcc: Markdown Studio downloads web app updates in the background and applies them after you close every open Markdown Studio tab or window.
  
  - Keep each open page on its current version so an update never interrupts writing.
  - Show the offline-ready notice only when the app becomes available offline for the first time.
  - Use a full-bleed app icon for installed apps and a shorter home-screen name.
  - Refresh the macOS app icon with the same artwork and standard icon margins.

## 0.18.1

### Patch Changes

- c33a331: Markdown Studio uses less memory at startup and when editing large documents.
  
  - Restore the open document before building Live Preview and preserve the initial scroll position.
  - Use the first Markdown pass to load Mermaid, KaTeX, and highlight.js only when the document needs them.
  - Load only shell highlighting rules when all labeled code blocks contain Bash commands or console sessions.
  - Skip transitions during the first screen update on macOS.
  - Render only line numbers near the visible text and simplify text measurement when no matches are highlighted.
  - Create dialog contents when a dialog opens and release them when it closes.
- 7398847: Markdown Studio removes the print view's `afterprint` listener when the view unmounts.
  
  - Remove the print view's `afterprint` listener when it unmounts, so a print that never finishes does not leave a listener behind.

## 0.18.0

### Minor Changes

- 717cef4: The macOS app uses the browser engine of macOS in place of Electron, so it is much smaller.
  
  - Reduce the size of the installed app from about 380 MB to about 8 MB.
  - Require macOS 15 or later. On macOS 13 and 14, stay on version 0.17.0.
  - Keep the last document, unsaved work, and Document Folders from the previous version.
  - Reset the theme, layout, editor display, and export settings to their defaults once.
  - Change where pages break in PDF Export.
  - Remove the developer tools from the View menu.

## 0.17.0

### Minor Changes

- 60a8c23: HTML and PDF Export can use a dark theme and add navigation to the document.
  
  - Choose a light or dark document theme, which also applies to diagrams.
  - Add a table of contents with links to the headings.
  - Print the document title in the PDF header and page numbers in the PDF footer.
  - Print short documents from the web app without a blank second page.
  - Explain in the export settings when the header and footer are not available.
- 946b73e: HTML and PDF Export open a settings dialog before they create any output.
  
  - Set the document title for each HTML or PDF Export.
  - Choose A4 or Letter, the orientation, and the margins for PDF Export, and keep the choice after restart.
  - Fill the page width inside the margins in printed and PDF output, where a fixed text width could override the side margins.
  - Reset the export settings to their defaults.
  - Show diagrams that could not be rendered before the export starts.
  - Show an error in the dialog when an export fails or the browser blocks the print window.
- 0ff72bb: Markdown Documents can contain inline and display equations.
  
  - Render TeX math between `$` and `$$` in Live Preview, HTML Export, and PDF Export.
  - Include the math fonts in exported files and for offline use.
  - Show an error next to the source of an invalid equation, and list it in the export settings.
  - Jump from an equation in Live Preview to its source.
  - Add a Mathematical notation example.
  - Export desktop PDFs from documents larger than 2 MB.
- 5580b89: Diagrams use Mermaid 13, which changes their appearance and some label content.
  
  - Draw diagrams with the simpler shapes, spacing, and Gantt chart colors of Mermaid 13.
  - Show the line and position of a syntax error in a diagram.
  - Show HTML tags in diagram labels as text, except basic tags such as `<b>`, `<i>`, and `<br>`.
  - Show `fa:` icon codes in diagram labels as text.
  - Render math in diagram labels with MathJax, and show an invalid equation as its source instead of an error.
  - Download SVG files with plain colors that other SVG viewers can show.

### Patch Changes

- 42c5134: Files with Windows line endings work correctly in the editor.
  
  - Replace the correct text, and select the correct match in Find.
  - Keep the line endings of the file when you save changes or restore unsaved work.
  - Use the most frequent line ending on every line when you save changes to a file with mixed line endings.
  - Select the clicked word in the editor, and show the correct line number next to the block.

## 0.16.0

### Minor Changes

- c36690d: Insert a Mermaid diagram from the formatting toolbar or Command Palette.
  
  - Choose a flowchart, sequence diagram, entity relationship diagram, state diagram, Gantt chart, or mind map.
  - Replace the selection or insert at the cursor and edit the selected label.
  - Undo or redo the insertion in one step.
- ff18c9f: Fenced code blocks show syntax highlighting, a language label, and a Copy Code control.
  
  - Highlight common languages in Live Preview and in HTML and PDF Export, with colors for light and dark themes.
  - Show the declared language above each fenced code block, and show unknown languages as plain text.
  - Copy the exact code of a block from Live Preview, with an announcement when the copy succeeds or fails.
  - Show or hide code line numbers in Live Preview from the Command Palette, and keep the choice after restart.
- 1615dee: Inspect Mermaid diagrams in an expanded viewer in Live Preview.
  
  - Pan and zoom with the pointer or keyboard, fit the diagram to the window, or enter fullscreen where supported.
  - Copy the Mermaid source, select the matching block in the editor, or download the diagram as SVG.
- 3c1b016: Redesign Source Navigation in Live Preview with a source gutter and exact word jumps.
  
  - Show a source gutter bar and line chip beside the hovered block, and a dimmed bar on the block that holds the editor caret in Split mode.
  - Jump to the clicked word with Cmd-click or Ctrl-click, and flash the matching word in the editor.
  - Add the "Reveal Live Preview Selection in Editor" Command with Cmd+Shift+L or Ctrl+Shift+L.
  - Give nested list items and blockquote content their own source anchors.
  - Return double-click in Live Preview to native word selection instead of jumping to source.

### Patch Changes

- dec5dc6: Markdown Studio reuses unchanged Mermaid diagrams when you edit a document.
  
  - Skip repeated rendering when only the surrounding text changes.
  - Keep arrows and styles linked to the correct diagram when a document repeats a diagram.
- 3c1b016: Show visible feedback on the Live Preview Copy button.
  
  - Change the Copy button text to Copied or Copy failed for two seconds, then restore Copy.

## 0.15.3

### Patch Changes

- d763158: Keep source Redo when typing in numeric editor display settings
  
  - Keep pending source Redo after composition input in Font size, Line height, Tab width, or Column width
  - Keep each numeric setting's range and error text in its screen reader description
  - Focus a numeric setting when its label is clicked

## 0.15.2

### Patch Changes

- dd93421: Keep HTML previews separate from Markdown drafts and editing
  
  - Cancel pending Workspace Draft writes when an HTML Document opens
  - Restore the previous Markdown Workspace View Mode within viewport limits
  - Prevent image-map links from navigating the HTML Preview frame
- 719c781: Preview self-contained HTML files in a read-only view
  
  - Open HTML files in the web and desktop apps
  - Render HTML in a sandboxed preview
  - Hide Markdown-only actions while an HTML file is active
- b23806d: Render local assets in desktop HTML Preview
  
  - Load relative styles, images, fonts, and media from an HTML Document's folder
  - Confine local asset reads to a per-preview grant with path and file type checks
  - Release each grant when its HTML Preview closes or another document becomes active
- 90ec02b: Allow HTML Preview scripts by choice
  
  - Add a desktop-only enable and disable control for scripts in the active HTML Preview
  - Keep scripts blocked by default and reset the choice when another HTML Document opens
  - Keep enabled scripts isolated from the parent app, network, and desktop bridge
  - Block subframe navigation from the Electron main process

## 0.15.1

### Patch Changes

- 73b4fad: Confirm before clearing a document.
  
  - Ask for confirmation before the Clear action replaces the current document
  - Apply the same guard on desktop and mobile
- 73b4fad: Dismiss transient controls with Escape consistently.
  
  - Close the formatting, rail, export, and width menus on Escape and restore focus to their triggers
  - Return focus to the editor when Find closes
- 73b4fad: Compact the Find/Replace bar.
  
  - Use labelled icon controls for navigation, close, and replace actions
  - Show the match count as a compact badge with an accessible label
  - Expand or collapse Replace from Find
- 73b4fad: Give the editor and preview more vertical space.
  
  - Remove the duplicate pane header rows and their counts
  - Keep the Source Navigation hint as a floating chip in Live Preview
  - Tighten the toolbar padding
- 73b4fad: Make formatting state match formatting commands.
  
  - Detect active formatting with the same ranges used to remove it
  - Keep a valid formatting span active when an unmatched token appears later in the document
- 73b4fad: Show formatting state in the editor toolbar.
  
  - Mark formatting buttons as pressed when the caret is inside the matching Markdown syntax
  - Show the current heading level in the heading control instead of resetting to Text
  - Remove the matching Markdown syntax when a formatting control is pressed again
  - Show common block formatting controls inline when the editor pane has room
- 73b4fad: Improve the mobile status bar and safe-area handling.
  
  - Keep the mobile status bar within the viewport without clipping the last statistic
  - Add plain CSS fallbacks before safe-area inset declarations
  - Add a viewport-height fallback for browsers without `dvh`
- 73b4fad: Fit Live Preview padding to the pane.
  
  - Scale the preview gutter with the pane width instead of using a fixed padding
- 73b4fad: Make Source Navigation visible in Live Preview.
  
  - Show a pointer cursor and hover outline on preview blocks that link back to the source
  - Add a double-click hint to the Preview pane header
- 73b4fad: Improve small-text legibility across the Editor Workspace.
  
  - Darken muted and faint text tokens to meet AA contrast in both themes
  - Raise component UI text to a 12px minimum
  - Hold that caption size in a shared token for future updates
- 73b4fad: Surface primary document controls in the toolbar and give the status bar one clear set of information.
  
  - Place labelled Open, Save, and Export controls in the desktop toolbar
  - Remove the GitHub link and the duplicate save state from the toolbar and status bar
  - Show words, characters, lines, diagrams, and real status together in the status bar

## 0.15.0

### Minor Changes

- 063a269: Add source editor display preferences with writing-focused defaults
  
  - Let writers adjust source font size, line height, word wrap, Tab width, and writing column width
  - Start new and existing installations with 16 px text, 1.7 line height, word wrap on, two-space tabs, and an 80-character writing column
  - Keep saved display preferences local to the current browser origin or desktop profile
  - Note that trusted, noncancelable composition input in a numeric setting can clear pending source Redo without erasing current document text
- 49dcf7d: Resize and remember the editor split and sidebar widths.
  
  - Resize the editor and Live Preview independently from the outline or Document Folder sidebar.
  - Remember each width separately and reset each one without changing the other.
  - Adjust widths with keyboard controls or compact percentage and pixel panels without dragging.
  - Dismiss width panels with an outside click, Escape, or a close button without applying unfinished values.
  - Explain dragging, reset, and keyboard resizing when hovering over a divider.
  - Keep layout save-error notices visible beside the width controls.

## 0.14.1

### Patch Changes

- 6b797fa: Make theme switching immediate in the desktop and web apps.
  
  - Remove the full-window theme reveal
  - Prevent gradual color changes during theme switches

## 0.14.0

### Minor Changes

- 6076db3: Add Document Folder browsing to the desktop app
  
  - Browse and refresh Markdown file listings, then open a document in the Editor Workspace
  - Remember opened folders between sessions and restore the active document's location in the tree
  - Remove missing folders from the saved list without closing the active document
  - Preserve the active document and Workspace Draft when a folder file open is cancelled
  - Check opened documents for external changes on focus and before Save
  - Reload clean documents that changed on disk and ask before overwriting changes from a dirty document
  - Recreate a missing document when it is saved

## 0.13.0

### Minor Changes

- 4bfb4f0: Redesign the Editor Workspace with a workspace rail, light and dark themes, numbered source lines, and Markdown formatting tools.
  
  - Keep document, export, view-mode, and mobile actions available
  - Show workspace navigation and document status
  - Offer numbered lists, blockquotes, code blocks, and horizontal rules in the More menu
- 4bfb4f0: Make the mobile Editor Workspace header fit one row on phones
  
  - Show the document name, save state, outline toggle, and view switch in a single header row
  - Move the theme switch and document actions into grouped action sheet sections
  - Keep the action sheet Cancel button visible and move focus into the sheet when it opens
  - Size header, toolbar, and editor controls for touch and stop iOS focus zoom
  - Keep the compact shell on landscape phones and honor device safe areas

## 0.12.2

### Patch Changes

- 376631a: Standardize desktop and browser runtime tooling on Vite+
  
  - Align desktop build, preview, and packaging workflows with Vite+
  - Align browser application and npm launcher workflows with Vite+
  - Consolidate formatting, linting, and test execution under the unified toolchain

## 0.12.1

### Patch Changes

- 3133611: Improve desktop development updates

  - Update renderer changes without a full reload during development
  - Preserve reliable desktop builds and previews

- e52d733: Improve dependency boundary validation across the editor

  - Keep shared editor types available across desktop and browser builds
  - Detect unresolved TypeScript imports during boundary validation

- 88af3a7: Raise the minimum supported Node.js version to 24.15.0

  - Require Node.js 24.15.0 or newer for the desktop app and npm package
  - Pin development and CI environments to Node.js 24.18.1

## 0.12.0

### Minor Changes

- b2842a3: Highlight the active line in the Editor Workspace

  - Follow the editor cursor with a theme-aware active-line highlight
  - Keep the active line visible while navigating, scrolling, and selecting text
  - Preserve a muted active-line highlight when editor focus moves elsewhere

- 1bf02bd: Add a collapsible document outline for navigating Markdown headings

  - Show H1–H6 headings with hierarchical indentation and active-position highlighting
  - Navigate the editor cursor when an outline heading is selected
  - Provide animated desktop and full-width mobile outline layouts

- e2059a0: Add image drag and drop to saved Markdown Documents

  - Save dropped images in a managed `.markdown-studio/assets` folder
  - Insert relative Markdown image links at the editor cursor
  - Display managed images in Live Preview and desktop PDF exports
  - Highlight the Editor Workspace while a supported image is dragged over it

## 0.11.0

### Minor Changes

- b4ad09d: Make task list checkboxes interactive in the Live Preview

  - Toggle task checkboxes directly from the Live Preview
  - Update the matching Markdown source immediately
  - Preserve independent task states and undo support

### Patch Changes

- b158b4f: Show the product name in the desktop application menu

  - Replace the internal package name in the About menu item with Markdown Studio

## 0.10.0

### Minor Changes

- 504d6dc: Add table insertion via the Command Palette in the Editor Workspace.

  - Insert a GFM table at the current cursor position from the Command Palette
  - Use the new "Insert Table" command while editing

- a0e9b03: Add custom row and column selection when inserting a table.

  - Choose any table size from 1 to 50 rows and columns
  - Open the dimension picker from the Command Palette or the toolbar

- b52cd00: Add an Insert Table button to the editor toolbar.

  - Insert a table from the new toolbar button
  - Use the toolbar button as a shortcut for table insertion

## 0.9.0

### Minor Changes

- 2d770d6: Add keyboard shortcuts help overlay

  - Add useShortcuts composable for declarative shortcut binding and dispatch
  - Add ShortcutsHelp modal with grouped shortcut display
  - Replace ad-hoc keydown handling in workspace controller with normalized binding system
  - Add toolbar button and mobile menu item to trigger the shortcuts help overlay

## 0.8.1

### Patch Changes

- 20c2dff: Decouple Homebrew tap updates from immutable desktop releases

  - Add a manual Homebrew tap update workflow for published desktop releases
  - Keep release publishing successful when the best-effort tap update fails
  - Allow tap updates to be retried without recreating desktop release tags

## 0.8.0

### Minor Changes

- 180639e: Add Homebrew Cask distribution channel for macOS

  - Detect Homebrew install via marker file and show upgrade command in UpdateBanner
  - Add IPC channel for install-method detection through desktop contract
  - Auto-update Homebrew tap repo in CI release workflow
  - Add ADR-0001 documenting the distribution decision

## 0.7.0

### Minor Changes

- cbc3457: Add a keyboard-first command palette to the editor workspace

  - Add searchable workspace commands for document, editor, view, theme, export, and examples workflows
  - Add an accessible command palette overlay with keyboard navigation, disabled reasons, and current-state markers
  - Add shortcut label formatting and focused command palette tests

### Patch Changes

- 6baa5e4: Update tooling and dependencies across the monorepo

  - Migrate shared devDependencies to pnpm catalogs for version consistency
  - Bump Node.js engine requirement to >=22.12.0 and add .node-version pin
  - Update CI workflows to use .node-version for Node resolution
  - Expand .npmrc with workspace, peer dependency, and performance settings
  - Bump core dependencies (Vue 3.5.34, Vite 8.0.11, Vitest 4.1.5, Electron 41.5.1, and others)

- f5c9c53: Extract shared draft persistence debounce logic into reusable composable

  - Introduce `useDebouncedDraftPersistence` with adapter interface to consolidate duplicated debounce, generation-tracking, and flag logic
  - Eliminate double JSON.stringify on the web write path by passing pre-serialized string to adapters

- dcf6517: Replace find dispatch with direct method API

  - Replace `EditorWorkspaceFindAction` discriminated union with `EditorWorkspaceFindApi` interface
  - Expose named methods (`open`, `close`, `setQuery`, etc.) instead of `dispatch(action)`
  - Remove unused state properties from `EditorWorkspaceState`

- c25a5f2: Extract rendered Markdown Document domain module and add project glossary

  - Introduce `rendered-document/` module consolidating preview rendering, export rendering, sanitization, Mermaid export, source marker cleanup, standalone HTML assembly, and export filename helpers
  - Move `renderMarkdownWithSourceMap` from composables into the rendered-document module
  - Retain `utils/renderMarkdownDocument` as a compatibility wrapper for existing consumers
  - Add CONTEXT.md with domain glossary establishing shared vocabulary (Markdown Document, Rendered Markdown Document, Product Surface, Runtime, Workspace Draft, etc.)

## 0.6.0

### Minor Changes

- e63259f: Restore unsaved desktop edits after reloads or restarts

  - Persist the active desktop document draft while it has unsaved edits
  - Restore unsaved desktop edits before falling back to the last opened file
  - Clear stale desktop drafts after successful saves and intentional document changes

- 8d09ef2: Persist and restore the last opened document across desktop app restarts

  - Add two new IPC channels (`documents:restoreLastOpened`, `documents:clearLastOpened`)
  - Persist last opened file path to `document-state.json` in Electron's `userData` directory
  - Restore the previously opened file on desktop startup
  - Skip web draft fallback when running in desktop mode

## 0.5.0

### Minor Changes

- 76f723d: Add desktop app icons

  - Add Windows icon (icon.ico) with multi-resolution support (16, 32, 48, 256)
  - Add Linux/macOS icon (icon.png, 1024×1024)
  - Configure electron-builder to use build/icon resources
  - Add generate-desktop-icons script for regenerating from logo.svg

### Patch Changes

- b1f3c7d: Move document lifecycle workflows into workspace controller

  - Add `loadExampleDocument()` action to document session with proper state clearing, ensuring status bar correctly shows example title instead of stale file information
  - Add stable `id` field to Example type for reliable example selection
  - Move document lifecycle orchestration (open, save, startNew, restoreDraft, loadExample) into `useEditorWorkspaceController` with consistent focus management after every action
  - Change example selection from title-based to ID-based lookup for stability
  - Add warning for unknown example IDs without side effects
  - Ensure examples modal closes only after successful load

- cd43cd0: Refactor find/replace workflow into editor workspace controller

  - Move find/replace orchestration behind `useEditorWorkspaceController()` boundary
  - Replace individual state exports with unified `findState` computed property
  - Add `workspace.find.dispatch()` action pattern for all find/replace operations
  - Remove view-level coordination between composables and component refs
  - Reduce coupling between MarkdownStudioView, useFindReplace, and imperative pane calls

- d9fc89d: Refactor markdown workspace with controller boundary

  - Introduce `useEditorWorkspaceController` for workspace orchestration
  - Define shared editor and preview pane adapter interfaces
  - Move route view coordination behind controller state and APIs
  - Reuse shared workspace types in pane and toolbar components
  - Add controller-focused tests for shortcuts, sync, and draft restore

- 8ca635b: Internalize workspace controller lifecycle

  - Move `start()`/`stop()` calls from MarkdownStudioView.vue into `useEditorWorkspaceController` via `onMounted`/`onUnmounted`
  - Harden lifecycle with idempotency guards (`isStarted` flag) and comprehensive error-path cleanup
  - Replace `setTimeout(0)` with `nextTick()` for deterministic editor focus after loading examples
  - Capture editor adapter references before async operations to prevent TOCTOU issues
  - Add null-detach pattern for adapter refs when components unmount
  - Extract shared types to `types/common.ts` with barrel re-exports
  - Add tests for auto-start lifecycle, desktop command subscription cleanup, and idempotency

## 0.4.1

### Patch Changes

- 33e7e78: Fix update banner showing incorrect version format with desktop- prefix (e.g., vdesktop-v0.4.0 instead of v0.4.0)

## 0.4.0

### Minor Changes

- a112de5: Add find and replace functionality to the editor
  - Add FindReplaceBar component with search input and replace controls
  - Add MatchOverlay component for highlighting search matches in the editor
  - Implement useFindReplace composable for managing search state and operations
  - Add keyboard shortcuts (Cmd/Ctrl+F for find, Cmd/Ctrl+H for replace)
  - Support case-sensitive and case-insensitive search
  - Add replace single occurrence and replace all functionality
  - Show match count and current match index
  - Add desktop IPC channel for programmatic text insertion
  - Integrate find/replace actions into desktop application menu

### Patch Changes

- 33eece6: Hide export popover when menu is closed

  - Add CSS rule to prevent the export popover from being visible when the details element is not in open state.
  - This ensures the popover is properly hidden during transitions and when closed via outside click.

- d6da00f: Fix export menu not closing when clicking outside

## 0.3.1

### Patch Changes

- bb833f3: Normalize desktop-v prefix in semver comparison for consistent desktop release versioning

## 0.3.0

### Minor Changes

- f6a5fa6: Add HTML and PDF export via IPC channels with dialog-based file saving
- bf1193f: Add update checker with semver support for detecting and notifying users of app updates

### Patch Changes

- 100b613: Adopt Changesets-based artifact versioning for the desktop and npm releases.
