import { onUnmounted } from 'vue'

import type { Theme } from '@/types/editor'

export function useThemeTransition() {
  let frame: number | undefined

  function resumeTransitions(): void {
    if (frame === undefined) return
    window.cancelAnimationFrame(frame)
    frame = undefined
    document.documentElement.classList.remove('theme-transitioning')
  }

  function pauseTransitionsForPaint(): void {
    if (frame !== undefined) window.cancelAnimationFrame(frame)
    document.documentElement.classList.add('theme-transitioning')
    frame = window.requestAnimationFrame(() => {
      frame = window.requestAnimationFrame(resumeTransitions)
    })
  }

  onUnmounted(resumeTransitions)

  async function transitionTheme(theme: Theme, applyTheme: (theme: Theme) => void): Promise<void> {
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      applyTheme(theme)
      return
    }

    pauseTransitionsForPaint()
    applyTheme(theme)
  }

  return { pauseTransitionsForPaint, transitionTheme }
}
