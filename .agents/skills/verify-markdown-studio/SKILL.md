---
name: verify-markdown-studio
description: Drive the real Markdown Studio web app (Editor Workspace) in a browser to prove user-facing behavior. Use when a task needs verification of editing, Live Preview, open/save, Command Palette, Find, Export, examples, themes, or the mobile layout, and when a change claims to fix or add any of those.
---

# Verify Markdown Studio

Drive the running app the way a user does: launch it, interact through the browser, and capture evidence. Markdown Studio is a Vue 3 Markdown editor. This skill targets the web app in `apps/web` (the Editor Workspace). The desktop app shows the same page in WebKit, so web proof covers most editor behavior; the behavior of the Swift app itself is out of scope here. The landing page (`apps/landing-page`) and the npm launcher (`packages/cli`) are separate surfaces.

Read `features/README.md` before driving, then use the matching feature file as the recipe. The map is the maintained list of what to verify; a proof that hits one easy entry point is not complete when the map lists others. Use `agent-browser` for interactive browser drives. Keep desktop shell checks separate from web proof.

## Launch

Run all commands from the repo root. Use the Vite+ binaries at `./node_modules/.bin/` (`vp`, `vpr`, `cypress`); the repo requires Vite+, not bare npm.

Always set `VITE_DISABLE_PWA=true`. Without it the build registers a service worker and a repeat drive can load stale assets.

Pick a port first. Check it is free, and use the same port for the whole run:

```bash
lsof -nP -iTCP:4175 -sTCP:LISTEN   # empty means free
```

Two launch modes:

- Dev server, fast start, best for interactive drives:

  ```bash
  VITE_DISABLE_PWA=true ./node_modules/.bin/vp -C apps/web dev --port 4175 > /tmp/markdown-studio-verify-server.log 2>&1 &
  echo $!   # record this PID for cleanup
  ```

- Built preview, release-faithful, matches what CI's Cypress run tests. Slower: build first.

  ```bash
  VITE_DISABLE_PWA=true vpr build:web
  VITE_DISABLE_PWA=true ./node_modules/.bin/vp -C apps/web preview --port 4175 > /tmp/markdown-studio-verify-server.log 2>&1 &
  echo $!
  ```

Ready when `curl -fsS http://localhost:4175/` returns HTML whose title is `Markdown Studio`. The log line `Local: http://localhost:4175/` is the same signal.

Dev mode injects a Vue Devtools toggle at the page edge; the built preview has none. Seeing that toggle means you are on a dev server, not a built one.

Teardown lives in Cleanup below.

## Doctor

Run this before driving, and again whenever anything looks wrong. It answers "is this instance worth driving?"

```bash
# 1. The port answers and serves this app
curl -fsS http://localhost:4175/ | grep -o '<title>[^<]*</title>'   # expect <title>Markdown Studio</title>

# 2. Which kind of server is it
curl -fsS http://localhost:4175/ | grep -oE '/src/main\.ts|/assets/index-[^"]+\.js'
# /src/main.ts  -> dev server
# /assets/*.js  -> built preview

# 3. The listener belongs to this run
lsof -nP -iTCP:4175 -sTCP:LISTEN
ps -o pid,ppid,args -p <listener PID>
```

If the listener's parent chain does not reach the launch PID, someone else owns the port. Do not drive that instance and do not kill it. Pick another port and relaunch.

## Drive

Two paths. Use Path A for interactive verification; use Path B for repeatable scripted proof and for anything needing browser-API stubs.

### Path A: agent-browser

Load the `agent-browser` core guide before using the CLI. Open `http://localhost:4175/`, inspect the accessibility snapshot, and use its element references to click, type, and send real key events. Capture screenshots and read visible DOM state or localStorage for evidence. Save evidence under `/tmp/markdown-studio-verify/<RUN_ID>/`.

Never click `Open` or `Save` in this path. They open native file dialogs or trigger real downloads, and an agent cannot control either. Verify those flows with Path B.

### Path B: Cypress

Cypress is the repo's scripted harness. Specs live in `cypress/e2e/`, including `markdown-studio.cy.ts` for browser-API stub patterns and `html-preview.cy.ts` for HTML Documents. Read the matching spec before writing a new spec.

Cypress `type` sends synthetic events, and native Undo history ignores them. For Undo/Redo proof, send trusted input through `Cypress.automation('remote:debugger:protocol', ...)`, which works only in Chromium; scope those tests with `{ browser: '!firefox' }`. Leave a numeric display setting by focusing another control. `editor-display-preferences.cy.ts` has the `sendBrowserInput` and `leavePendingSourceRedo` helpers.

With a server already running (Path A's launch or the doctor check), run one temporary spec:

```bash
./node_modules/.bin/cypress run --e2e --config baseUrl=http://localhost:4175 --spec cypress/e2e/tmp-verify.cy.ts
```

Or run the full repo command, which builds the web app, starts its own server on port 4175, and runs every spec:

```bash
vpr test:e2e
```

The temp spec is scratch: delete it after the run. Cypress writes videos and screenshots to `cypress/videos/` and `cypress/screenshots/` (both gitignored).

### Stable handles

Real selectors from the app, in order of preference (ARIA and data attributes beat classes):

| Handle                   | Selector                                                                                |
| ------------------------ | --------------------------------------------------------------------------------------- |
| Editor text area         | `.editor-pane textarea`                                                                 |
| Live Preview pane        | `.preview-pane`                                                                         |
| Preview scroll container | `.preview-scroll`                                                                       |
| Rendered document root   | `.rendered-md`                                                                          |
| Source-mapped block      | `.rendered-md [data-source-start]`                                                      |
| Mermaid diagram          | `.mermaid-wrap svg` (async; poll for it, it can take seconds)                           |
| File actions             | `button[aria-label="Open document"]`, `button[aria-label="Save document"]`              |
| Document Identity        | `.toolbar__document strong`                                                             |
| View mode toggle         | `.toolbar__desktop-controls [data-mode="editor"], .toolbar__desktop-controls [data-mode="split"], .toolbar__desktop-controls [data-mode="preview"]` |
| Document actions menu    | `button[aria-label="Document actions"]`, items `button[aria-label="Load examples"]`, `button[aria-label="Clear document"]` |
| Export menu trigger      | `button[aria-label="Export document"]`                                                  |
| Export menu              | `.toolbar__export-menu [role="menu"]`, items `button[aria-label="Export HTML"], button[aria-label="Export PDF"]` |
| Command Palette          | Ctrl+K, then `.command-palette__input`, `.command-palette__option`                      |
| Find bar                 | `.find-replace-bar__input`                                                              |
| Status bar               | `.status-bar`, `.status-bar .status-item`                                               |
| Theme toggle             | `button[aria-label="Switch to dark mode"]`, state on `html[data-theme]`                 |
| Mobile toolbar           | `.mobile-toolbar-actions`, mode buttons `[data-mode="editor"]`, `[data-mode="preview"]` |
| Mobile menu              | `button[aria-label="Menu"]`, items `.mobile-action-sheet__action`                       |
| HTML Preview             | `.html-preview`, `iframe[title="HTML preview"]`, `.html-preview__notice`                |
| Desktop script opt-in    | `.html-preview__scripts-toggle` (desktop only)                                          |
| Dialogs                  | `[role="dialog"]`, close via `button[aria-label="Close dialog"]`                        |
| Numeric display setting  | `iframe[title="<label>"]`, then `input[aria-label="<label>"]` in its `contentDocument`; Cypress `cy.numericSetting(label)` |

### State the app keeps in the browser

| Key                                    | Meaning                                                         |
| -------------------------------------- | --------------------------------------------------------------- |
| `markdown-studio:web-draft`            | Workspace Draft; restores into the editor automatically on load |
| `markdown-studio-theme`                | Theme choice                                                    |
| `markdown-studio:print-export:<jobId>` | PDF export payload for the `/export/print?job=<id>` route       |
| `markdown-studio:workspace-split-ratio` | Editor share of the editor and Live Preview widths, default `0.5` |
| `markdown-studio:workspace-sidebar-width` | Sidebar width in CSS pixels, default `248` |
| `markdown-studio:editor-display-preferences` | Source editor display preferences, local to this browser origin |
| `markdown-studio:live-preview-code-line-numbers` | Whether Live Preview shows code line numbers, default `false` |

Clear `markdown-studio:web-draft` for a clean slate, or the editor may start with content from an earlier session.

## Evidence

Write every artifact for a run to `/tmp/markdown-studio-verify/<RUN_ID>/`, where `RUN_ID` is a timestamp such as `20260829-153312`. Evidence survives cleanup; the skill deletes servers and scratch files, never this directory.

Proof standards:

- Exercise the real user path: type in the editor, click the toolbar, press the Shortcut. Do not call internal stores or test-only hooks; the app has no test-only endpoints.
- Capture the action and the resulting state, not just the final screen. For example, record the typed text and the rendered heading, then the screenshot.
- Verify side effects next to what is visible: localStorage keys after a draft save, the download stub's captured blob in Cypress, the print popup URL and payload for PDF export.
- Name the feature ID from the map and the entry point used in every artifact. A skipped entry point is not verified through a different path; report it as skipped with the reason.

## Cleanup

Kill only what this run started:

```bash
kill "$SERVER_PID"                    # the PID recorded at launch
sleep 1
lsof -nP -iTCP:4175 -sTCP:LISTEN     # must be empty
```

If the port is still held by the launched server after the kill, kill the PID that `lsof -t -i :4175 -sTCP:LISTEN` prints. Never kill by process name, and never kill a PID the doctor flagged as foreign. Delete scratch Cypress specs written for the run. Keep `/tmp/markdown-studio-verify/<RUN_ID>/` intact; after cleanup, confirm the evidence files are still there.
