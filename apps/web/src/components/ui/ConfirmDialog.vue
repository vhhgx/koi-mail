<script setup lang="ts">
import { AlertTriangle } from 'lucide-vue-next'
import { useConfirmDialogState } from '~/composables/useConfirmDialog'

const { state, respond } = useConfirmDialogState()

function handleKeydown(event: KeyboardEvent) {
  if (!state.value.open) return
  if (event.key === 'Escape') {
    event.preventDefault()
    respond(false)
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-150 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition duration-100 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="state.open"
        class="fixed inset-0 z-[150] flex items-center justify-center bg-black/35 p-4 backdrop-blur-[4px]"
        role="dialog"
        aria-modal="true"
        @click.self="respond(false)"
      >
        <div class="w-full max-w-[400px] rounded-2xl border border-border bg-[var(--lumina-sheet)] p-5 shadow-[var(--lumina-shadow-modal)]">
          <div class="flex items-start gap-3">
            <div
              v-if="state.variant === 'destructive'"
              class="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-red-500/12 text-red-600 dark:bg-red-400/15 dark:text-red-400"
            >
              <AlertTriangle class="size-4" />
            </div>
            <div class="min-w-0 flex-1">
              <h3 class="text-[15px] font-semibold tracking-tight text-foreground">
                {{ state.title }}
              </h3>
              <p v-if="state.description" class="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                {{ state.description }}
              </p>
            </div>
          </div>

          <div class="mt-5 flex items-center justify-end gap-2">
            <button
              type="button"
              class="inline-flex h-8 items-center justify-center rounded-[9px] border border-border bg-[var(--lumina-sheet)] px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
              @click="respond(false)"
            >
              {{ state.cancelText || '取消' }}
            </button>
            <button
              type="button"
              class="inline-flex h-8 items-center justify-center rounded-[9px] px-3.5 text-xs font-medium shadow-sm transition-opacity hover:opacity-90"
              :class="state.variant === 'destructive'
                ? 'bg-red-600 text-white'
                : 'bg-primary text-primary-foreground'"
              @click="respond(true)"
            >
              {{ state.confirmText || '确定' }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
