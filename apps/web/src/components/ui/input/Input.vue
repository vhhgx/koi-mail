<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { computed, ref, useAttrs } from 'vue'
import { useVModel } from '@vueuse/core'
import { Eye, EyeOff } from 'lucide-vue-next'
import { cn } from '~/lib/utils'

defineOptions({
  inheritAttrs: false,
})

const props = defineProps<{
  defaultValue?: string | number
  modelValue?: string | number | null
  class?: HTMLAttributes['class']
}>()

const emits = defineEmits<{
  (e: 'update:modelValue', payload: string | number): void
}>()

const attrs = useAttrs()
const showPassword = ref(false)

const isPasswordType = computed(() => attrs.type === 'password')

const inputAttrs = computed(() => {
  if (!isPasswordType.value) return attrs
  const { type: _type, ...rest } = attrs
  return rest
})

const modelValue = useVModel(props, 'modelValue', emits, {
  passive: true,
  defaultValue: props.defaultValue,
})

const baseClass = 'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50'
</script>

<template>
  <div v-if="isPasswordType" class="relative w-full">
    <input
      v-bind="inputAttrs"
      v-model="modelValue"
      :type="showPassword ? 'text' : 'password'"
      :class="cn(baseClass, props.class, 'pr-9')"
    >
    <button
      type="button"
      tabindex="-1"
      class="absolute inset-y-0 right-0 flex items-center justify-center px-2.5 text-muted-foreground transition-colors hover:text-foreground"
      :aria-label="showPassword ? '隐藏密码' : '显示密码'"
      @click="showPassword = !showPassword"
    >
      <EyeOff v-if="showPassword" class="size-4" />
      <Eye v-else class="size-4" />
    </button>
  </div>
  <input
    v-else
    v-bind="attrs"
    v-model="modelValue"
    :class="cn(baseClass, props.class)"
  >
</template>
