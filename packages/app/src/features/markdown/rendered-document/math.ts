import type { TokenizerExtension, Tokens } from 'marked'

import { escapeHtml } from '@/utils/escapeHtml'

import { getMathRenderer } from './renderers'

export interface MathToken extends Tokens.Generic {
  displayMode: boolean
  text: string
}

interface RenderedMath {
  error?: string
  html: string
  needsMath?: true
}

// Without a limit, one command can cover the document with a box of any size.
const MAX_SIZE_EM = 50
// An escaped character never closes an equation.
const DISPLAY_CONTENT = String.raw`(?:\\[\s\S]|[^\\$]|\$(?!\$))+?`
// A single dollar sign is also currency, so it needs text on its inner side and no digit after it.
const INLINE_CONTENT = String.raw`(?!\s)(?:\\\S|\\\s(?!\$)|[^\\$\s]|\s+(?![\s$]))+`
const INLINE_MATH = String.raw`\$\$(${DISPLAY_CONTENT})\$\$|\$(${INLINE_CONTENT})\$(?!\d)`

const inlineMathRule = new RegExp(`^(?:${INLINE_MATH})`)
const allInlineMathRule = new RegExp(INLINE_MATH, 'g')
// A display equation cannot reach into a code fence, where an unrelated $$ can appear.
const displayMathRule =
  /^ {0,3}\$\$((?:\\(?:[^\n]|(?=\n))|(?!\n {0,3}(?:```|~~~))[^\\$]|\$(?!\$))+?)\$\$[ \t]*(?:\n|$)/

export const mathExtensions: TokenizerExtension[] = [
  {
    level: 'block',
    name: 'displayMath',
    start(source) {
      const lineBreak = source.search(/\n {0,3}\$\$/)
      return lineBreak === -1 ? undefined : lineBreak + 1
    },
    tokenizer(source): MathToken | undefined {
      const match = displayMathRule.exec(source)
      if (!match?.[1]?.trim()) return undefined
      return { displayMode: true, raw: match[0], text: match[1], type: 'displayMath' }
    },
  },
  {
    level: 'inline',
    name: 'inlineMath',
    start: (source) => source.indexOf('$'),
    tokenizer(source): MathToken | undefined {
      const match = inlineMathRule.exec(source)
      const text = match?.[1] ?? match?.[2]
      if (!match || !text?.trim()) return undefined
      return { displayMode: match[1] !== undefined, raw: match[0], text, type: 'inlineMath' }
    },
  },
]

/** Hides equations from emphasis matching without changing the length of the text. */
export function maskInlineMath(source: string): string {
  return source.replace(allInlineMathRule, (math) => `[${'a'.repeat(math.length - 2)}]`)
}

export function renderMath({ displayMode, raw, text }: MathToken): RenderedMath {
  const katex = getMathRenderer()
  if (!katex) {
    return { html: `<span class="math-pending">${escapeHtml(raw)}</span>`, needsMath: true }
  }

  try {
    const html = katex.renderToString(text, {
      displayMode,
      maxSize: MAX_SIZE_EM,
      strict: 'ignore',
      trust: ({ command }) => rejectUntrustedCommand(katex, command),
    })
    // Sanitizing drops the annotation element but keeps its TeX, which would join the MathML text.
    return { html: html.replace(/<annotation[^>]*>[^<]*<\/annotation>/, '') }
  } catch (error) {
    const message = error instanceof katex.ParseError ? error.rawMessage : String(error)
    return {
      error: message,
      html: `<span class="math-error"><code>${escapeHtml(raw.trim())}</code> Math error: ${escapeHtml(message)}</span>`,
    }
  }
}

/** KaTeX would replace an untrusted command with its red name and drop its content. */
function rejectUntrustedCommand(
  katex: (typeof import('katex'))['default'],
  command: string,
): never {
  throw new katex.ParseError(`${command} is not available in math`)
}
