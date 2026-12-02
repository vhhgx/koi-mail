<script setup lang="ts">
import type { SelectScrollUpButtonProps } from "reka-ui"
import type { HTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { ChevronUp } from 'lucide-vue-next'
import { SelectScrollUpButton, useForwardProps } from "reka-ui"
import { cn } from '~/lib/utils'

const props = defineProps<SelectScrollUpButtonProps & { class?: HTMLAttributes["class"] }>()

const delegatedProps = reactiveOmit(props, "class")

const forwardedProps = useForwardProps(delegatedProps)
</script>

<template>
  <SelectScrollUpButton v-bind="forwardedProps" :class="cn('flex cursor-default items-center justify-center py-1 text-muted-foreground', props.class)">
    <slot>
      <ChevronUp class="size-3.5" />
    </slot>
  </SelectScrollUpButton>
</template>
