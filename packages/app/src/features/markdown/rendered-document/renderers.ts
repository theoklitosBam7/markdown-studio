export type HighlightPack = 'common' | 'shell'

export interface RequestedRendererNeeds {
  needsHighlight: false | HighlightPack
  needsMath: boolean
}

interface CachedRenderer<T> {
  get(): T | undefined
  load(): Promise<void>
  reset(): void
}

type HighlightApi = (typeof import('highlight.js/lib/common'))['default']
type KatexApi = (typeof import('katex'))['default']

interface RequestedRendererLoads {
  highlight: null | PromiseSettledResult<void>
  math: null | PromiseSettledResult<void>
}

const codeHighlighter = createCachedRenderer(async () => {
  const { default: highlighter } = await import('highlight.js/lib/common')
  return highlighter as HighlightApi
})
const shellHighlighter = createCachedRenderer(async () => {
  const { default: highlighter } = await import('./shellHighlighter')
  return highlighter
})
const mathRenderer = createCachedRenderer(async () => {
  const { default: katex } = await import('katex')
  return katex as KatexApi
})

export function getCodeHighlighter(pack: HighlightPack): HighlightApi | undefined {
  return codeHighlighter.get() ?? (pack === 'shell' ? shellHighlighter.get() : undefined)
}

export function getHighlightPack(language: string): HighlightPack {
  return /^(bash|sh|zsh|shell|console|shellsession)$/i.test(language) ? 'shell' : 'common'
}

export function getMathRenderer(): KatexApi | undefined {
  return mathRenderer.get()
}

export function loadCodeHighlighter(pack: HighlightPack = 'common'): Promise<void> {
  if (pack === 'shell' && !codeHighlighter.get()) return shellHighlighter.load()
  return codeHighlighter.load()
}

export function loadMathRenderer(): Promise<void> {
  return mathRenderer.load()
}

export async function loadRequestedRenderers({
  needsHighlight,
  needsMath,
}: RequestedRendererNeeds): Promise<RequestedRendererLoads> {
  const [highlight, math] = await Promise.allSettled([
    needsHighlight ? loadCodeHighlighter(needsHighlight) : Promise.resolve(),
    needsMath ? loadMathRenderer() : Promise.resolve(),
  ])
  return {
    highlight: needsHighlight ? highlight : null,
    math: needsMath ? math : null,
  }
}

/** Resets the loaded state so tests can exercise the lazy path. */
export function resetMarkdownRenderersForTests(): void {
  codeHighlighter.reset()
  shellHighlighter.reset()
  mathRenderer.reset()
}

function createCachedRenderer<T>(loadModule: () => Promise<T>): CachedRenderer<T> {
  let value: T | undefined
  let pending: Promise<void> | undefined

  return {
    get: () => value,
    load() {
      if (value) return Promise.resolve()
      pending ??= loadModule()
        .then((loaded) => {
          value = loaded
        })
        .catch((error: unknown) => {
          pending = undefined
          throw error
        })
      return pending
    },
    reset() {
      value = undefined
      pending = undefined
    },
  }
}
