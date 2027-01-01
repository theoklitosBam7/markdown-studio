# Repository Instructions

## Coding standards

Read [CODING_STANDARDS.md](./CODING_STANDARDS.md) before you write or change code, and check the changed code against it before you finish.

## Project map

Markdown Studio is a Vue 3 Markdown editor with Live Preview and Mermaid diagrams. It ships as a macOS desktop app, a web app, and an npm launcher.

- `apps/web` (`@markdown-studio/web`) mounts the Editor Workspace in the browser.
- `apps/macos` (`@markdown-studio/desktop`) is the macOS desktop app in Swift and WebKit; see [ADR 0003](./docs/adr/0003-swift-and-webkit-macos-shell.md). `Sources/DesktopCore` owns files, validation, and access rules, `Sources/DesktopShell` owns the window, and `src/bridge.ts` connects the page to them.
- `apps/landing-page` (`@markdown-studio/landing`) is the marketing site.
- `packages/app` (`@markdown-studio/app`) holds shared Vue code: components, composables, features, layouts, router, services, stores, and views.
- `packages/desktop-contract` (`@markdown-studio/desktop-contract`) holds the contract between the page and the desktop app: channel names, types, and the desktop API.
- `packages/cli` (`markdown-studio`) is the published npm package and browser launcher.
- `cypress/e2e` holds end-to-end tests.

The boundary rules in `vite.config.ts` enforce the module structure. A feature does not import another feature, and a view orchestrates features instead of reaching into stores or services. Layouts, UI components, global stores, and the router each have their own allowed imports. When a rule rejects your import, move the code to the permitted layer instead of changing the rule.

`packages/desktop-contract` is the wire contract. When a message changes, update its channel, types, senders, and tests together with its validation in `DesktopRequest.swift` and the cases in `apps/macos/Tests/DesktopCoreTests/message-cases.json`.

## Security boundaries

These boundaries cover the Swift code, messages from the page, external URLs, file access, rendered HTML, and the private `markdown-studio-` addresses.

- The page reaches the desktop app only through `bridge.ts` and the channels in `packages/desktop-contract`.
- `MessageHandler` answers only the main frame of the app's private address, never an HTML Preview.
- `DesktopRequest` validates every message before `Desktop` uses it.
- `Desktop` owns file system access. The page does not read or write files directly.
- `decideNavigation` keeps the window on the app and an HTML Preview in its frame. Only http, https, and mailto links open, in the system browser.
- Markdown HTML is sanitized in the Rendered Markdown Document builder at `packages/app/src/features/markdown/rendered-document` before it reaches Live Preview or Export.
- `PdfExport` runs no scripts from the document.
- The app opens no port and runs no local server.

A security requirement takes precedence over a style preference and over the rule against speculative complexity.

## Package manager

Use Vite+ for every install and script run. It delegates dependency operations to pnpm.

- Install dependencies with `vp install`.
- Run scripts with `vpr <script>` or `vp exec <bin>`.
- Use `./node_modules/.bin/vp` and `./node_modules/.bin/vpr` when the binaries are not on `PATH`.

`npm`, `npx`, and `yarn` bypass the pnpm version that `devEngines.packageManager` pins. CI installs with Vite+ and a frozen lockfile; use the workflow files as the source of truth when CI behavior matters.

## Test-driven development

Load `.agents/skills/tdd/SKILL.md` and follow it before you implement a change that adds or changes executable behavior. If the skill is unavailable, or a meaningful executable test is blocked, stop and report the blocker.

Skip TDD for discovery, documentation, compatibility audits, and repository maintenance that changes no executable behavior. Run the checks that fit that work.

Choose the test level:

- Vitest unit and component tests for isolated behavior, in `__tests__` folders beside the code.
- Swift tests in `apps/macos/Tests` for the desktop app. Run `vpr test:desktop` on a Mac, which builds the web parts first.
- Cypress tests in `cypress/e2e` for Editor Workspace workflows that a unit test cannot prove.
- The `verify-markdown-studio` skill when the change needs proof in a browser.

Read [docs/testing.md](./docs/testing.md) before you add or change tests in `packages/app`. The app suite shares one jsdom environment per worker and fails a test when Vue emits a warning.

## Completion criteria

A task is complete when `vpr check` and `vpr type-check` pass. `vpr check` runs formatting and linting with type checking disabled inside it; `vpr type-check` runs `vue-tsc --build`.

- When tests are relevant, run the smallest targeted `vpr test:*` suite first, then widen.
- When a change alters rendered Live Preview markup, run the Cypress specs that select it (`rg -l '\.rendered-md' cypress/e2e`) against a dev server before you commit.
- `vpr preview` shows built output, so run `vpr build:web` first. `vpr preview:desktop` builds the desktop app and opens it.
- When Swift code changes, run `vpr --filter @markdown-studio/desktop check:swift` and `vpr test:desktop`.
- Update the documentation when public behavior, contracts, or architectural decisions change.

## Domain documentation

Read [GLOSSARY.md](./GLOSSARY.md) before you introduce or rename a product concept, and use its terms in code, comments, tests, and documentation. For example, write **Shortcut**, not "keybind" or "hotkey", **Editor Workspace**, not "page", and **Live Preview**, not "preview pane".

Read the relevant decisions in [`docs/adr`](./docs/adr) before an architectural change. Name any conflict with an existing decision instead of replacing it silently.

## Changesets

A release-affecting change needs a changeset. CI decides which paths are release-affecting from the filters in `.github/workflows/pull-request.yml`, so check the filters for the paths you changed.

Use one of two packages:

- `@markdown-studio/desktop` for `apps/macos`, and for `packages/app` or `packages/desktop-contract` changes that ship with the desktop app.
- `markdown-studio` for `packages/cli`, and for `packages/app` or `apps/web` changes that ship in the npm package.

A change to `packages/app` or `apps/web` can ship in both, so add both entries when it does.

Write the body for Release Notes as a summary sentence, a blank line, then a list of changes that each begin with a present-tense verb. Describe the user-visible or distributable effect. For maintenance and tooling changes, describe the affected shipped surface or workflow. Leave out test-only and refactor-only work.

Run `vpr changeset:validate-scopes` before you open a pull request. It checks the package names only, so the body rules above still apply.

## Commits and pull requests

- Choose a commit scope from `commitlint.config.ts`.
- Fill the matching template in `.github` for an issue or a pull request, including its evidence section.
- Attach PR evidence media with `gh pr edit <number> --body-file <file> --attach <path>` or `gh pr comment <number> --attach <path>`. Add `#<alt>` to image paths for alt text; videos take no alt text. Keep evidence files out of the repository; `gh` rewrites local references in the body to uploaded asset URLs.
- Run the `code-review` skill against the merge base before you open a pull request, and resolve or explicitly accept every finding. Pass [`docs/code-review-reviewer-brief.md`](./docs/code-review-reviewer-brief.md) verbatim to both reviewer sub-agents. The skill's axis brief sets the scope, output shape, and word limit.

## Core priorities

Prefer reliability and predictable behavior over convenience. Keep the editor responsive during typing, Live Preview rendering, file open and save, and desktop integration.

Keep one implementation of shared logic across components, composables, Swift code, and helpers. Keep framework-specific logic out of generic modules, and keep a single implementation of each behavior unless a platform boundary such as web versus desktop requires two.
