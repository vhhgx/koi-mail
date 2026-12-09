<script setup lang="ts">
import { Check, Smartphone, Type } from 'lucide-vue-next'
import {
  FONT_PRESET_OPTIONS,
  FONT_SIZE_OPTIONS,
  useReadingPreferences,
} from '~/composables/useReadingPreferences'

const {
  preferredFont,
  fontSizeLevel,
  mobileSwipeNav,
  activeFontSizeOption,
  setPreferredFont,
  setFontSizeLevel,
  setMobileSwipeNav,
} = useReadingPreferences()

const customFontInput = ref(preferredFont.value)

const fontSizeIndex = computed({
  get: () => {
    const idx = FONT_SIZE_OPTIONS.findIndex((item) => item.id === fontSizeLevel.value)
    return idx >= 0 ? idx : 2
  },
  set: (idx: number) => {
    const clamped = Math.max(0, Math.min(FONT_SIZE_OPTIONS.length - 1, Math.round(idx)))
    const target = FONT_SIZE_OPTIONS[clamped]
    if (target) setFontSizeLevel(target.id)
  },
})

const sliderPercent = computed(() => (
  `${(fontSizeIndex.value / Math.max(1, FONT_SIZE_OPTIONS.length - 1)) * 100}%`
))

watch(preferredFont, (value) => {
  customFontInput.value = value
})

function applyCustomFont() {
  setPreferredFont(customFontInput.value)
}
</script>

<template>
  <section class="flex flex-col gap-6">
    <!-- 1. Font Family -->
    <div class="grid gap-2">
      <div class="px-1 text-xs font-medium text-muted-foreground">界面与阅读字体</div>
      <div class="lumina-inset-group grid gap-4 rounded-[13px] p-4">
        <div class="grid gap-2 sm:grid-cols-2">
          <button
            v-for="preset in FONT_PRESET_OPTIONS"
            :key="preset.value || 'default'"
            type="button"
            class="flex items-start justify-between gap-2 rounded-[11px] border p-3 text-left transition-all"
            :class="preferredFont === preset.value
              ? 'border-primary bg-primary/[0.06] text-foreground shadow-xs dark:bg-primary/[0.12]'
              : 'border-border/70 bg-[var(--lumina-sheet)] text-muted-foreground hover:border-foreground/25 hover:text-foreground'"
            @click="setPreferredFont(preset.value)"
          >
            <div class="min-w-0">
              <div class="text-[13px] font-medium text-foreground">{{ preset.label }}</div>
              <div class="mt-0.5 text-[11.5px] text-muted-foreground">{{ preset.desc }}</div>
            </div>
            <span
              v-if="preferredFont === preset.value"
              class="mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
            >
              <Check class="size-2.5 stroke-[3]" />
            </span>
          </button>
        </div>

        <div class="hidden gap-1.5 border-t border-border/60 pt-3.5 sm:grid">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-medium text-foreground/85">自定义本机字体名称</span>
            <span class="text-[11px] text-muted-foreground">留空使用邮件系统自带字体</span>
          </div>
          <div class="flex items-center gap-2">
            <Input
              v-model="customFontInput"
              class="h-9 flex-1 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]"
              placeholder="输入本机已安装字体名，如 PingFang SC、MiSans、HarmonyOS Sans SC"
              @keydown.enter="applyCustomFont"
            />
            <button
              type="button"
              class="inline-flex h-9 shrink-0 items-center rounded-[9px] bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
              @click="applyCustomFont"
            >
              应用
            </button>
          </div>
        </div>

        <!-- Live Typography Preview -->
        <div class="rounded-[10px] border border-border/60 bg-[var(--lumina-sheet)] p-3.5">
          <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
            <span>排版实时预览</span>
            <span class="tabular-nums">2026-12-09 14:20 · 284 封未读</span>
          </div>
          <div class="font-puhuiti mt-1.5 text-[16px] font-semibold text-foreground">
            Lumina Mail 多邮箱工作台 · 2026 Q4 季度项目同步
          </div>
          <p class="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">
            非代码英文与数字默认走 D-DIN，中文使用阿里巴巴普惠体 3.0，全局字号与邮件正文同步放大。
          </p>
        </div>
      </div>
    </div>

    <!-- 2. Font Size Slider -->
    <div class="grid gap-2">
      <div class="flex items-center justify-between px-1">
        <span class="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Type class="size-3.5" />
          字号大小
        </span>
        <span class="text-xs font-medium tabular-nums text-foreground">
          {{ activeFontSizeOption.id === '100' ? '标准（100%）' : activeFontSizeOption.label }}
        </span>
      </div>
      <div class="lumina-inset-group grid gap-3.5 rounded-[13px] px-4 py-4">
        <div class="flex items-center gap-3">
          <span class="shrink-0 text-[12px] font-medium text-muted-foreground select-none">A</span>
          <div class="relative flex flex-1 items-center py-2">
            <!-- Track Background -->
            <div class="h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/15">
              <div
                class="h-full rounded-full bg-zinc-700 transition-all duration-150 dark:bg-zinc-300"
                :style="{ width: sliderPercent }"
              />
            </div>
            <!-- Interactive Range Input -->
            <input
              v-model.number="fontSizeIndex"
              type="range"
              :min="0"
              :max="FONT_SIZE_OPTIONS.length - 1"
              step="1"
              aria-label="调整字号大小"
              class="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            >
            <!-- Custom Visual Thumb -->
            <div
              class="pointer-events-none absolute top-1/2 h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-black/15 bg-white shadow-[0_1px_4px_rgba(0,0,0,0.22)] transition-all duration-150 dark:border-white/25 dark:bg-zinc-100"
              :style="{ left: sliderPercent }"
            />
          </div>
          <span class="shrink-0 text-[20px] font-semibold leading-none text-foreground select-none">A</span>
        </div>

        <!-- Clickable Tick Labels -->
        <div class="grid grid-cols-7 gap-1 text-center">
          <button
            v-for="(option, idx) in FONT_SIZE_OPTIONS"
            :key="option.id"
            type="button"
            class="rounded-md py-1 text-[11px] transition-colors"
            :class="fontSizeIndex === idx
              ? 'bg-black/[0.06] font-semibold text-foreground dark:bg-white/[0.1]'
              : 'text-muted-foreground hover:text-foreground'"
            @click="fontSizeIndex = idx"
          >
            {{ option.label }}
          </button>
        </div>

        <div class="flex items-center justify-between text-[11.5px] text-muted-foreground">
          <span>{{ activeFontSizeOption.hint }}</span>
          <button
            v-if="fontSizeLevel !== '100'"
            type="button"
            class="text-foreground/80 underline-offset-2 hover:text-foreground hover:underline"
            @click="setFontSizeLevel('100')"
          >
            恢复标准
          </button>
        </div>
      </div>
    </div>

    <!-- 3. Mobile Reading Gestures -->
    <div class="grid gap-2">
      <div class="flex items-center gap-1.5 px-1 text-xs font-medium text-muted-foreground">
        <Smartphone class="size-3.5" />
        <span>移动端阅读交互</span>
      </div>
      <div class="lumina-inset-group rounded-[13px] px-4 py-3.5">
        <div class="flex items-center justify-between gap-3">
          <span class="text-[13px] font-medium text-foreground">上下滑动切换上一封 / 下一封</span>
          <button
            type="button"
            role="switch"
            :aria-checked="mobileSwipeNav"
            class="relative inline-flex h-[20px] w-[36px] shrink-0 cursor-pointer items-center rounded-full p-[2px] transition-colors duration-200 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-foreground/25"
            :class="mobileSwipeNav ? 'bg-zinc-700 dark:bg-zinc-300' : 'bg-black/15 dark:bg-white/20'"
            @click="setMobileSwipeNav(!mobileSwipeNav)"
          >
            <span
              class="pointer-events-none block h-[16px] w-[16px] rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.2)] transition-transform duration-200 ease-out dark:bg-zinc-950"
              :class="mobileSwipeNav ? 'translate-x-[16px]' : 'translate-x-0'"
            />
          </button>
        </div>
        <p class="mt-1.5 text-xs leading-relaxed text-muted-foreground">
          开启后，在移动端邮件顶部下拉可切上一封、底部上拉可切下一封；关闭后改由底部操作栏按钮切换。
        </p>
      </div>
    </div>
  </section>
</template>
