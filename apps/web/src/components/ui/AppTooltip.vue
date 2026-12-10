<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'

const props = withDefaults(defineProps<{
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

const triggerWrapRef = ref<HTMLElement | null>(null)
const isOpen = ref(false)
const effectiveSide = ref<'top' | 'right' | 'bottom' | 'left'>(props.side)
const pos = ref({ left: 0, top: 0 })
let openTimer: ReturnType<typeof setTimeout> | null = null
let lastTouchAt = 0

function canShowHoverTooltip(): boolean {
  if (typeof window === 'undefined') return false
  if (Date.now() - lastTouchAt < 1200) return false
  if (window.matchMedia('(hover: none)').matches || window.matchMedia('(pointer: coarse)').matches) {
    return false
  }
  return true
}

function onTouchStart() {
  lastTouchAt = Date.now()
  closeTooltip()
}

function getZoomScale() {
  if (typeof window === 'undefined') return 1
  const raw = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--lumina-font-scale'))
  return Number.isFinite(raw) && raw > 0 ? raw : 1
}

function updatePosition() {
  const wrap = triggerWrapRef.value
  if (!wrap) return
  const target = (wrap.firstElementChild as HTMLElement | null) ?? wrap
  const rect = target.getBoundingClientRect()
  if (rect.width === 0 && rect.height === 0) return

  const zoom = getZoomScale()
  const vw = window.innerWidth / zoom
  const vh = window.innerHeight / zoom
  const left = rect.left / zoom
  const right = rect.right / zoom
  const top = rect.top / zoom
  const bottom = rect.bottom / zoom
  const width = rect.width / zoom
  const height = rect.height / zoom
  const offset = props.sideOffset

  let side = props.side
  // Auto-flip if too close to viewport edge
  if (side === 'top' && top < 44) side = 'bottom'
  else if (side === 'bottom' && vh - bottom < 44) side = 'top'
  else if (side === 'left' && left < 120) side = 'right'
  else if (side === 'right' && vw - right < 120) side = 'left'

  effectiveSide.value = side

  if (side === 'bottom') {
    pos.value = {
      left: Math.max(24, Math.min(vw - 24, left + width / 2)),
      top: bottom + offset,
    }
  } else if (side === 'right') {
    pos.value = {
      left: right + offset,
      top: Math.max(20, Math.min(vh - 20, top + height / 2)),
    }
  } else if (side === 'left') {
    pos.value = {
      left: left - offset,
      top: Math.max(20, Math.min(vh - 20, top + height / 2)),
    }
  } else {
    pos.value = {
      left: Math.max(24, Math.min(vw - 24, left + width / 2)),
      top: top - offset,
    }
  }
}

function scheduleOpen() {
  if (!props.content || props.disabled || !canShowHoverTooltip()) return
  if (openTimer) clearTimeout(openTimer)
  openTimer = setTimeout(() => {
    if (!canShowHoverTooltip()) return
    updatePosition()
    isOpen.value = true
  }, 200)
}

function onFocusIn(event: FocusEvent) {
  const target = event.target as HTMLElement | null
  if (!target || !target.matches?.(':focus-visible')) return
  scheduleOpen()
}

function closeTooltip() {
  if (openTimer) {
    clearTimeout(openTimer)
    openTimer = null
  }
  isOpen.value = false
}

const tooltipStyle = computed(() => {
  const base = {
    left: `${pos.value.left}px`,
    top: `${pos.value.top}px`,
  }
  if (effectiveSide.value === 'bottom') {
    return { ...base, transform: 'translate(-50%, 0)' }
  }
  if (effectiveSide.value === 'right') {
    return { ...base, transform: 'translate(0, -50%)' }
  }
  if (effectiveSide.value === 'left') {
    return { ...base, transform: 'translate(-100%, -50%)' }
  }
  return { ...base, transform: 'translate(-50%, -100%)' }
})

onBeforeUnmount(() => {
  if (openTimer) clearTimeout(openTimer)
})
</script>

<template>
  <span
    v-if="content && !disabled"
    ref="triggerWrapRef"
    class="contents"
    @mouseenter="scheduleOpen"
    @mouseleave="closeTooltip"
    @focusin="onFocusIn"
    @focusout="closeTooltip"
    @mousedown="closeTooltip"
    @touchstart.passive="onTouchStart"
  >
    <slot />
    <Teleport to="body">
      <div
        v-if="isOpen"
        role="tooltip"
        :style="tooltipStyle"
        class="pointer-events-none fixed z-[240] max-w-[260px] rounded-lg border border-border/80 bg-zinc-900 px-2.5 py-1.5 text-[11.5px] font-medium leading-snug text-zinc-50 shadow-lg select-none dark:bg-zinc-100 dark:text-zinc-900"
      >
        {{ content }}
      </div>
    </Teleport>
  </span>
  <slot v-else />
</template>
