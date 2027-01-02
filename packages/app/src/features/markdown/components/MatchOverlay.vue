<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'

import type { FindMatch } from '../types'
import type { SourceRange } from '../utils/sourceNavigation'

interface MatchSegment {
  active: boolean
  flash: boolean
  highlighted: boolean
  text: string
}

interface Props {
  activeMatchIndex: number
  content: string
  flashRange?: null | SourceRange
  matches: FindMatch[]
  scrollbarWidth?: number
  scrollLeft?: number
  scrollTop?: number
}

const props = withDefaults(defineProps<Props>(), {
  flashRange: null,
  scrollbarWidth: 0,
  scrollLeft: 0,
  scrollTop: 0,
})

const contentElement = useTemplateRef<HTMLElement>('content')
defineExpose({ contentElement })

const lines = computed(() => {
  if (props.matches.length === 0 && !props.flashRange) {
    return { plain: props.content.split('\n') }
  }

  const nextSegments: MatchSegment[] = []
  const highlights = [
    ...props.matches.map((match, index) => ({
      active: index === props.activeMatchIndex,
      end: match.end,
      flash: false,
      start: match.index,
    })),
    ...(props.flashRange
      ? [{ active: false, end: props.flashRange.end, flash: true, start: props.flashRange.start }]
      : []),
  ].sort((first, second) => first.start - second.start)
  let cursor = 0

  for (const highlight of highlights) {
    const start = Math.max(highlight.start, cursor)
    const end = Math.max(highlight.end, start)
    if (cursor < start) {
      nextSegments.push({
        active: false,
        flash: false,
        highlighted: false,
        text: props.content.slice(cursor, start),
      })
    }
    if (end > start) {
      nextSegments.push({
        active: highlight.active,
        flash: highlight.flash,
        highlighted: true,
        text: props.content.slice(start, end),
      })
    }
    cursor = end
  }

  if (cursor < props.content.length) {
    nextSegments.push({
      active: false,
      flash: false,
      highlighted: false,
      text: props.content.slice(cursor),
    })
  }

  const sourceLines: MatchSegment[][] = [[]]
  for (const segment of nextSegments) {
    for (const [index, text] of segment.text.split('\n').entries()) {
      if (index > 0) sourceLines.push([])
      sourceLines[sourceLines.length - 1]?.push({ ...segment, text })
    }
  }
  return { highlighted: sourceLines }
})
</script>

<template>
  <div class="match-overlay" :style="{ right: `${scrollbarWidth}px` }" aria-hidden="true">
    <div
      ref="content"
      class="match-overlay__content"
      :style="{ transform: `translate(${-scrollLeft}px, ${-scrollTop}px)` }"
    >
      <template v-if="lines.plain">
        <span v-for="(line, index) in lines.plain" :key="index" class="match-overlay__line">{{
          line
        }}</span>
      </template>
      <template v-else>
        <span
          v-for="(segments, lineIndex) in lines.highlighted"
          :key="lineIndex"
          class="match-overlay__line"
        >
          <template v-for="(segment, index) in segments" :key="index">
            <mark
              v-if="segment.highlighted"
              :class="[
                'match-overlay__mark',
                {
                  'match-overlay__mark--active': segment.active,
                  'match-overlay__mark--flash': segment.flash,
                },
              ]"
              >{{ segment.text }}</mark
            >
            <span v-else class="match-overlay__text">{{ segment.text }}</span>
          </template>
        </span>
      </template>
    </div>
  </div>
</template>

<style scoped>
.match-overlay {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}

.match-overlay__content {
  min-height: 100%;
  color: transparent;
}

.match-overlay__line {
  display: block;
  min-height: var(--editor-line-height);
}

.match-overlay__text {
  color: transparent;
}

.match-overlay__mark {
  color: transparent;
  background: var(--find-match-bg);
  border-radius: 4px;
}

.match-overlay__mark--active {
  background: var(--find-match-active-bg);
}

.match-overlay__mark--flash {
  background: var(--accent-light);
  /* Keep in sync with FLASH_DURATION_MS in EditorPane.vue. */
  animation: source-navigation-flash 700ms ease-out;
}

@keyframes source-navigation-flash {
  from {
    background: var(--accent-mid);
  }

  to {
    background: var(--accent-light);
  }
}
</style>
