import core from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import shell from 'highlight.js/lib/languages/shell'

const shellHighlighter = core.newInstance()
shellHighlighter.registerLanguage('bash', bash)
shellHighlighter.registerLanguage('shell', shell)

export default shellHighlighter
