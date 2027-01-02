---
'@markdown-studio/desktop': patch
'markdown-studio': patch
---

Markdown Studio removes the print view's `afterprint` listener when the view unmounts.

- Remove the print view's `afterprint` listener when it unmounts, so a print that never finishes does not leave a listener behind.
