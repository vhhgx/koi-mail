<script setup lang="ts">
import { AlertCircle, Check, Copy, Loader2, PenLine, RefreshCw, Sparkles, X } from 'lucide-vue-next'
import { getErrorMessage } from '~/composables/useMailFormatters'

export type AiDigestRequest = {
  mode: 'selection' | 'sender' | 'review'
  title?: string
  emailIds?: string[]
  fromExact?: string
  accountId?: string | null
  range?: 'today' | 'week' | 'month'
}

type DigestResult = {
  title: string
  emailCount: number
  overview: string
  keyPoints: Array<{ topic: string; summary: string }>
  checklist: Array<{ text: string; owner?: string; due?: string }>
  keyFacts: string[]
  openRisks: string[]
  markdown: string
}

const props = defineProps<{
  open: boolean
  request: AiDigestRequest | null
}>()

const emit = defineEmits<{
  close: []
  draftFromMarkdown: [payload: { subject: string; bodyText: string }]
}>()

const reviewRange = ref<'today' | 'week' | 'month'>('week')
const customFocus = ref('')
const isLoading = ref(false)
const errorMessage = ref('')
const result = ref<DigestResult | null>(null)
const checkedItems = ref<Set<number>>(new Set())
const copied = ref(false)

watch(
  () => [props.open, props.request] as const,
  ([isOpen, req]) => {
    if (!isOpen || !req) return
    errorMessage.value = ''
    result.value = null
    checkedItems.value = new Set()
    customFocus.value = ''
    if (req.range) {
      reviewRange.value = req.range
    }
    if (req.mode !== 'review') {
      void runDigest()
    }
  },
  { immediate: true },
)

async function runDigest() {
  if (!props.request) return
  isLoading.value = true
  errorMessage.value = ''
  checkedItems.value = new Set()
  try {
    const response = await $fetch<{ result: DigestResult }>('/api/ai/digest', {
      method: 'POST',
      body: {
        emailIds: props.request.emailIds,
        fromExact: props.request.fromExact,
        accountId: props.request.accountId || undefined,
        range: props.request.mode === 'review' ? reviewRange.value : undefined,
        title: props.request.title,
        focus: customFocus.value.trim() || undefined,
      },
    })
    result.value = response.result
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isLoading.value = false
  }
}

function toggleCheck(index: number) {
  const next = new Set(checkedItems.value)
  if (next.has(index)) next.delete(index)
  else next.add(index)
  checkedItems.value = next
}

async function copyMarkdown() {
  if (!result.value?.markdown) return
  try {
    await navigator.clipboard?.writeText(result.value.markdown)
    copied.value = true
    window.setTimeout(() => { copied.value = false }, 1800)
  } catch {
    // ignore clipboard error
  }
}

function sendAsDraft() {
  if (!result.value) return
  emit('draftFromMarkdown', {
    subject: result.value.title,
    bodyText: result.value.markdown,
  })
  emit('close')
}
</script>

<template>
  <div
    v-if="props.open"
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-3 backdrop-blur-[6px] sm:p-6"
    @click.self="emit('close')"
  >
    <div class="lumina-sheet flex max-h-[88dvh] w-full max-w-[720px] flex-col overflow-hidden rounded-2xl shadow-2xl">
      <!-- Header -->
      <header class="flex h-[54px] shrink-0 items-center justify-between gap-3 border-b border-border/60 bg-[var(--lumina-canvas-elevated)] px-5">
        <div class="flex min-w-0 items-center gap-2">
          <div class="flex size-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300">
            <Sparkles class="size-3.5" />
          </div>
          <div class="min-w-0">
            <h2 class="truncate text-[14.5px] font-semibold tracking-tight text-foreground">
              {{ props.request?.mode === 'review' ? 'AI 工作回顾' : props.request?.title || 'AI 多邮件要点与清单整理' }}
            </h2>
          </div>
        </div>
        <button
          type="button"
          class="inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
          aria-label="关闭"
          @click="emit('close')"
        >
          <X class="size-4" />
        </button>
      </header>

      <!-- Controls Bar -->
      <div class="flex shrink-0 flex-wrap items-center gap-2 border-b border-border/60 bg-[var(--lumina-sheet-subtle)] px-5 py-3">
        <div v-if="props.request?.mode === 'review'" class="flex items-center gap-1 rounded-lg border border-border/70 bg-[var(--lumina-sheet)] p-0.5">
          <button
            v-for="opt in [{ id: 'today', label: '今日' }, { id: 'week', label: '近 7 天' }, { id: 'month', label: '近 30 天' }] as const"
            :key="opt.id"
            type="button"
            class="h-7 rounded-md px-2.5 text-xs font-medium transition-colors"
            :class="reviewRange === opt.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'"
            @click="reviewRange = opt.id"
          >
            {{ opt.label }}
          </button>
        </div>

        <input
          v-model="customFocus"
          type="text"
          class="h-8 min-w-[180px] flex-1 rounded-[9px] border border-border/70 bg-[var(--lumina-sheet)] px-3 text-xs outline-none placeholder:text-muted-foreground/70 focus:border-foreground/40"
          placeholder="可选：补充关注重点（例如：只提取报价与截止时间）"
          @keydown.enter.prevent="runDigest"
        >

        <button
          type="button"
          class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[9px] bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          :disabled="isLoading"
          @click="runDigest"
        >
          <Loader2 v-if="isLoading" class="size-3.5 animate-spin" />
          <RefreshCw v-else class="size-3.5" />
          <span>{{ isLoading ? '整理中...' : result ? '重新整理' : '开始整理' }}</span>
        </button>
      </div>

      <!-- Body -->
      <div class="min-h-0 flex-1 overflow-y-auto p-5">
        <div v-if="errorMessage" class="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
          <AlertCircle class="mt-0.5 size-4 shrink-0" />
          <span>{{ errorMessage }}</span>
        </div>

        <div v-else-if="isLoading" class="flex flex-col items-center justify-center gap-3 py-14 text-center">
          <Loader2 class="size-6 animate-spin text-muted-foreground" />
          <div class="text-xs text-muted-foreground">正在聚合邮件内容并提炼要点与待办清单...</div>
        </div>

        <div v-else-if="!result" class="py-12 text-center text-xs text-muted-foreground">
          选择时间范围并点击「开始整理」，AI 将为你汇总邮件进展、待办清单与关键信息。
        </div>

        <div v-else class="flex flex-col gap-4">
          <div class="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>共聚合分析 <strong class="text-foreground">{{ result.emailCount }}</strong> 封邮件</span>
          </div>

          <!-- Overview -->
          <div class="lumina-inset-group rounded-[13px] p-4">
            <div class="text-xs font-semibold text-foreground">整体概况</div>
            <p class="mt-1.5 text-[13px] leading-relaxed text-foreground/90 whitespace-pre-wrap">{{ result.overview }}</p>
          </div>

          <!-- Key Points -->
          <div v-if="result.keyPoints.length" class="grid gap-2">
            <div class="px-1 text-xs font-medium text-muted-foreground">核心要点</div>
            <div class="lumina-inset-group divide-y divide-border/60 overflow-hidden rounded-[13px]">
              <div v-for="(point, idx) in result.keyPoints" :key="idx" class="px-4 py-3">
                <div class="text-xs font-semibold text-foreground">{{ point.topic }}</div>
                <div class="mt-1 text-xs leading-relaxed text-muted-foreground">{{ point.summary }}</div>
              </div>
            </div>
          </div>

          <!-- Interactive Checklist -->
          <div v-if="result.checklist.length" class="grid gap-2">
            <div class="px-1 text-xs font-medium text-muted-foreground">待办清单（可勾选）</div>
            <div class="lumina-inset-group divide-y divide-border/60 overflow-hidden rounded-[13px]">
              <button
                v-for="(item, idx) in result.checklist"
                :key="idx"
                type="button"
                role="checkbox"
                :aria-checked="checkedItems.has(idx)"
                class="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                @click="toggleCheck(idx)"
              >
                <span
                  class="mt-0.5 flex size-[17px] shrink-0 items-center justify-center rounded-[5px] border transition-all"
                  :class="checkedItems.has(idx)
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border/90 bg-[var(--lumina-sheet)] text-transparent'"
                >
                  <Check class="size-3 stroke-[2.75]" />
                </span>
                <div class="min-w-0 flex-1">
                  <div class="text-[13px] text-foreground" :class="checkedItems.has(idx) ? 'line-through opacity-55' : ''">
                    {{ item.text }}
                  </div>
                  <div v-if="item.owner || item.due" class="mt-1 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
                    <span v-if="item.owner">相关人：{{ item.owner }}</span>
                    <span v-if="item.due">截止：{{ item.due }}</span>
                  </div>
                </div>
              </button>
            </div>
          </div>

          <!-- Key Facts -->
          <div v-if="result.keyFacts.length" class="grid gap-2">
            <div class="px-1 text-xs font-medium text-muted-foreground">关键信息（金额 / 日期 / 单号 / 链接）</div>
            <div class="lumina-inset-group rounded-[13px] px-4 py-3">
              <ul class="grid gap-1.5 text-xs text-foreground/90">
                <li v-for="(fact, idx) in result.keyFacts" :key="idx">· {{ fact }}</li>
              </ul>
            </div>
          </div>

          <!-- Open Risks -->
          <div v-if="result.openRisks.length" class="rounded-[13px] border border-amber-500/25 bg-amber-500/[0.07] px-4 py-3">
            <div class="text-xs font-semibold text-amber-800 dark:text-amber-200">待跟进 / 风险提醒</div>
            <ul class="mt-1.5 grid gap-1 text-xs text-amber-900/90 dark:text-amber-100/90">
              <li v-for="(risk, idx) in result.openRisks" :key="idx">· {{ risk }}</li>
            </ul>
          </div>
        </div>
      </div>

      <!-- Footer -->
      <footer v-if="result" class="flex shrink-0 items-center justify-end gap-2 border-t border-border/60 bg-[var(--lumina-sheet)] px-5 py-3">
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border/80 bg-[var(--lumina-sheet)] px-3 text-xs font-medium text-foreground transition-colors hover:bg-black/[0.03]"
          @click="copyMarkdown"
        >
          <Check v-if="copied" class="size-3.5 text-emerald-600" />
          <Copy v-else class="size-3.5" />
          <span>{{ copied ? '已复制 Markdown' : '复制 Markdown' }}</span>
        </button>
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
          @click="sendAsDraft"
        >
          <PenLine class="size-3.5" />
          <span>转为写邮件草稿</span>
        </button>
      </footer>
    </div>
  </div>
</template>
