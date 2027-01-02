---
'@markdown-studio/desktop': patch
'markdown-studio': patch
---

Markdown Studio uses less memory at startup and when editing large documents.

- Restore the open document before building Live Preview and preserve the initial scroll position.
- Use the first Markdown pass to load Mermaid, KaTeX, and highlight.js only when the document needs them.
- Load only shell highlighting rules when all labeled code blocks contain Bash commands or console sessions.
- Skip transitions during the first screen update on macOS.
- Render only line numbers near the visible text and simplify text measurement when no matches are highlighted.
- Create dialog contents when a dialog opens and release them when it closes.
