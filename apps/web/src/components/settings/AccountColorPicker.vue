<script setup lang="ts">
import { Check, Palette, RotateCcw } from 'lucide-vue-next'
import { ACCOUNT_COLOR_PRESETS } from '~/lib/account-appearance'

const modelValue = defineModel<string>({ required: true })

const props = withDefaults(defineProps<{
  fallbackColor?: string
  previewLabel?: string
}>(), {
  fallbackColor: '#2563eb',
  previewLabel: '邮箱',
})

const EXTENDED_SWATCHES = [
  '#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16', '#22c55e', '#10b981', '#14b8a6',
  '#06b6d4', '#0ea5e9', '#3b82f6', '#2563eb', '#6366f1', '#8b5cf6', '#a855f7', '#d946ef',
  '#ec4899', '#f43f5e', '#78716c', '#64748b', '#475569', '#334155', '#b91c1c', '#1d4ed8',
]

const openCustom = ref(false)
const pickerRoot = ref<HTMLElement | null>(null)
const hexInput = ref('')
const hue = ref(221)
const sat = ref(83)
const light = ref(53)

const effectiveColor = computed(() => modelValue.value || props.fallbackColor)

function hexToHsl(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return [221, 83, 53]
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  let h = 0
  let s = 0
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break
      case g: h = (b - r) / d + 2; break
      case b: h = (r - g) / d + 4; break
    }
    h /= 6
  }
  return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)]
}

function hslToHex(h: number, s: number, l: number): string {
  const sn = s / 100
  const ln = l / 100
  const c = (1 - Math.abs(2 * ln - 1)) * sn
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = ln - c / 2
  let r = 0
  let g = 0
  let b = 0
  if (h < 60) [r, g, b] = [c, x, 0]
  else if (h < 120) [r, g, b] = [x, c, 0]
  else if (h < 180) [r, g, b] = [0, c, x]
  else if (h < 240) [r, g, b] = [0, x, c]
  else if (h < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  const toHex = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

function syncFromColor(hex: string) {
  const normalized = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toLowerCase() : props.fallbackColor
  hexInput.value = normalized
  const [h, s, l] = hexToHsl(normalized)
  hue.value = h
  sat.value = s
  light.value = l
}

watch(effectiveColor, (value) => {
  syncFromColor(value)
}, { immediate: true })

function selectPreset(color: string) {
  modelValue.value = color
}

function onSliderChange() {
  const next = hslToHex(hue.value, sat.value, light.value)
  hexInput.value = next
  modelValue.value = next
}

function onHexInput(event: Event) {
  const raw = (event.target as HTMLInputElement).value.trim()
  hexInput.value = raw
  const normalized = raw.startsWith('#') ? raw : `#${raw}`
  if (/^#[0-9a-fA-F]{6}$/.test(normalized)) {
    const lower = normalized.toLowerCase()
    modelValue.value = lower
    const [h, s, l] = hexToHsl(lower)
    hue.value = h
    sat.value = s
    light.value = l
  }
}

function handleOutsideClick(event: MouseEvent) {
  if (!openCustom.value) return
  if (pickerRoot.value && !pickerRoot.value.contains(event.target as Node)) {
    openCustom.value = false
  }
}

onMounted(() => {
  document.addEventListener('mousedown', handleOutsideClick)
})

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', handleOutsideClick)
})
</script>

<template>
  <div ref="pickerRoot" class="relative grid gap-2">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <span class="text-xs font-medium text-foreground/85">邮箱标识颜色</span>
      <span class="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-[var(--lumina-sheet)] px-2.5 py-0.5 text-[11px]">
        <span class="size-2 rounded-full" :style="{ backgroundColor: effectiveColor }" />
        <span class="max-w-32 truncate text-foreground">{{ props.previewLabel }}</span>
      </span>
    </div>

    <div class="flex flex-wrap items-center gap-1.5">
      <AppTooltip
        v-for="preset in ACCOUNT_COLOR_PRESETS"
        :key="preset.value"
        :content="preset.label"
      >
        <button
          type="button"
          class="inline-flex size-6 items-center justify-center rounded-full border border-black/10 transition-transform hover:scale-110 dark:border-white/15"
          :class="modelValue.toLowerCase() === preset.value ? 'ring-2 ring-foreground/30 ring-offset-1 ring-offset-[var(--lumina-sheet)]' : ''"
          :style="{ backgroundColor: preset.value }"
          @click="selectPreset(preset.value)"
        >
          <Check v-if="modelValue.toLowerCase() === preset.value" class="size-3 stroke-[3] text-white" />
        </button>
      </AppTooltip>

      <button
        type="button"
        class="inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-colors"
        :class="openCustom
          ? 'border-foreground/30 bg-foreground/[0.06] text-foreground'
          : 'border-border/70 bg-[var(--lumina-sheet)] text-muted-foreground hover:border-foreground/25 hover:text-foreground'"
        @click="openCustom = !openCustom"
      >
        <Palette class="size-3" />
        <span>调色板</span>
      </button>

      <AppTooltip v-if="modelValue" content="恢复自动配色">
        <button
          type="button"
          class="inline-flex h-6 items-center gap-1 rounded-full px-2 text-[11px] text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:hover:bg-white/[0.06]"
          @click="modelValue = ''"
        >
          <RotateCcw class="size-3" />
          <span>自动</span>
        </button>
      </AppTooltip>
    </div>

    <!-- Custom Crafted Popover Palette (No native input[type=color]) -->
    <div
      v-if="openCustom"
      class="absolute left-0 top-full z-40 mt-2 w-[272px] max-w-full rounded-xl border border-border bg-[var(--lumina-sheet)] p-3.5 shadow-[var(--lumina-shadow-float)]"
    >
      <div class="mb-2.5 grid grid-cols-8 gap-1.5">
        <button
          v-for="swatch in EXTENDED_SWATCHES"
          :key="swatch"
          type="button"
          class="inline-flex size-6 items-center justify-center rounded-md border border-black/10 transition-transform hover:scale-110 dark:border-white/10"
          :style="{ backgroundColor: swatch }"
          :title="swatch"
          @click="selectPreset(swatch)"
        >
          <Check v-if="effectiveColor.toLowerCase() === swatch" class="size-3 stroke-[3] text-white" />
        </button>
      </div>

      <!-- Hue Slider -->
      <div class="grid gap-2 border-t border-border/60 pt-2.5">
        <label class="grid gap-1">
          <div class="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>色相</span>
            <span class="tabular-nums">{{ hue }}°</span>
          </div>
          <input
            v-model.number="hue"
            type="range"
            min="0"
            max="359"
            class="h-2 w-full cursor-pointer appearance-none rounded-full"
            style="background: linear-gradient(to right, #ef4444, #f59e0b, #22c55e, #06b6d4, #3b82f6, #8b5cf6, #ec4899, #ef4444);"
            @input="onSliderChange"
          >
        </label>

        <div class="grid grid-cols-2 gap-2.5">
          <label class="grid gap-1">
            <div class="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>饱和度</span>
              <span class="tabular-nums">{{ sat }}%</span>
            </div>
            <input
              v-model.number="sat"
              type="range"
              min="20"
              max="100"
              class="h-1.5 w-full cursor-pointer accent-primary"
              @input="onSliderChange"
            >
          </label>
          <label class="grid gap-1">
            <div class="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>亮度</span>
              <span class="tabular-nums">{{ light }}%</span>
            </div>
            <input
              v-model.number="light"
              type="range"
              min="28"
              max="68"
              class="h-1.5 w-full cursor-pointer accent-primary"
              @input="onSliderChange"
            >
          </label>
        </div>

        <div class="mt-0.5 flex items-center gap-2">
          <span
            class="size-7 shrink-0 rounded-lg border border-black/10 shadow-inner dark:border-white/15"
            :style="{ backgroundColor: effectiveColor }"
          />
          <input
            :value="hexInput"
            type="text"
            maxlength="7"
            spellcheck="false"
            class="h-7 min-w-0 flex-1 rounded-lg border border-input bg-background px-2 font-mono text-xs text-foreground focus:border-foreground/30 focus:outline-none"
            placeholder="#2563eb"
            @input="onHexInput"
          >
          <button
            type="button"
            class="h-7 shrink-0 rounded-lg bg-primary px-2.5 text-[11px] font-medium text-primary-foreground"
            @click="openCustom = false"
          >
            确定
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
