<script setup lang="ts">
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-vue-next'

const modelValue = defineModel<string>({ required: true })

withDefaults(defineProps<{
  placeholder?: string
  align?: 'left' | 'right'
}>(), {
  placeholder: '选择日期',
  align: 'left',
})

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

const open = ref(false)
const rootEl = ref<HTMLElement | null>(null)

function parseYmd(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return Number.isNaN(date.getTime()) ? null : date
}

function formatYmd(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const initialDate = parseYmd(modelValue.value) ?? new Date()
const viewYear = ref(initialDate.getFullYear())
const viewMonth = ref(initialDate.getMonth())

watch(open, (isOpen) => {
  if (isOpen) {
    const base = parseYmd(modelValue.value) ?? new Date()
    viewYear.value = base.getFullYear()
    viewMonth.value = base.getMonth()
  }
})

const todayYmd = computed(() => formatYmd(new Date()))

const calendarDays = computed(() => {
  const firstDay = new Date(viewYear.value, viewMonth.value, 1)
  const startOffset = (firstDay.getDay() + 6) % 7 // Monday = 0
  const daysInMonth = new Date(viewYear.value, viewMonth.value + 1, 0).getDate()
  const prevMonthDays = new Date(viewYear.value, viewMonth.value, 0).getDate()

  const cells: Array<{ ymd: string; day: number; inMonth: boolean }> = []
  for (let i = startOffset - 1; i >= 0; i -= 1) {
    const d = prevMonthDays - i
    const date = new Date(viewYear.value, viewMonth.value - 1, d)
    cells.push({ ymd: formatYmd(date), day: d, inMonth: false })
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    const date = new Date(viewYear.value, viewMonth.value, d)
    cells.push({ ymd: formatYmd(date), day: d, inMonth: true })
  }
  const remaining = 42 - cells.length
  for (let d = 1; d <= remaining; d += 1) {
    const date = new Date(viewYear.value, viewMonth.value + 1, d)
    cells.push({ ymd: formatYmd(date), day: d, inMonth: false })
  }
  return cells
})

function stepMonth(delta: number) {
  const next = new Date(viewYear.value, viewMonth.value + delta, 1)
  viewYear.value = next.getFullYear()
  viewMonth.value = next.getMonth()
}

function selectDay(ymd: string) {
  modelValue.value = ymd
  open.value = false
}

function selectToday() {
  modelValue.value = todayYmd.value
  open.value = false
}

function clearValue() {
  modelValue.value = ''
  open.value = false
}

function handleOutsideClick(event: MouseEvent) {
  if (!open.value) return
  if (rootEl.value && !rootEl.value.contains(event.target as Node)) {
    open.value = false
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
  <div ref="rootEl" class="relative">
    <button
      type="button"
      class="flex h-8 w-full items-center justify-between gap-1.5 rounded-lg border border-input bg-background px-2.5 text-left text-xs transition-colors hover:border-foreground/30 focus:border-foreground/40 focus:outline-none"
      @click="open = !open"
    >
      <span class="inline-flex min-w-0 items-center gap-1.5">
        <Calendar class="size-3.5 shrink-0 text-muted-foreground" />
        <span class="truncate tabular-nums" :class="modelValue ? 'text-foreground' : 'text-muted-foreground'">
          {{ modelValue || placeholder }}
        </span>
      </span>
      <span
        v-if="modelValue"
        role="button"
        tabindex="0"
        class="inline-flex size-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-black/[0.06] hover:text-foreground dark:hover:bg-white/[0.1]"
        @click.stop="clearValue"
      >
        <X class="size-3" />
      </span>
    </button>

    <div
      v-if="open"
      class="absolute top-full z-50 mt-1.5 w-[244px] rounded-xl border border-border bg-[var(--lumina-sheet)] p-3 shadow-[var(--lumina-shadow-float)]"
      :class="align === 'right' ? 'right-0' : 'left-0'"
    >
      <div class="mb-2 flex items-center justify-between">
        <button
          type="button"
          class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
          @click="stepMonth(-1)"
        >
          <ChevronLeft class="size-3.5" />
        </button>
        <span class="text-xs font-semibold tabular-nums text-foreground">
          {{ viewYear }} 年 {{ viewMonth + 1 }} 月
        </span>
        <button
          type="button"
          class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
          @click="stepMonth(1)"
        >
          <ChevronRight class="size-3.5" />
        </button>
      </div>

      <div class="mb-1 grid grid-cols-7 text-center text-[10.5px] font-medium text-muted-foreground">
        <span v-for="w in WEEKDAYS" :key="w" class="py-1">{{ w }}</span>
      </div>

      <div class="grid grid-cols-7 gap-0.5 text-center">
        <button
          v-for="cell in calendarDays"
          :key="cell.ymd"
          type="button"
          class="flex size-7 items-center justify-center rounded-md text-[11.5px] tabular-nums transition-colors"
          :class="[
            modelValue === cell.ymd
              ? 'bg-primary font-semibold text-primary-foreground'
              : cell.ymd === todayYmd
                ? 'border border-primary/40 font-medium text-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                : cell.inMonth
                  ? 'text-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                  : 'text-muted-foreground/45 hover:bg-black/[0.03] dark:hover:bg-white/[0.05]',
          ]"
          @click="selectDay(cell.ymd)"
        >
          {{ cell.day }}
        </button>
      </div>

      <div class="mt-2 flex items-center justify-between border-t border-border/60 pt-2 text-[11px]">
        <button
          type="button"
          class="text-muted-foreground transition-colors hover:text-foreground"
          @click="clearValue"
        >
          清空
        </button>
        <button
          type="button"
          class="font-medium text-blue-600 transition-opacity hover:opacity-80 dark:text-blue-400"
          @click="selectToday"
        >
          今天
        </button>
      </div>
    </div>
  </div>
</template>
