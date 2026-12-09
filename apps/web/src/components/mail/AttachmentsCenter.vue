<script setup lang="ts">
import {
  ArrowDownUp,
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileImage,
  FileText,
  Loader2,
  Menu,
  Paperclip,
  Search,
  X,
} from 'lucide-vue-next'
import { formatAttachmentSize, formatEmailDate } from '~/composables/useMailFormatters'
import { getAccountSidebarLabel, resolveAccountColor } from '~/lib/account-appearance'
import type { AccountSummary } from '~/types/mail'

type AttachmentCenterItem = {
  id: string
  accountId: string
  emailId: string | null
  source: string
  filename: string
  contentType: string
  size: number
  category: 'pdf' | 'image' | 'doc' | 'archive' | 'other'
  scanStatus: string
  scanVerdict?: string | null
  pdfPageCount?: number | null
  createdAt: string
  email?: {
    id: string
    subject: string
    fromName?: string | null
    fromAddress: string
    date: string
  } | null
  account?: {
    id: string
    email: string
    alias?: string | null
    color?: string | null
    provider: string
    host?: string | null
  } | null
}

type AttachmentsCenterResponse = {
  attachments: AttachmentCenterItem[]
  total: number
  hasMore: boolean
  nextOffset: number
}

const props = defineProps<{
  accounts: AccountSummary[]
}>()

const emit = defineEmits<{
  openNavigation: []
  openEmail: [payload: { emailId: string; accountId: string }]
}>()

const categories = [
  { id: 'all', label: '全部' },
  { id: 'invoice', label: '财务 / 发票' },
  { id: 'pdf', label: 'PDF' },
  { id: 'image', label: '图片' },
  { id: 'doc', label: '文档' },
  { id: 'archive', label: '压缩包' },
  { id: 'other', label: '其他' },
] as const

const searchInput = ref('')
const activeCategory = ref<(typeof categories)[number]['id']>('all')
const activeAccountId = ref('all')
const sortOrder = ref<'desc' | 'asc'>('desc')
const items = ref<AttachmentCenterItem[]>([])
const total = ref(0)
const hasMore = ref(false)
const nextOffset = ref(0)
const isLoading = ref(false)
const isLoadingMore = ref(false)
const previewItem = ref<AttachmentCenterItem | null>(null)

let searchTimer: ReturnType<typeof setTimeout> | null = null

async function fetchAttachments(append = false) {
  if (append) {
    if (isLoadingMore.value || !hasMore.value) return
    isLoadingMore.value = true
  } else {
    isLoading.value = true
  }

  try {
    const res = await $fetch<AttachmentsCenterResponse>('/api/attachments', {
      query: {
        q: searchInput.value.trim() || undefined,
        category: activeCategory.value !== 'all' ? activeCategory.value : undefined,
        accountId: activeAccountId.value !== 'all' ? activeAccountId.value : undefined,
        sort: sortOrder.value,
        limit: 50,
        offset: append ? nextOffset.value : 0,
      },
    })
    items.value = append ? [...items.value, ...res.attachments] : res.attachments
    total.value = res.total
    hasMore.value = res.hasMore
    nextOffset.value = res.nextOffset
  } finally {
    isLoading.value = false
    isLoadingMore.value = false
  }
}

watch([activeCategory, activeAccountId, sortOrder], () => {
  void fetchAttachments(false)
})

watch(searchInput, () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    void fetchAttachments(false)
  }, 240)
})

onMounted(() => {
  void fetchAttachments(false)
})

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
})

function canPreview(item: AttachmentCenterItem) {
  return item.category === 'image' || item.category === 'pdf'
}

function categoryIcon(category: AttachmentCenterItem['category']) {
  if (category === 'image') return FileImage
  if (category === 'archive') return FileArchive
  return FileText
}

function categoryBadge(category: AttachmentCenterItem['category']) {
  if (category === 'pdf') return 'PDF'
  if (category === 'image') return 'IMG'
  if (category === 'doc') return 'DOC'
  if (category === 'archive') return 'ZIP'
  return 'FILE'
}
</script>

<template>
  <section class="lumina-sheet flex h-full min-h-0 flex-1 flex-col overflow-hidden lg:rounded-2xl">
    <!-- Top Header -->
    <header class="shrink-0 border-b border-border/60 px-4 py-3 lg:px-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06] lg:hidden"
            aria-label="打开导航"
            @click="emit('openNavigation')"
          >
            <Menu class="size-[18px]" />
          </button>
          <Paperclip class="size-4 shrink-0 text-muted-foreground" />
          <h2 class="truncate text-[15px] font-semibold tracking-tight text-foreground">全部附件</h2>
          <span class="rounded-full bg-black/[0.05] px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground dark:bg-white/[0.08]">
            {{ total }}
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <div class="relative flex w-52 items-center sm:w-64">
            <Search class="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
            <input
              v-model="searchInput"
              type="text"
              class="h-8 w-full rounded-[9px] border border-border/70 bg-[var(--lumina-sheet-subtle)] pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground focus:border-foreground/30 focus:outline-none"
              placeholder="搜索文件名、主题或发件人..."
            >
            <button
              v-if="searchInput"
              type="button"
              class="absolute right-2 text-muted-foreground hover:text-foreground"
              @click="searchInput = ''"
            >
              <X class="size-3.5" />
            </button>
          </div>

          <a
            href="/api/attachments/export-invoices"
            class="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border/70 bg-[var(--lumina-sheet)] px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            <Download class="size-3.5" />
            <span>打包发票</span>
          </a>

          <button
            type="button"
            class="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border/70 bg-[var(--lumina-sheet)] px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
            @click="sortOrder = sortOrder === 'desc' ? 'asc' : 'desc'"
          >
            <ArrowDownUp class="size-3.5" />
            <span>{{ sortOrder === 'desc' ? '最新优先' : '最早优先' }}</span>
          </button>
        </div>
      </div>

      <!-- Category & Account Filter Bar -->
      <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            v-for="cat in categories"
            :key="cat.id"
            type="button"
            class="shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors"
            :class="activeCategory === cat.id
              ? 'bg-primary text-primary-foreground'
              : 'bg-black/[0.045] text-muted-foreground hover:bg-black/[0.08] hover:text-foreground dark:bg-white/[0.06] dark:hover:bg-white/[0.1]'"
            @click="activeCategory = cat.id"
          >
            {{ cat.label }}
          </button>
        </div>

        <div v-if="props.accounts.length > 1" class="flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            class="shrink-0 rounded-lg px-2 py-1 text-[11.5px] transition-colors"
            :class="activeAccountId === 'all' ? 'bg-black/[0.07] font-medium text-foreground dark:bg-white/[0.1]' : 'text-muted-foreground hover:text-foreground'"
            @click="activeAccountId = 'all'"
          >
            全部邮箱
          </button>
          <button
            v-for="account in props.accounts"
            :key="account.id"
            type="button"
            class="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-[11.5px] transition-colors"
            :class="activeAccountId === account.id ? 'bg-black/[0.07] font-medium text-foreground dark:bg-white/[0.1]' : 'text-muted-foreground hover:text-foreground'"
            @click="activeAccountId = account.id"
          >
            <span class="size-2 rounded-full" :style="{ backgroundColor: resolveAccountColor(account) }" />
            <span class="max-w-[110px] truncate">{{ getAccountSidebarLabel(account) }}</span>
          </button>
        </div>
      </div>
    </header>

    <!-- Attachment List -->
    <div class="flex-1 overflow-y-auto px-4 py-4 lg:px-6">
      <div v-if="isLoading" class="flex h-48 items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 class="size-4 animate-spin" />
        <span>正在加载附件...</span>
      </div>

      <div v-else-if="!items.length" class="flex h-56 flex-col items-center justify-center gap-2 text-center">
        <Paperclip class="size-8 text-muted-foreground/40" />
        <div class="text-sm font-medium text-foreground">暂无匹配的附件</div>
        <div class="text-xs text-muted-foreground">可尝试切换文件类型或清空搜索词</div>
      </div>

      <div v-else class="grid gap-2">
        <div
          v-for="item in items"
          :key="item.id"
          class="group flex flex-col gap-2.5 rounded-xl border border-border/70 bg-[var(--lumina-sheet-subtle)]/70 px-3.5 py-3 transition-colors hover:border-foreground/20 hover:bg-[var(--lumina-sheet-subtle)] sm:flex-row sm:items-center sm:justify-between"
        >
          <div class="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
            <div class="flex size-10 shrink-0 flex-col items-center justify-center rounded-xl border border-border/70 bg-[var(--lumina-sheet)] text-muted-foreground">
              <component :is="categoryIcon(item.category)" class="size-4" />
              <span class="mt-0.5 text-[9px] font-semibold tracking-wider">{{ categoryBadge(item.category) }}</span>
            </div>

            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="truncate text-[13.5px] font-medium text-foreground">{{ item.filename }}</span>
                <span class="shrink-0 text-[11.5px] tabular-nums text-muted-foreground">{{ formatAttachmentSize(item.size) }}</span>
              </div>
              <div class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                <span v-if="item.account" class="inline-flex items-center gap-1">
                  <span class="size-1.5 rounded-full" :style="{ backgroundColor: resolveAccountColor(item.account) }" />
                  <span class="max-w-[120px] truncate">{{ getAccountSidebarLabel(item.account) }}</span>
                </span>
                <span v-if="item.email" class="truncate">
                  {{ item.email.fromName || item.email.fromAddress }} · {{ item.email.subject || '(无主题)' }}
                </span>
              </div>
            </div>
          </div>

          <div class="flex shrink-0 items-center justify-between gap-2 sm:justify-end">
            <span class="text-[11.5px] tabular-nums text-muted-foreground">
              {{ formatEmailDate(item.email?.date || item.createdAt) }}
            </span>
            <div class="flex items-center gap-1">
              <AppTooltip v-if="canPreview(item)" content="预览附件">
                <button
                  type="button"
                  class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                  aria-label="预览附件"
                  @click="previewItem = item"
                >
                  <Eye class="size-4" />
                </button>
              </AppTooltip>
              <AppTooltip content="下载附件">
                <a
                  :href="`/api/attachments/${item.id}?download=1`"
                  class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                  aria-label="下载附件"
                >
                  <Download class="size-4" />
                </a>
              </AppTooltip>
              <AppTooltip v-if="item.emailId" content="查看原邮件">
                <button
                  type="button"
                  class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                  aria-label="查看原邮件"
                  @click="emit('openEmail', { emailId: item.emailId!, accountId: item.accountId })"
                >
                  <ExternalLink class="size-4" />
                </button>
              </AppTooltip>
            </div>
          </div>
        </div>

        <div v-if="hasMore" class="flex justify-center pt-3">
          <button
            type="button"
            class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/80 bg-[var(--lumina-sheet)] px-4 text-xs font-medium text-foreground transition-colors hover:bg-black/[0.03] disabled:opacity-50 dark:hover:bg-white/[0.05]"
            :disabled="isLoadingMore"
            @click="fetchAttachments(true)"
          >
            <Loader2 v-if="isLoadingMore" class="size-3.5 animate-spin" />
            <span>{{ isLoadingMore ? '加载中...' : '加载更多附件' }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Inline Preview Modal -->
    <Dialog :open="Boolean(previewItem)" @update:open="(open) => { if (!open) previewItem = null }">
      <DialogContent class="max-w-4xl rounded-2xl">
        <DialogHeader>
          <DialogTitle class="truncate text-sm">{{ previewItem?.filename }}</DialogTitle>
        </DialogHeader>
        <div v-if="previewItem" class="mt-2 flex max-h-[75vh] items-center justify-center overflow-auto rounded-xl bg-black/[0.03] p-2 dark:bg-white/[0.03]">
          <img
            v-if="previewItem.category === 'image'"
            :src="`/api/attachments/${previewItem.id}?inline=1`"
            :alt="previewItem.filename"
            class="max-h-[70vh] max-w-full rounded-lg object-contain"
          >
          <iframe
            v-else-if="previewItem.category === 'pdf'"
            :src="`/api/attachments/${previewItem.id}?inline=1`"
            class="h-[70vh] w-full rounded-lg border-0"
          />
        </div>
      </DialogContent>
    </Dialog>
  </section>
</template>
