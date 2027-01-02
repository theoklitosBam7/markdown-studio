<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, useId, useTemplateRef, watch } from 'vue'

interface Props {
  isOpen: boolean
  titleId?: string
}

const props = defineProps<Props>()
const generatedTitleId = useId()
const modalRef = useTemplateRef<HTMLElement>('modal')
let previousFocus: HTMLElement | null = null

const emit = defineEmits<{
  close: []
}>()

const titleId = props.titleId ?? generatedTitleId

function handleClose(): void {
  emit('close')
}

function handleKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && props.isOpen) {
    handleClose()
  }
}

watch(
  () => props.isOpen,
  (isOpen) => {
    if (isOpen) {
      previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      void nextTick(() => modalRef.value?.focus())
    } else if (previousFocus) {
      previousFocus.focus()
      previousFocus = null
    }
  },
)

onMounted(() => {
  document.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <Transition name="modal">
    <div v-if="props.isOpen" class="modal-overlay open">
      <div
        ref="modal"
        class="modal"
        role="dialog"
        aria-modal="true"
        tabindex="-1"
        :aria-labelledby="titleId"
      >
        <div class="modal-header">
          <slot name="header" :title-id="titleId" />
          <button class="modal-close" type="button" aria-label="Close dialog" @click="handleClose">
            ×
          </button>
        </div>
        <div class="modal-body">
          <slot />
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
  transition: opacity 0.2s;
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

.modal-leave-active {
  pointer-events: none;
}

.modal {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  width: 580px;
  max-width: calc(100vw - 2 * var(--app-gutter));
  max-height: 75vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transition: transform 0.2s;
}

.modal-enter-from .modal,
.modal-leave-to .modal {
  transform: translateY(8px);
}

.modal:focus {
  outline: none;
}

.modal-header {
  padding: 16px 20px;
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
}

.modal-header :deep(h2) {
  font-family: 'Fraunces', serif;
  font-weight: 400;
  font-size: 17px;
  margin: 0;
}

.modal-close {
  margin-left: auto;
  cursor: pointer;
  font-size: 18px;
  color: var(--text-muted);
  background: none;
  border: none;
  padding: 0;
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.modal-body {
  padding: 16px 20px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

@media (max-width: 700px) {
  .modal-overlay {
    align-items: flex-end;
  }

  .modal {
    width: 100%;
    max-width: 100%;
    max-height: min(82dvh, 82vh);
    border-radius: 16px 16px 0 0;
  }

  .modal-enter-from .modal,
  .modal-leave-to .modal {
    transform: translateY(20px);
  }

  .modal-header {
    padding: 14px 16px;
  }

  .modal-body {
    padding: 14px 16px 18px;
  }
}
</style>
