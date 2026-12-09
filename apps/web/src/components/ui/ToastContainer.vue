<script setup lang="ts">
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-vue-next'
import { useToast } from '~/composables/useToast'

const { toasts, dismissToast } = useToast()
</script>

<template>
  <Teleport to="body">
    <div
      class="pointer-events-none fixed inset-x-0 top-4 z-[220] flex flex-col items-center gap-2 px-4"
      aria-live="polite"
      aria-atomic="false"
    >
      <TransitionGroup
        enter-active-class="transition duration-200 ease-out"
        enter-from-class="-translate-y-2 opacity-0 scale-95"
        enter-to-class="translate-y-0 opacity-100 scale-100"
        leave-active-class="transition duration-150 ease-in"
        leave-from-class="translate-y-0 opacity-100 scale-100"
        leave-to-class="-translate-y-2 opacity-0 scale-95"
      >
        <div
          v-for="item in toasts"
          :key="item.id"
          role="status"
          class="pointer-events-auto flex max-w-md items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-[13px] leading-snug shadow-[0_10px_30px_rgba(24,24,27,0.14)] backdrop-blur-md"
          :class="item.type === 'error'
            ? 'border-red-500/25 bg-card/95 text-foreground'
            : item.type === 'success'
              ? 'border-emerald-500/25 bg-card/95 text-foreground'
              : 'border-border/80 bg-card/95 text-foreground'"
        >
          <AlertCircle
            v-if="item.type === 'error'"
            class="size-4 shrink-0 text-red-600 dark:text-red-400"
          />
          <CheckCircle2
            v-else-if="item.type === 'success'"
            class="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
          />
          <Info
            v-else
            class="size-4 shrink-0 text-muted-foreground"
          />

          <span class="min-w-0 flex-1 break-words">{{ item.message }}</span>

          <button
            type="button"
            class="-mr-1 inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
            aria-label="关闭提示"
            @click="dismissToast(item.id)"
          >
            <X class="size-3.5" />
          </button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>
