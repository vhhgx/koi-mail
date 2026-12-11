<script setup lang="ts">
import {
  ArrowDownUp,
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileImage,
  FileSpreadsheet,
  FileText,
  LayoutGrid,
  List,
  Loader2,
  Menu,
  Paperclip,
  Receipt,
  Search,
  X,
} from 'lucide-vue-next'
import { formatAttachmentSize, formatEmailDate } from '~/composables/useMailFormatters'
import { getAccountCardLabel, resolveAccountColor } from '~/lib/account-appearance'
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
const viewMode = ref<'grid' | 'list'>('grid')
const items = ref<AttachmentCenterItem[]>([])
const total = ref(0)
const hasMore = ref(false)
const nextOffset = ref(0)
const isLoading = ref(false)
const isLoadingMore = ref(false)
const loadError = ref('')
const previewItem = ref<AttachmentCenterItem | null>(null)
const brokenThumbIds = ref<Set<string>>(new Set())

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
    loadError.value = ''
  } catch (error) {
    // 失败必须可见：此前无 catch，请求出错会静默显示"暂无匹配的附件"，
    // 看起来像没数据，且只有手动切换筛选才会重试。
    loadError.value = getErrorMessage(error) || '附件加载失败'
    if (!append) {
      items.value = []
      total.value = 0
      hasMore.value = false
      nextOffset.value = 0
    }
  } finally {
    isLoading.value = false
    isLoadingMore.value = false
  }
}

// 账户列表可能在挂载之后才就绪；此时补一次加载，避免首屏空白要手动切换邮箱才出数据。
watch(() => props.accounts.length, (length, previous) => {
  if (length > 0 && !previous) {
    void fetchAttachments(false)
  }
})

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

function isInvoiceLike(item: AttachmentCenterItem) {
  const hay = `${item.filename} ${item.email?.subject || ''}`.toLowerCase()
  return /invoice|receipt|billing|statement|发票|账单|收据|报销|对账/.test(hay)
}

function markThumbBroken(id: string) {
  const next = new Set(brokenThumbIds.value)
  next.add(id)
  brokenThumbIds.value = next
}

function categoryIcon(item: AttachmentCenterItem) {
  if (isInvoiceLike(item)) return Receipt
  if (item.category === 'image') return FileImage
  if (item.category === 'archive') return FileArchive
  if (/\.(xlsx?|csv)$/i.test(item.filename)) return FileSpreadsheet
  return FileText
}

function categoryBadge(item: AttachmentCenterItem) {
  if (isInvoiceLike(item)) return '发票 / 账单'
  if (item.category === 'pdf') return 'PDF'
  if (item.category === 'image') return '图片'
  if (item.category === 'doc') return '文档'
  if (item.category === 'archive') return '压缩包'
  return '文件'
}

function coverToneClass(item: AttachmentCenterItem) {
  if (isInvoiceLike(item)) return 'bg-amber-500/[0.08] text-amber-700 dark:bg-amber-400/10 dark:text-amber-300'
  if (item.category === 'pdf') return 'bg-rose-500/[0.08] text-rose-700 dark:bg-rose-400/10 dark:text-rose-300'
  if (item.category === 'doc') return 'bg-blue-500/[0.08] text-blue-700 dark:bg-blue-400/10 dark:text-blue-300'
  if (item.category === 'archive') return 'bg-violet-500/[0.08] text-violet-700 dark:bg-violet-400/10 dark:text-violet-300'
  return 'bg-black/[0.04] text-muted-foreground dark:bg-white/[0.06]'
}
</script>

<template>
  <section class="lumina-sheet flex h-full min-h-0 flex-1 flex-col overflow-hidden lg:rounded-2xl">
    <!-- Compact Unified Top Header -->
    <header class="shrink-0 border-b border-border/60 px-4 py-3 lg:px-6">
      <div class="flex flex-wrap items-center justify-between gap-2.5">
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
          <div class="relative flex w-48 items-center sm:w-60">
            <Search class="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
            <input
              v-model="searchInput"
              type="text"
              class="h-8 w-full rounded-[9px] border border-transparent bg-black/[0.045] pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground transition-all focus:border-border focus:bg-[var(--lumina-sheet)] focus:outline-none dark:bg-white/[0.055]"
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

          <!-- Grid / List View Switcher -->
          <div class="flex items-center rounded-[9px] border border-border/70 bg-[var(--lumina-sheet-subtle)] p-0.5">
            <AppTooltip content="网格视图">
              <button
                type="button"
                class="inline-flex size-7 items-center justify-center rounded-[7px] transition-colors"
                :class="viewMode === 'grid' ? 'bg-[var(--lumina-sheet)] text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'"
                aria-label="网格视图"
                @click="viewMode = 'grid'"
              >
                <LayoutGrid class="size-3.5" />
              </button>
            </AppTooltip>
            <AppTooltip content="列表视图">
              <button
                type="button"
                class="inline-flex size-7 items-center justify-center rounded-[7px] transition-colors"
                :class="viewMode === 'list' ? 'bg-[var(--lumina-sheet)] text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'"
                aria-label="列表视图"
                @click="viewMode = 'list'"
              >
                <List class="size-3.5" />
              </button>
            </AppTooltip>
          </div>

          <a
            href="/api/attachments/export-invoices"
            class="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border/70 bg-[var(--lumina-sheet)] px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.05]"
          >
            <Download class="size-3.5 text-muted-foreground" />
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
        <div class="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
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

        <div v-if="props.accounts.length > 1" class="no-scrollbar flex items-center gap-1 overflow-x-auto">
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
            <span class="max-w-[110px] truncate">{{ getAccountCardLabel(account) }}</span>
          </button>
        </div>
      </div>
    </header>

    <!-- Content Area -->
    <div class="flex-1 overflow-y-auto px-4 py-4 lg:px-6 lg:py-5">
      <div v-if="isLoading" class="flex h-48 items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 class="size-4 animate-spin" />
        <span>正在加载附件...</span>
      </div>

      <div v-else-if="loadError" class="flex h-56 flex-col items-center justify-center gap-2 text-center">
        <Paperclip class="size-8 text-muted-foreground/35" />
        <div class="text-sm font-medium text-foreground">附件加载失败</div>
        <div class="max-w-md text-xs text-muted-foreground">{{ loadError }}</div>
        <button
          type="button"
          class="mt-1 rounded-lg border border-border/70 bg-[var(--lumina-sheet)] px-3 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
          @click="fetchAttachments(false)"
        >
          重试
        </button>
      </div>

      <div v-else-if="!items.length" class="flex h-56 flex-col items-center justify-center gap-2 text-center">
        <Paperclip class="size-8 text-muted-foreground/35" />
        <div class="text-sm font-medium text-foreground">暂无匹配的附件</div>
        <div class="text-xs text-muted-foreground">可尝试切换文件类型或清空搜索词</div>
      </div>

      <template v-else>
        <!-- GRID VIEW (Finder / Drive Style with Real Image Thumbnails) -->
        <div
          v-if="viewMode === 'grid'"
          class="mx-auto grid max-w-[1360px] grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          <div
            v-for="item in items"
            :key="item.id"
            class="group flex flex-col overflow-hidden rounded-2xl border border-border/70 bg-[var(--lumina-sheet)] transition-all duration-150 hover:border-foreground/25 hover:shadow-sm"
          >
            <!-- 16:10 Visual Cover / Thumbnail -->
            <div
              class="relative aspect-[16/10] w-full overflow-hidden border-b border-border/55"
              :class="canPreview(item) ? 'cursor-pointer' : ''"
              @click="canPreview(item) && (previewItem = item)"
            >
              <img
                v-if="item.category === 'image' && !brokenThumbIds.has(item.id)"
                :src="`/api/attachments/${item.id}?inline=1`"
                :alt="item.filename"
                loading="lazy"
                class="size-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                @error="markThumbBroken(item.id)"
              >
              <div
                v-else
                class="flex size-full flex-col items-center justify-center gap-2"
                :class="coverToneClass(item)"
              >
                <component :is="categoryIcon(item)" class="size-8 stroke-[1.6]" />
                <span class="rounded-full bg-[var(--lumina-sheet)]/85 px-2.5 py-0.5 text-[10.5px] font-semibold tracking-wide">
                  {{ categoryBadge(item) }}
                </span>
              </div>

              <!-- Hover Glass Actions Pill -->
              <div class="lumina-glass-pill absolute right-2 top-2 flex items-center gap-0.5 rounded-lg p-0.5 opacity-0 shadow-sm transition-opacity group-hover:opacity-100">
                <AppTooltip v-if="canPreview(item)" content="预览">
                  <button
                    type="button"
                    class="inline-flex size-7 items-center justify-center rounded-md text-foreground hover:bg-black/[0.08] dark:hover:bg-white/[0.12]"
                    @click.stop="previewItem = item"
                  >
                    <Eye class="size-3.5" />
                  </button>
                </AppTooltip>
                <AppTooltip content="下载">
                  <a
                    :href="`/api/attachments/${item.id}?download=1`"
                    class="inline-flex size-7 items-center justify-center rounded-md text-foreground hover:bg-black/[0.08] dark:hover:bg-white/[0.12]"
                    @click.stop
                  >
                    <Download class="size-3.5" />
                  </a>
                </AppTooltip>
                <AppTooltip v-if="item.emailId" content="查看原邮件">
                  <button
                    type="button"
                    class="inline-flex size-7 items-center justify-center rounded-md text-foreground hover:bg-black/[0.08] dark:hover:bg-white/[0.12]"
                    @click.stop="emit('openEmail', { emailId: item.emailId!, accountId: item.accountId })"
                  >
                    <ExternalLink class="size-3.5" />
                  </button>
                </AppTooltip>
              </div>
            </div>

            <!-- Card Footer Meta -->
            <div class="flex flex-1 flex-col justify-between gap-2 p-3">
              <div class="min-w-0">
                <div class="truncate text-[13px] font-medium text-foreground" :title="item.filename">
                  {{ item.filename }}
                </div>
                <div v-if="item.email" class="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                  {{ item.email.fromName || item.email.fromAddress }} · {{ item.email.subject || '(无主题)' }}
                </div>
              </div>

              <div class="flex items-center justify-between gap-2 border-t border-border/45 pt-2 text-[11px] text-muted-foreground">
                <span v-if="item.account" class="inline-flex min-w-0 items-center gap-1.5">
                  <span class="size-1.5 shrink-0 rounded-full" :style="{ backgroundColor: resolveAccountColor(item.account) }" />
                  <span class="truncate">{{ getAccountCardLabel(item.account) }}</span>
                </span>
                <span class="shrink-0 tabular-nums">
                  {{ formatAttachmentSize(item.size) }} · {{ formatEmailDate(item.email?.date || item.createdAt) }}
                </span>
              </div>
            </div>
          </div>
        </div>

        <!-- LIST VIEW (Clean Aligned Multi-Column Table, Zero Wasted Center Whitespace) -->
        <div
          v-else
          class="mx-auto max-w-[1360px] overflow-hidden rounded-2xl border border-border/70 bg-[var(--lumina-sheet)]"
        >
          <div class="hidden grid-cols-[minmax(200px,2.2fr)_minmax(180px,2fr)_110px_88px_112px_104px] items-center gap-3 border-b border-border/60 bg-[var(--lumina-sheet-subtle)] px-4 py-2 text-[11px] font-medium text-muted-foreground md:grid">
            <span>文件名</span>
            <span>来源邮件</span>
            <span>所属邮箱</span>
            <span class="text-right">大小</span>
            <span class="text-right">时间</span>
            <span class="text-right">操作</span>
          </div>

          <div class="divide-y divide-border/55">
            <div
              v-for="item in items"
              :key="item.id"
              class="grid grid-cols-1 items-center gap-2 px-4 py-2.5 transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.035] md:grid-cols-[minmax(200px,2.2fr)_minmax(180px,2fr)_110px_88px_112px_104px] md:gap-3"
            >
              <!-- Filename + mini thumb/icon -->
              <div class="flex min-w-0 items-center gap-2.5">
                <div
                  class="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/60"
                  :class="item.category === 'image' && !brokenThumbIds.has(item.id) ? 'bg-black/[0.03]' : coverToneClass(item)"
                >
                  <img
                    v-if="item.category === 'image' && !brokenThumbIds.has(item.id)"
                    :src="`/api/attachments/${item.id}?inline=1`"
                    :alt="item.filename"
                    loading="lazy"
                    class="size-full object-cover"
                    @error="markThumbBroken(item.id)"
                  >
                  <component :is="categoryIcon(item)" v-else class="size-4" />
                </div>
                <button
                  type="button"
                  class="min-w-0 truncate text-left text-[13px] font-medium text-foreground hover:underline"
                  @click="canPreview(item) && (previewItem = item)"
                >
                  {{ item.filename }}
                </button>
              </div>

              <!-- Source Email -->
              <div class="min-w-0 truncate text-xs text-muted-foreground">
                <template v-if="item.email">
                  <span class="font-medium text-foreground/80">{{ item.email.fromName || item.email.fromAddress }}</span>
                  <span> · {{ item.email.subject || '(无主题)' }}</span>
                </template>
                <span v-else>-</span>
              </div>

              <!-- Account -->
              <div class="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                <template v-if="item.account">
                  <span class="size-1.5 shrink-0 rounded-full" :style="{ backgroundColor: resolveAccountColor(item.account) }" />
                  <span class="truncate">{{ getAccountCardLabel(item.account) }}</span>
                </template>
              </div>

              <!-- Size -->
              <div class="text-xs tabular-nums text-muted-foreground md:text-right">
                {{ formatAttachmentSize(item.size) }}
              </div>

              <!-- Date -->
              <div class="text-xs tabular-nums text-muted-foreground md:text-right">
                {{ formatEmailDate(item.email?.date || item.createdAt) }}
              </div>

              <!-- Actions -->
              <div class="flex items-center justify-end gap-1">
                <AppTooltip v-if="canPreview(item)" content="预览附件">
                  <button
                    type="button"
                    class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                    @click="previewItem = item"
                  >
                    <Eye class="size-3.5" />
                  </button>
                </AppTooltip>
                <AppTooltip content="下载附件">
                  <a
                    :href="`/api/attachments/${item.id}?download=1`"
                    class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                  >
                    <Download class="size-3.5" />
                  </a>
                </AppTooltip>
                <AppTooltip v-if="item.emailId" content="查看原邮件">
                  <button
                    type="button"
                    class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                    @click="emit('openEmail', { emailId: item.emailId!, accountId: item.accountId })"
                  >
                    <ExternalLink class="size-3.5" />
                  </button>
                </AppTooltip>
              </div>
            </div>
          </div>
        </div>

        <div v-if="hasMore" class="flex justify-center pt-4">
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
      </template>
    </div>

    <!-- In-App Preview Modal -->
    <Dialog :open="Boolean(previewItem)" @update:open="(open) => { if (!open) previewItem = null }">
      <DialogContent class="max-w-4xl rounded-2xl">
        <DialogHeader>
          <div class="flex items-center justify-between gap-3 pr-6">
            <DialogTitle class="truncate text-sm">{{ previewItem?.filename }}</DialogTitle>
            <div v-if="previewItem" class="flex shrink-0 items-center gap-1.5">
              <a
                :href="`/api/attachments/${previewItem.id}?download=1`"
                class="inline-flex h-7 items-center gap-1 rounded-lg border border-border/75 bg-[var(--lumina-sheet)] px-2.5 text-xs font-medium text-foreground hover:bg-black/[0.04]"
              >
                <Download class="size-3.5" />
                <span>下载</span>
              </a>
              <button
                v-if="previewItem.emailId"
                type="button"
                class="inline-flex h-7 items-center gap-1 rounded-lg bg-primary px-2.5 text-xs font-medium text-primary-foreground hover:opacity-90"
                @click="emit('openEmail', { emailId: previewItem.emailId!, accountId: previewItem.accountId }); previewItem = null"
              >
                <ExternalLink class="size-3.5" />
                <span>原邮件</span>
              </button>
            </div>
          </div>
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
