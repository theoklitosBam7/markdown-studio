---
'@markdown-studio/desktop': patch
'markdown-studio': patch
---

Markdown Studio reuses unchanged Mermaid diagrams when you edit a document.

- Skip repeated rendering when only the surrounding text changes.
- Keep arrows and styles linked to the correct diagram when a document repeats a diagram.
