<script setup lang="ts">
import {
  TooltipContent,
  TooltipPortal,
  TooltipRoot,
  TooltipTrigger,
} from 'reka-ui'

withDefaults(defineProps<{
  content?: string
  side?: 'top' | 'right' | 'bottom' | 'left'
  sideOffset?: number
  disabled?: boolean
}>(), {
  content: '',
  side: 'top',
  sideOffset: 6,
  disabled: false,
})
</script>

<template>
  <TooltipRoot v-if="content && !disabled" :delay-duration="220">
    <TooltipTrigger as-child>
      <slot />
    </TooltipTrigger>
    <TooltipPortal>
      <TooltipContent
        :side="side"
        :side-offset="sideOffset"
        class="z-[200] max-w-[260px] rounded-lg border border-border/80 bg-zinc-900 px-2.5 py-1.5 text-[11.5px] font-medium leading-snug text-zinc-50 shadow-lg select-none dark:bg-zinc-100 dark:text-zinc-900"
      >
        {{ content }}
      </TooltipContent>
    </TooltipPortal>
  </TooltipRoot>
  <slot v-else />
</template>
