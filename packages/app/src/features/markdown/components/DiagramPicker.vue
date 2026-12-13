<script setup lang="ts">
import { onMounted, useTemplateRef } from 'vue'

import type { DiagramPreset } from '../types/diagram'

const emit = defineEmits<{
  cancel: []
  select: [preset: DiagramPreset]
}>()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const presets: DiagramPreset[] = [
  { edit: 'Start', label: 'Flowchart', source: 'flowchart TD\n  A[Start] --> B[End]' },
  {
    edit: 'Alice',
    label: 'Sequence',
    source: 'sequenceDiagram\n  Alice->>Bob: Hello\n  Bob-->>Alice: Hi',
  },
  {
    edit: 'CUSTOMER',
    label: 'Entity relationship',
    source: 'erDiagram\n  CUSTOMER ||--o{ ORDER : places',
  },
  {
    edit: 'Ready',
    label: 'State',
    source: 'stateDiagram-v2\n  [*] --> Ready\n  Ready --> Done\n  Done --> [*]',
  },
  {
    edit: 'Project schedule',
    label: 'Gantt',
    source:
      'gantt\n  title Project schedule\n  dateFormat YYYY-MM-DD\n  Planning :2026-01-01, 3d\n  Review :2d',
  },
  {
    edit: 'Project',
    label: 'Mind map',
    source: 'mindmap\n  root((Project))\n    Goals\n    Tasks',
  },
]

onMounted(() => dialog.value?.showModal())
</script>

<template>
  <dialog ref="dialog" aria-labelledby="diagram-title" @cancel.prevent="emit('cancel')">
    <h2 id="diagram-title">Insert Diagram</h2>
    <div class="presets">
      <button
        v-for="preset in presets"
        :key="preset.label"
        type="button"
        @click="emit('select', preset)"
      >
        {{ preset.label }}
      </button>
    </div>
    <button type="button" @click="emit('cancel')">Cancel</button>
  </dialog>
</template>

<style scoped>
dialog {
  width: min(26rem, 92vw);
  margin: auto;
  padding: 1.25rem;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--raised-bg);
  color: var(--text);
}

dialog::backdrop {
  background: rgb(0 0 0 / 40%);
}

h2 {
  margin: 0;
  font-size: 1.1rem;
}

.presets {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
  margin: 1rem 0;
}

button {
  padding: 0.75rem;
  border: 1px solid var(--border-dark);
  border-radius: 6px;
  background: var(--surface);
  color: inherit;
  font: inherit;
  cursor: pointer;
}

button:hover,
button:focus-visible {
  outline: 2px solid var(--focus-ring);
}
</style>
