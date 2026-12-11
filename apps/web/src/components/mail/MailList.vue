<script setup lang="ts">
import {
  AlignJustify,
  Archive,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Inbox,
  Languages,
  Layers,
  List,
  Loader2,
  Mail,
  MailOpen,
  Menu,
  PanelLeftOpen,
  Paperclip,
  PenLine,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-vue-next'
import { formatEmailDate } from '~/composables/useMailFormatters'
import { showToast } from '~/composables/useToast'
import { detectAccountProvider, getAccountCardLabel, getAccountSidebarLabel, resolveAccountColor } from '~/lib/account-appearance'
import type { AccountSummary, EmailListItem, FolderItem } from '~/types/mail'

type RollupRule = {
  id: string
  name: string
  enabled: boolean
  fromContains?: string
  subjectContains?: string
}

type AdvancedFilters = {
  accountId: string
  from: string
  to: string
  subject: string
  dateFrom: string
  dateTo: string
  hasAttachment: string
}

type SenderGroupItem = {
  fromAddress: string
  fromName: string | null
  totalCount: number
  unreadCount: number
  latestDate: string
  latestSubject: string
  latestSnippet: string | null
  latestEmailId: string
}

const props = defineProps<{
  accounts: AccountSummary[]
  viewTitle: string
  mailboxView: 'new' | 'all' | 'history' | 'starred' | 'sent' | 'archive'
  folders: FolderItem[]
  dedicatedAgentAccounts: AccountSummary[]
  visibleEmails: EmailListItem[]
  selectedEmailId: string | null
  selectedBatchEmailIds: Set<string>
  accountsPending: boolean
  emailsPending: boolean
  hasMoreEmails?: boolean
  isLoadingMoreEmails?: boolean
  loadedEmailCapReached?: boolean
  isMarkingAllRead?: boolean
  isSyncing?: boolean
  isRefreshingBootCache: boolean
  sidebarCollapsed?: boolean
  groupBySender?: boolean
  selectedSenderAddress?: string | null
  senderGroups?: SenderGroupItem[]
  senderGroupsPending?: boolean
}>()

const selectedFolder = defineModel<string>('selectedFolder', { required: true })
const searchInput = defineModel<string>('searchInput', { required: true })
const advancedFilters = defineModel<AdvancedFilters>('advancedFilters', { required: true })
const agentQueueFilters = defineModel<{
  status: 'all' | 'open' | 'in_progress' | 'waiting' | 'closed'
  assignee: string
  assignedOnly: boolean
  sort: 'date_desc' | 'sla_asc' | 'sla_desc'
}>('agentQueueFilters', { required: true })

const emit = defineEmits<{
  selectEmail: [email: EmailListItem]
  toggleBatchEmail: [email: EmailListItem]
  clearBatchSelection: []
  batchOperation: [action: 'mark-read' | 'mark-unread' | 'flag' | 'unflag' | 'archive' | 'delete']
  batchTicketOperation: [payload: {
    status: 'open' | 'in_progress' | 'waiting' | 'closed'
    assignee?: string | null
    closedReason?: string | null
    slaAt?: string | null
  }]
  assignToAgentMailbox: [accountId: string]
  emailOperation: [email: EmailListItem, action: 'mark-read' | 'mark-unread' | 'flag' | 'unflag' | 'archive' | 'delete']
  resetFilters: []
  openNavigation: []
  expandSidebar: []
  compose: []
  toggleGroupBySender: []
  selectSender: [address: string | null]
  aiDigestSelection: []
  aiDigestSender: [payload: { fromAddress: string; fromName: string | null }]
  loadMore: []
  markAllRead: []
  pullRefresh: []
}>()

const searchEl = ref<HTMLInputElement | null>(null)
const listScrollHost = ref<HTMLElement | null>(null)
const loadMoreSentinel = ref<HTMLElement | null>(null)
let loadMoreObserver: IntersectionObserver | null = null

const pullDistance = ref(0)
const isPullRefreshing = ref(false)
const PULL_DEADZONE = 20
const PULL_THRESHOLD = 72
let pullStartY = 0
let pullStartX = 0
let pullEligible = false

function getListViewport(): HTMLElement | null {
  if (!listScrollHost.value) return null
  return listScrollHost.value.querySelector<HTMLElement>('[data-reka-scroll-area-viewport]') ?? listScrollHost.value
}

function handleListTouchStart(event: TouchEvent) {
  if (isPullRefreshing.value || props.isSyncing || event.touches.length !== 1) return
  const touch = event.touches[0]
  if (!touch) return
  const viewport = getListViewport()
  if (!viewport) return
  pullStartY = touch.clientY
  pullStartX = touch.clientX
  pullEligible = viewport.scrollTop <= 1
  pullDistance.value = 0
}

function handleListTouchMove(event: TouchEvent) {
  if (!pullEligible || isPullRefreshing.value || props.isSyncing || event.touches.length !== 1) return
  const touch = event.touches[0]
  if (!touch) return
  const viewport = getListViewport()
  if (viewport && viewport.scrollTop > 1) {
    pullEligible = false
    pullDistance.value = 0
    return
  }
  const deltaY = touch.clientY - pullStartY
  const deltaX = touch.clientX - pullStartX
  if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 12) {
    pullEligible = false
    pullDistance.value = 0
    return
  }
  if (deltaY > PULL_DEADZONE) {
    pullDistance.value = Math.min(108, (deltaY - PULL_DEADZONE) * 0.65)
  } else {
    pullDistance.value = 0
  }
}

function handleListTouchEnd() {
  if (pullEligible && pullDistance.value >= PULL_THRESHOLD && !isPullRefreshing.value && !props.isSyncing) {
    isPullRefreshing.value = true
    emit('pullRefresh')
  }
  pullEligible = false
  pullDistance.value = 0
}

watch(() => props.isSyncing, (syncing) => {
  if (!syncing) {
    isPullRefreshing.value = false
  }
})

function setupLoadMoreObserver() {
  loadMoreObserver?.disconnect()
  loadMoreObserver = null
  if (typeof IntersectionObserver === 'undefined' || !loadMoreSentinel.value) {
    return
  }
  loadMoreObserver = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        if (props.hasMoreEmails && !props.isLoadingMoreEmails && !props.emailsPending) {
          emit('loadMore')
        }
      }
    },
    { rootMargin: '240px 0px' },
  )
  loadMoreObserver.observe(loadMoreSentinel.value)
}

watch(loadMoreSentinel, () => {
  setupLoadMoreObserver()
})

onBeforeUnmount(() => {
  loadMoreObserver?.disconnect()
  loadMoreObserver = null
})

const showFilters = ref(false)
const showBatchAgentDrawer = ref(false)

type MailListDensity = 'comfortable' | 'compact'
const DENSITY_STORAGE_KEY = 'lumina:mail-list-density'
const listDensity = ref<MailListDensity>(
  typeof window !== 'undefined' && localStorage.getItem(DENSITY_STORAGE_KEY) === 'compact'
    ? 'compact'
    : 'comfortable',
)

const densityLabel = computed(() => (
  listDensity.value === 'compact' ? '仅标题（无摘要）' : '含摘要视图'
))

function cycleListDensity() {
  const next: MailListDensity = listDensity.value === 'comfortable' ? 'compact' : 'comfortable'
  listDensity.value = next
  if (typeof window !== 'undefined') {
    try { localStorage.setItem(DENSITY_STORAGE_KEY, next) } catch {}
  }
}

const filterDraft = ref<AdvancedFilters>({ ...advancedFilters.value })
watch(advancedFilters, (value) => {
  filterDraft.value = { ...value }
}, { deep: true })

function applyFilterDraft() {
  advancedFilters.value = { ...filterDraft.value }
  showFilters.value = false
}

function resetAllFilters() {
  emit('resetFilters')
  filterDraft.value = {
    accountId: 'all',
    from: '',
    to: '',
    subject: '',
    dateFrom: '',
    dateTo: '',
    hasAttachment: 'all',
  }
  showFilters.value = false
}
const selectedAssignAccountId = ref('')
const batchTicketStatus = ref<'open' | 'in_progress' | 'waiting' | 'closed'>('in_progress')
const batchTicketAssignee = ref('')
const batchTicketSlaAt = ref('')
const batchTicketClosedReason = ref('')

defineExpose({
  focusSearch() {
    searchEl.value?.focus()
  },
  getScrollTop() {
    return getListViewport()?.scrollTop ?? 0
  },
  setScrollTop(top: number) {
    const viewport = getListViewport()
    if (viewport) {
      viewport.scrollTop = top
    }
  },
})

watch(() => props.dedicatedAgentAccounts, (accounts) => {
  if (!accounts.length) {
    selectedAssignAccountId.value = ''
    return
  }
  if (!selectedAssignAccountId.value || !accounts.some((account) => account.id === selectedAssignAccountId.value)) {
    selectedAssignAccountId.value = accounts[0].id
  }
}, { immediate: true })

const activeFilterCount = computed(() => {
  let count = 0
  if (props.mailboxView !== 'history' && advancedFilters.value.accountId !== 'all') count += 1
  if (advancedFilters.value.from) count += 1
  if (advancedFilters.value.to) count += 1
  if (advancedFilters.value.subject) count += 1
  if (advancedFilters.value.dateFrom || advancedFilters.value.dateTo) count += 1
  if (advancedFilters.value.hasAttachment !== 'all') count += 1
  if (agentQueueFilters.value.status !== 'all') count += 1
  if (agentQueueFilters.value.assignee) count += 1
  if (agentQueueFilters.value.assignedOnly) count += 1
  return count
})

function accountDotStyle(account: { id: string; color?: string | null }) {
  return { backgroundColor: resolveAccountColor(account) }
}

function correspondent(email: EmailListItem) {
  return props.mailboxView === 'sent'
    ? email.to
    : email.fromName || email.fromAddress
}

function folderLabel(folder: FolderItem) {
  const roleMap: Record<string, string> = {
    inbox: '收件箱',
    sent: '已发送',
    drafts: '草稿',
    trash: '已删除',
    junk: '垃圾邮件',
    archive: '归档',
    all: '所有邮件',
  }
  return roleMap[folder.role ?? ''] ?? folder.name ?? folder.path
}

const SYSTEM_LIST_LABELS = new Set([
  'inbox', 'archive', 'sent', 'drafts', 'trash', 'spam', 'junk', 'starred', 'agent assigned', 'important',
  '收件箱', '归档', '已发送', '草稿箱', '草稿', '已删除', '垃圾邮件', '垃圾箱', '星标', '重要',
])

function visibleEmailLabels(labels?: string[]) {
  if (!Array.isArray(labels) || !labels.length) return []
  return labels.filter((label) => {
    const trimmed = label.trim()
    if (!trimmed) return false
    const lower = trimmed.toLowerCase()
    return !SYSTEM_LIST_LABELS.has(lower) && !lower.startsWith('assigned-source:') && !lower.startsWith('folder:')
  })
}

function ticketStatusLabel(status?: string | null) {
  const statusMap: Record<string, string> = {
    open: '待处理',
    in_progress: '处理中',
    waiting: '等待回复',
    closed: '已关闭',
  }
  return status ? statusMap[status] ?? status : ''
}

function submitBatchTicketOperation() {
  emit('batchTicketOperation', {
    status: batchTicketStatus.value,
    assignee: batchTicketAssignee.value.trim() || undefined,
    closedReason: batchTicketStatus.value === 'closed' ? batchTicketClosedReason.value.trim() || null : null,
    slaAt: batchTicketSlaAt.value ? new Date(batchTicketSlaAt.value).toISOString() : undefined,
  })
  showBatchAgentDrawer.value = false
}

const hasVisibleContent = computed(() => props.visibleEmails.length > 0)
const isLoadingWithoutContent = computed(() => (props.accountsPending || props.emailsPending) && !hasVisibleContent.value)

const rollupRules = ref<RollupRule[]>([])
const expandedRollupIds = ref<Set<string>>(new Set())
const showRollupModal = ref(false)
const savingRollupRules = ref(false)
const newRollupName = ref('')
const newRollupFrom = ref('')
const newRollupSubject = ref('')

// Right-click context menu for email items
const contextMenu = ref<{ x: number; y: number; email: EmailListItem } | null>(null)
const contextNewRuleName = ref('')
const contextTranslateExpanded = ref(false)
const CONTEXT_TRANSLATE_LANGS = ['简体中文', '繁體中文', 'English', '日本語', '한국어', 'Français', 'Deutsch', 'Español']
const SENDER_TRANSLATE_STORAGE_KEY = 'lumina:sender-translate-langs'

function getRememberedSenderTranslateLang(fromAddress?: string | null): string {
  if (!fromAddress || typeof window === 'undefined') return ''
  try {
    const map = JSON.parse(localStorage.getItem(SENDER_TRANSLATE_STORAGE_KEY) || '{}') as Record<string, string>
    return map[fromAddress.toLowerCase()] || ''
  } catch {
    return ''
  }
}

function triggerContextTranslate(email: EmailListItem, lang: string) {
  if (email.fromAddress && typeof window !== 'undefined') {
    try {
      const map = JSON.parse(localStorage.getItem(SENDER_TRANSLATE_STORAGE_KEY) || '{}') as Record<string, string>
      map[email.fromAddress.toLowerCase()] = lang
      localStorage.setItem(SENDER_TRANSLATE_STORAGE_KEY, JSON.stringify(map))
    } catch {
      // ignore
    }
  }
  emit('selectEmail', email)
  window.dispatchEvent(new CustomEvent('lumina:trigger-translate', {
    detail: { emailId: email.id, targetLanguage: lang },
  }))
  showToast(`已记住该发件人默认翻译为「${lang}」`, { type: 'success' })
  closeContextMenu()
}

function getZoomScale(): number {
  if (typeof window === 'undefined') return 1
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--lumina-font-scale').trim()
  const parsed = Number.parseFloat(raw)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1
}

function openEmailContextMenu(event: MouseEvent, email: EmailListItem) {
  const scale = getZoomScale()
  const menuW = 248
  const menuH = 340
  const vw = window.innerWidth / scale
  const vh = window.innerHeight / scale
  let x = event.clientX / scale
  let y = event.clientY / scale
  if (x + menuW > vw - 8) x = Math.max(8, vw - menuW - 8)
  if (y + menuH > vh - 8) y = Math.max(8, vh - menuH - 8)
  contextNewRuleName.value = ''
  contextTranslateExpanded.value = false
  contextMenu.value = { x, y, email }
}

function closeContextMenu() {
  contextMenu.value = null
}

function isEmailInRollupRule(email: EmailListItem, rule: RollupRule): boolean {
  const addr = (email.fromAddress || '').toLowerCase()
  if (!addr) return false
  const tokens = (rule.fromContains || '').split(/[,，]/).map((s) => s.trim().toLowerCase()).filter(Boolean)
  return tokens.includes(addr)
}

async function toggleEmailInRollupRule(email: EmailListItem, rule: RollupRule) {
  const addr = (email.fromAddress || '').toLowerCase()
  if (!addr) return
  const tokens = (rule.fromContains || '').split(/[,，]/).map((s) => s.trim()).filter(Boolean)
  const exists = tokens.some((t) => t.toLowerCase() === addr)
  const nextTokens = exists ? tokens.filter((t) => t.toLowerCase() !== addr) : [...tokens, addr]
  const nextRules = rollupRules.value.map((r) =>
    r.id === rule.id ? { ...r, enabled: true, fromContains: nextTokens.join(', ') || undefined } : r,
  )
  await saveRollupRules(nextRules)
  closeContextMenu()
}

async function createRollupRuleForEmail(email: EmailListItem) {
  const name = contextNewRuleName.value.trim()
  const addr = (email.fromAddress || '').toLowerCase()
  if (!name || !addr) {
    showToast('请输入新聚合规则名称', { type: 'error' })
    return
  }
  const next: RollupRule[] = [
    ...rollupRules.value,
    {
      id: `rollup-${Date.now().toString(36)}`,
      name,
      enabled: true,
      fromContains: addr,
    },
  ]
  await saveRollupRules(next)
  contextNewRuleName.value = ''
  closeContextMenu()
}

async function loadRollupRules() {
  try {
    const res = await $fetch<{ rules: RollupRule[] }>('/api/rollup-rules')
    rollupRules.value = res.rules || []
  } catch {
    // non-fatal
  }
}

function handleExternalRollupSync() {
  void loadRollupRules()
}

function handleGlobalKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && contextMenu.value) {
    closeContextMenu()
  }
}

onMounted(() => {
  void loadRollupRules()
  window.addEventListener('lumina:rollup-rules-updated', handleExternalRollupSync)
  window.addEventListener('keydown', handleGlobalKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('lumina:rollup-rules-updated', handleExternalRollupSync)
  window.removeEventListener('keydown', handleGlobalKeydown)
})

function matchesRollupRule(email: EmailListItem, rule: RollupRule): boolean {
  const fromTokens = (rule.fromContains || '').split(/[,，]/).map((s) => s.trim().toLowerCase()).filter(Boolean)
  const subjectTokens = (rule.subjectContains || '').split(/[,，]/).map((s) => s.trim().toLowerCase()).filter(Boolean)
  if (!fromTokens.length && !subjectTokens.length) return false
  const fromHaystack = `${email.fromAddress || ''} ${email.fromName || ''}`.toLowerCase()
  const subjectHaystack = `${email.subject || ''}`.toLowerCase()
  const fromHit = fromTokens.some((token) => fromHaystack.includes(token))
  const subjectHit = subjectTokens.some((token) => subjectHaystack.includes(token))
  return fromHit || subjectHit
}

type TimelineItem =
  | { kind: 'bucket'; key: string; sortTime: number; latestDate: string; rule: RollupRule; emails: EmailListItem[]; unreadCount: number }
  | { kind: 'email'; key: string; sortTime: number; email: EmailListItem }

const rollupPartition = computed(() => {
  const enabledRules = rollupRules.value.filter((r) => r.enabled)
  if (props.groupBySender || props.mailboxView === 'sent' || !enabledRules.length) {
    const timeline: TimelineItem[] = props.visibleEmails.map((email) => ({
      kind: 'email',
      key: email.id,
      sortTime: new Date(email.date).getTime() || 0,
      email,
    }))
    return {
      buckets: [] as Array<{ rule: RollupRule; emails: EmailListItem[]; unreadCount: number; latestDate: string }>,
      unbundled: props.visibleEmails,
      timeline,
    }
  }
  const bucketMap = new Map<string, EmailListItem[]>()
  const unbundled: EmailListItem[] = []
  for (const email of props.visibleEmails) {
    const matched = enabledRules.find((rule) => matchesRollupRule(email, rule))
    if (matched) {
      const list = bucketMap.get(matched.id) ?? []
      list.push(email)
      bucketMap.set(matched.id, list)
    } else {
      unbundled.push(email)
    }
  }
  const buckets = enabledRules
    .map((rule) => {
      const emails = (bucketMap.get(rule.id) ?? []).slice().sort(
        (a, b) => (new Date(b.date).getTime() || 0) - (new Date(a.date).getTime() || 0),
      )
      const latestDate = emails[0]?.date ?? ''
      return {
        rule,
        emails,
        unreadCount: emails.filter((e) => !e.isRead).length,
        latestDate,
      }
    })
    .filter((b) => b.emails.length > 0)

  const timeline: TimelineItem[] = [
    ...buckets.map((b) => ({
      kind: 'bucket' as const,
      key: `bucket:${b.rule.id}`,
      sortTime: new Date(b.latestDate).getTime() || 0,
      latestDate: b.latestDate,
      rule: b.rule,
      emails: b.emails,
      unreadCount: b.unreadCount,
    })),
    ...unbundled.map((email) => ({
      kind: 'email' as const,
      key: email.id,
      sortTime: new Date(email.date).getTime() || 0,
      email,
    })),
  ].sort((a, b) => b.sortTime - a.sortTime)

  return { buckets, unbundled, timeline }
})

function toggleRollupExpand(ruleId: string) {
  const next = new Set(expandedRollupIds.value)
  if (next.has(ruleId)) next.delete(ruleId)
  else next.add(ruleId)
  expandedRollupIds.value = next
}

function markRollupBucketRead(emails: EmailListItem[]) {
  const unread = emails.filter((e) => !e.isRead)
  for (const email of unread) {
    emit('emailOperation', email, 'mark-read')
  }
  if (unread.length) {
    showToast(`已将 ${unread.length} 封聚合邮件标为已读`, { type: 'success' })
  }
}

async function saveRollupRules(nextRules: RollupRule[]) {
  savingRollupRules.value = true
  try {
    const res = await $fetch<{ rules: RollupRule[] }>('/api/rollup-rules', {
      method: 'PUT',
      body: { rules: nextRules },
    })
    rollupRules.value = res.rules || nextRules
    showToast('低密度邮件聚合规则已保存', { type: 'success' })
  } catch (error) {
    showToast(error instanceof Error ? error.message : '保存聚合规则失败', { type: 'error' })
  } finally {
    savingRollupRules.value = false
  }
}

async function toggleRollupRuleEnabled(ruleId: string, enabled: boolean) {
  const next = rollupRules.value.map((r) => (r.id === ruleId ? { ...r, enabled } : r))
  await saveRollupRules(next)
}

async function addRollupRule() {
  const name = newRollupName.value.trim()
  const fromContains = newRollupFrom.value.trim()
  const subjectContains = newRollupSubject.value.trim()
  if (!name || (!fromContains && !subjectContains)) {
    showToast('请填写规则名称及至少一项匹配关键词', { type: 'error' })
    return
  }
  const next: RollupRule[] = [
    ...rollupRules.value,
    {
      id: `rollup-${Date.now().toString(36)}`,
      name,
      enabled: true,
      fromContains: fromContains || undefined,
      subjectContains: subjectContains || undefined,
    },
  ]
  await saveRollupRules(next)
  newRollupName.value = ''
  newRollupFrom.value = ''
  newRollupSubject.value = ''
}

async function deleteRollupRule(ruleId: string) {
  const next = rollupRules.value.filter((r) => r.id !== ruleId)
  await saveRollupRules(next)
}

const senderAvatarTones = [
  'bg-blue-500/12 text-blue-700 dark:bg-blue-400/15 dark:text-blue-300',
  'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300',
  'bg-amber-500/14 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300',
  'bg-rose-500/12 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300',
  'bg-violet-500/12 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300',
  'bg-stone-500/12 text-stone-700 dark:bg-stone-400/15 dark:text-stone-300',
]

function senderAvatarTone(address: string) {
  const hash = [...address.toLowerCase()].reduce((sum, ch) => sum + ch.charCodeAt(0), 0)
  return senderAvatarTones[hash % senderAvatarTones.length]
}

function cleanSenderSnippet(snippet?: string | null) {
  if (!snippet) return ''
  return snippet
    .replace(/\[https?:\/\/[^\]]+\]/gi, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
</script>

<template>
  <section class="lumina-stream relative flex h-full min-h-0 w-full flex-col overflow-hidden lg:w-[356px] lg:shrink-0 lg:rounded-2xl">
    <!-- Stream Header -->
    <div class="shrink-0 px-4 pb-2.5 pt-3.5">
      <div class="mb-3 flex items-center justify-between gap-2">
        <div class="flex min-w-0 items-center gap-2">
          <button
            type="button"
            class="inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06] lg:hidden"
            aria-label="打开邮箱导航"
            @click="emit('openNavigation')"
          >
            <Menu class="size-[17px]" />
          </button>
          <AppTooltip v-if="props.sidebarCollapsed" content="展开侧边栏 ([)">
            <button
              type="button"
              class="hidden size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06] lg:inline-flex"
              aria-label="展开侧边栏"
              @click="emit('expandSidebar')"
            >
              <PanelLeftOpen class="size-4" />
            </button>
          </AppTooltip>
          <h2 class="truncate text-[16px] font-semibold tracking-tight text-foreground">{{ viewTitle }}</h2>
        </div>

        <div class="flex shrink-0 items-center gap-0.5">
          <AppTooltip content="写邮件">
            <button
              type="button"
              class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06] lg:hidden"
              aria-label="写邮件"
              @click="emit('compose')"
            >
              <PenLine class="size-3.5" />
            </button>
          </AppTooltip>
          <AppTooltip v-if="mailboxView !== 'sent'" content="全部标为已读（同步回邮箱服务器）">
            <button
              type="button"
              class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground disabled:opacity-45 dark:hover:bg-white/[0.06]"
              :disabled="props.isMarkingAllRead"
              aria-label="全部标为已读"
              @click="emit('markAllRead')"
            >
              <Loader2 v-if="props.isMarkingAllRead" class="size-3.5 animate-spin" />
              <CheckCheck v-else class="size-3.5" />
            </button>
          </AppTooltip>
          <AppTooltip :content="`切换列表样式：当前为${densityLabel}`">
            <button
              type="button"
              class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]"
              :class="listDensity === 'compact' ? 'bg-black/[0.07] text-foreground dark:bg-white/[0.1]' : ''"
              aria-label="切换列表样式"
              @click="cycleListDensity"
            >
              <List v-if="listDensity === 'compact'" class="size-3.5" />
              <AlignJustify v-else class="size-3.5" />
            </button>
          </AppTooltip>
          <AppTooltip :content="props.groupBySender ? '取消按发件人聚合' : '按发件人聚合'">
            <button
              type="button"
              class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]"
              :class="props.groupBySender ? 'bg-black/[0.07] text-foreground dark:bg-white/[0.1]' : ''"
              aria-label="按发件人聚合"
              @click="emit('toggleGroupBySender')"
            >
              <Users class="size-3.5" />
            </button>
          </AppTooltip>
          <AppTooltip content="低密度邮件聚合规则">
            <button
              type="button"
              class="relative inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]"
              :class="rollupPartition.buckets.length ? 'text-foreground' : ''"
              aria-label="低密度邮件聚合规则"
              @click="showRollupModal = true"
            >
              <Layers class="size-3.5" />
              <span
                v-if="rollupPartition.buckets.length"
                class="absolute -right-0.5 -top-0.5 flex size-3.5 items-center justify-center rounded-full bg-zinc-900 text-[9px] font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900"
              >
                {{ rollupPartition.buckets.length }}
              </span>
            </button>
          </AppTooltip>
          <AppTooltip content="高级筛选">
            <button
              type="button"
              class="relative inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]"
              :class="showFilters || activeFilterCount ? 'bg-black/[0.07] text-foreground dark:bg-white/[0.1]' : ''"
              aria-label="高级筛选"
              @click="showFilters = !showFilters"
            >
              <SlidersHorizontal class="size-3.5" />
              <span
                v-if="activeFilterCount"
                class="absolute -right-0.5 -top-0.5 flex size-3.5 items-center justify-center rounded-full bg-primary text-[9px] font-semibold text-primary-foreground"
              >
                {{ activeFilterCount }}
              </span>
            </button>
          </AppTooltip>
        </div>
      </div>

      <!-- Integrated Soft Search Bar -->
      <div class="relative mb-2.5 flex items-center">
        <Search class="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
        <input
          ref="searchEl"
          v-model="searchInput"
          type="text"
          class="h-[34px] w-full rounded-[10px] border border-transparent bg-black/[0.045] pl-8 pr-8 text-[12.5px] text-foreground placeholder:text-muted-foreground transition-all focus:border-border focus:bg-[var(--lumina-sheet)] focus:shadow-sm focus:outline-none dark:bg-white/[0.055]"
          placeholder="搜索邮件..."
        >
        <button
          v-if="searchInput"
          type="button"
          class="absolute right-2 inline-flex size-5 items-center justify-center rounded text-muted-foreground hover:text-foreground"
          aria-label="清空搜索"
          @click="searchInput = ''"
        >
          <X class="size-3" />
        </button>
      </div>

      <!-- Subtle Underline Folder Tabs -->
      <div
        v-if="mailboxView !== 'sent' && mailboxView !== 'archive'"
        class="no-scrollbar flex items-end gap-4 overflow-x-auto border-b border-border/70 px-0.5"
        @wheel="(e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { (e.currentTarget as HTMLElement).scrollLeft += e.deltaY; e.preventDefault() } }"
      >
        <button
          type="button"
          class="-mb-px shrink-0 border-b-2 pb-2 text-xs font-medium transition-colors"
          :class="selectedFolder === 'all' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
          @click="selectedFolder = 'all'"
        >
          全部
        </button>
        <button
          v-for="folder in props.folders"
          :key="folder.path"
          type="button"
          class="-mb-px max-w-28 shrink-0 truncate border-b-2 pb-2 text-xs font-medium transition-colors"
          :class="selectedFolder === folder.path ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
          :title="folder.name || folder.path"
          @click="selectedFolder = folder.path"
        >
          {{ folderLabel(folder) }}
        </button>
      </div>
    </div>

    <!-- Active Filters Summary Pill -->
    <div
      v-if="activeFilterCount && !showFilters"
      class="mx-3 mb-1.5 flex shrink-0 items-center justify-between gap-2 rounded-lg bg-blue-500/10 px-2.5 py-1.5 text-[11.5px] text-blue-700 dark:text-blue-300"
    >
      <button type="button" class="truncate text-left font-medium hover:underline" @click="showFilters = true">
        已启用 {{ activeFilterCount }} 项高级筛选
      </button>
      <button type="button" class="shrink-0 font-medium hover:underline" @click="resetAllFilters">
        清除
      </button>
    </div>

    <!-- Inline Expandable Filter Panel (No awkward overlay clipping) -->
    <form
      v-if="showFilters"
      class="mx-3 mb-2 grid shrink-0 gap-2.5 rounded-xl border border-border bg-[var(--lumina-sheet)] p-3 shadow-sm"
      @submit.prevent="applyFilterDraft"
    >
      <div class="flex items-center justify-between text-xs font-semibold">
        <span>高级筛选</span>
        <button type="button" class="text-[11.5px] font-normal text-muted-foreground hover:text-foreground" @click="showFilters = false">
          收起
        </button>
      </div>

      <label v-if="mailboxView !== 'history'" class="grid gap-1">
        <span class="text-[11px] text-muted-foreground">所属邮箱</span>
        <Select v-model="filterDraft.accountId">
          <SelectTrigger class="h-8 rounded-lg text-xs">
            <span class="inline-flex min-w-0 items-center gap-1.5">
              <ProviderIcon
                v-if="filterDraft.accountId !== 'all' && props.accounts.find((account) => account.id === filterDraft.accountId)"
                :provider-key="detectAccountProvider(props.accounts.find((account) => account.id === filterDraft.accountId)!).key"
                size="xs"
              />
              <span class="truncate">
                {{
                  filterDraft.accountId === 'all'
                    ? '全部邮箱'
                    : (() => {
                        const matched = props.accounts.find((account) => account.id === filterDraft.accountId)
                        return matched ? getAccountSidebarLabel(matched) : '全部邮箱'
                      })()
                }}
              </span>
            </span>
          </SelectTrigger>
          <SelectContent class="rounded-lg">
            <SelectGroup>
              <SelectItem value="all" class="cursor-pointer rounded-md text-xs">全部邮箱</SelectItem>
              <SelectItem v-for="account in props.accounts" :key="account.id" :value="account.id" class="cursor-pointer rounded-md text-xs">
                <span class="inline-flex items-center gap-2">
                  <ProviderIcon :provider-key="detectAccountProvider(account).key" size="xs" />
                  <span class="truncate">{{ account.alias?.trim() ? `${account.alias.trim()} (${account.email})` : account.email }}</span>
                </span>
              </SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </label>

      <div class="grid grid-cols-2 gap-2">
        <label class="grid gap-1">
          <span class="text-[11px] text-muted-foreground">发件人</span>
          <Input v-model="filterDraft.from" class="h-8 rounded-lg text-xs" placeholder="姓名或邮箱" />
        </label>
        <label class="grid gap-1">
          <span class="text-[11px] text-muted-foreground">收件人</span>
          <Input v-model="filterDraft.to" class="h-8 rounded-lg text-xs" placeholder="邮箱地址" />
        </label>
      </div>

      <label class="grid gap-1">
        <span class="text-[11px] text-muted-foreground">主题关键词</span>
        <Input v-model="filterDraft.subject" class="h-8 rounded-lg text-xs" placeholder="主题包含..." />
      </label>

      <div class="grid grid-cols-2 gap-2">
        <div class="grid gap-1">
          <span class="text-[11px] text-muted-foreground">开始日期</span>
          <DatePicker v-model="filterDraft.dateFrom" placeholder="起始日期" align="left" />
        </div>
        <div class="grid gap-1">
          <span class="text-[11px] text-muted-foreground">结束日期</span>
          <DatePicker v-model="filterDraft.dateTo" placeholder="截止日期" align="right" />
        </div>
      </div>

      <label class="grid gap-1">
        <span class="text-[11px] text-muted-foreground">附件</span>
        <Select v-model="filterDraft.hasAttachment">
          <SelectTrigger class="h-8 rounded-lg text-xs">
            <span>{{ filterDraft.hasAttachment === 'true' ? '仅含附件' : filterDraft.hasAttachment === 'false' ? '不含附件' : '附件不限' }}</span>
          </SelectTrigger>
          <SelectContent class="rounded-lg">
            <SelectGroup>
              <SelectItem value="all" class="cursor-pointer rounded-md text-xs">附件不限</SelectItem>
              <SelectItem value="true" class="cursor-pointer rounded-md text-xs">仅含附件</SelectItem>
              <SelectItem value="false" class="cursor-pointer rounded-md text-xs">不含附件</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </label>

      <!-- Agent Queue Filters (Zero native HTML controls) -->
      <div v-if="props.dedicatedAgentAccounts.length" class="grid gap-2 border-t border-border/70 pt-2">
        <div class="text-[11px] font-medium text-muted-foreground">Agent 工单队列</div>
        <div class="grid grid-cols-2 gap-2">
          <Select v-model="agentQueueFilters.status">
            <SelectTrigger class="h-8 rounded-lg text-xs">
              <span>{{ agentQueueFilters.status === 'all' ? '全部状态' : ticketStatusLabel(agentQueueFilters.status) }}</span>
            </SelectTrigger>
            <SelectContent class="rounded-lg">
              <SelectGroup>
                <SelectItem value="all" class="cursor-pointer rounded-md text-xs">全部状态</SelectItem>
                <SelectItem value="open" class="cursor-pointer rounded-md text-xs">待处理</SelectItem>
                <SelectItem value="in_progress" class="cursor-pointer rounded-md text-xs">处理中</SelectItem>
                <SelectItem value="waiting" class="cursor-pointer rounded-md text-xs">等待回复</SelectItem>
                <SelectItem value="closed" class="cursor-pointer rounded-md text-xs">已关闭</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>

          <Select v-model="agentQueueFilters.sort">
            <SelectTrigger class="h-8 rounded-lg text-xs">
              <span>{{ agentQueueFilters.sort === 'sla_asc' ? 'SLA 最近' : agentQueueFilters.sort === 'sla_desc' ? 'SLA 最远' : '按时间排序' }}</span>
            </SelectTrigger>
            <SelectContent class="rounded-lg">
              <SelectGroup>
                <SelectItem value="date_desc" class="cursor-pointer rounded-md text-xs">按时间排序</SelectItem>
                <SelectItem value="sla_asc" class="cursor-pointer rounded-md text-xs">SLA 最近</SelectItem>
                <SelectItem value="sla_desc" class="cursor-pointer rounded-md text-xs">SLA 最远</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        <div class="flex items-center gap-2">
          <Input v-model="agentQueueFilters.assignee" class="h-8 flex-1 rounded-lg text-xs" placeholder="筛选处理人" />
          <button
            type="button"
            class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors"
            :class="agentQueueFilters.assignedOnly
              ? 'border-primary bg-primary/10 font-medium text-foreground'
              : 'border-border bg-background text-muted-foreground hover:text-foreground'"
            @click="agentQueueFilters.assignedOnly = !agentQueueFilters.assignedOnly"
          >
            <span
              class="inline-flex size-3.5 items-center justify-center rounded-[4px] border"
              :class="agentQueueFilters.assignedOnly ? 'border-primary bg-primary text-primary-foreground' : 'border-border'"
            >
              <Check v-if="agentQueueFilters.assignedOnly" class="size-2.5 stroke-[3]" />
            </span>
            <span>分派副本</span>
          </button>
        </div>
      </div>

      <div class="flex items-center justify-end gap-2 border-t border-border/60 pt-2">
        <button
          type="button"
          class="h-7 rounded-lg px-2.5 text-xs text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:hover:bg-white/[0.06]"
          @click="resetAllFilters"
        >
          重置
        </button>
        <button
          type="submit"
          class="h-7 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          应用筛选
        </button>
      </div>
    </form>

    <!-- Sender Drill-in Bar -->
    <div
      v-if="props.groupBySender && props.selectedSenderAddress"
      class="flex shrink-0 items-center justify-between gap-2 border-y border-border/60 bg-[var(--lumina-sheet-subtle)] px-3.5 py-2"
    >
      <button
        type="button"
        class="inline-flex min-w-0 items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        @click="emit('selectSender', null)"
      >
        <ChevronLeft class="size-3.5 shrink-0" />
        <span class="truncate">{{ props.senderGroups?.find((s) => s.fromAddress.toLowerCase() === props.selectedSenderAddress?.toLowerCase())?.fromName || props.selectedSenderAddress }}</span>
      </button>
      <button
        type="button"
        class="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-border/80 bg-[var(--lumina-sheet)] px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-black/[0.03]"
        @click="emit('aiDigestSender', {
          fromAddress: props.selectedSenderAddress,
          fromName: props.senderGroups?.find((s) => s.fromAddress.toLowerCase() === props.selectedSenderAddress?.toLowerCase())?.fromName ?? null,
        })"
      >
        <Sparkles class="size-3 text-amber-600 dark:text-amber-400" />
        <span>AI 整理</span>
      </button>
    </div>

    <!-- Airy Email List / Sender Groups (with Mobile Pull-to-Refresh) -->
    <div
      ref="listScrollHost"
      class="relative flex min-h-0 flex-1 flex-col overflow-hidden"
      @touchstart.passive="handleListTouchStart"
      @touchmove.passive="handleListTouchMove"
      @touchend="handleListTouchEnd"
      @touchcancel="handleListTouchEnd"
    >
      <!-- Pull-to-Refresh Indicator -->
      <div
        v-if="pullDistance > 0 || isPullRefreshing || props.isSyncing"
        class="flex shrink-0 items-center justify-center overflow-hidden text-xs text-muted-foreground transition-all duration-150"
        :style="{ height: (isPullRefreshing || props.isSyncing) ? '38px' : `${Math.max(28, Math.round(pullDistance))}px` }"
      >
        <span class="inline-flex items-center gap-1.5 rounded-full bg-black/[0.045] px-3 py-1 text-[11.5px] font-medium dark:bg-white/[0.08]">
          <RefreshCw
            class="size-3.5"
            :class="(isPullRefreshing || props.isSyncing) ? 'animate-spin text-foreground' : pullDistance >= PULL_THRESHOLD ? 'rotate-180 text-foreground transition-transform' : 'transition-transform'"
          />
          <span>
            {{ (isPullRefreshing || props.isSyncing) ? '正在同步最新邮件...' : pullDistance >= PULL_THRESHOLD ? '松手立即同步新邮件' : '下拉同步最新邮件' }}
          </span>
        </span>
      </div>

      <ScrollArea class="min-h-0 flex-1">
      <div
        class="flex flex-col gap-1 px-2.5 pt-1.5"
        :class="props.selectedBatchEmailIds.size ? 'pb-20' : 'pb-3'"
      >
        <!-- Sender Grouped View (Layer 1) -->
        <template v-if="props.groupBySender && !props.selectedSenderAddress">
          <div v-if="props.senderGroupsPending && !(props.senderGroups?.length)" class="grid gap-1.5">
            <div v-for="item in 6" :key="item" class="rounded-xl p-3">
              <div class="mb-2 flex items-center gap-2">
                <div class="h-3 w-28 animate-pulse rounded bg-black/[0.06] dark:bg-white/[0.08]" />
                <div class="ml-auto h-3 w-10 animate-pulse rounded bg-black/[0.05] dark:bg-white/[0.06]" />
              </div>
              <div class="h-3 w-4/5 animate-pulse rounded bg-black/[0.06] dark:bg-white/[0.08]" />
            </div>
          </div>

          <div v-else-if="!(props.senderGroups?.length)" class="flex h-60 flex-col items-center justify-center px-6 text-center">
            <Users class="mb-3 size-7 stroke-[1.5] text-muted-foreground/70" />
            <div class="text-[13px] font-medium text-foreground">暂无可聚合的发件人</div>
          </div>

          <div v-else class="divide-y divide-border/50">
            <button
              v-for="sender in props.senderGroups"
              :key="sender.fromAddress"
              type="button"
              class="group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
              @click="emit('selectSender', sender.fromAddress.toLowerCase())"
            >
              <div
                class="flex size-9 shrink-0 items-center justify-center rounded-[11px] text-[13px] font-semibold"
                :class="senderAvatarTone(sender.fromAddress)"
              >
                {{ (sender.fromName || sender.fromAddress).trim().slice(0, 1).toUpperCase() }}
              </div>
              <div class="min-w-0 flex-1">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex min-w-0 items-center gap-1.5">
                    <span class="truncate text-[13.5px] text-foreground" :class="sender.unreadCount ? 'font-semibold' : 'font-medium'">
                      {{ sender.fromName || sender.fromAddress }}
                    </span>
                    <span class="shrink-0 text-[11px] tabular-nums text-muted-foreground/75">
                      {{ sender.totalCount }}
                    </span>
                  </div>
                  <span class="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                    {{ formatEmailDate(sender.latestDate) }}
                  </span>
                </div>
                <div class="mt-0.5 flex items-center justify-between gap-2">
                  <span
                    class="truncate text-[12.5px]"
                    :class="sender.unreadCount ? 'font-medium text-foreground/85' : 'text-muted-foreground'"
                  >
                    {{ sender.latestSubject }}
                  </span>
                  <div class="flex shrink-0 items-center gap-1">
                    <span
                      v-if="sender.unreadCount"
                      class="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-semibold leading-none text-white tabular-nums"
                    >
                      {{ sender.unreadCount }}
                    </span>
                    <ChevronRight class="size-3.5 text-muted-foreground/40 transition-transform group-hover:translate-x-0.5 group-hover:text-muted-foreground" />
                  </div>
                </div>
                <div v-if="cleanSenderSnippet(sender.latestSnippet)" class="mt-0.5 truncate text-[11.5px] text-muted-foreground/75">
                  {{ cleanSenderSnippet(sender.latestSnippet) }}
                </div>
              </div>
            </button>
          </div>
        </template>

        <div v-else-if="isLoadingWithoutContent" class="grid gap-1.5">
          <div v-for="item in 6" :key="item" class="rounded-xl p-3">
            <div class="mb-2 flex items-center gap-2">
              <div class="h-3 w-28 animate-pulse rounded bg-black/[0.06] dark:bg-white/[0.08]" />
              <div class="ml-auto h-3 w-10 animate-pulse rounded bg-black/[0.05] dark:bg-white/[0.06]" />
            </div>
            <div class="h-3 w-4/5 animate-pulse rounded bg-black/[0.06] dark:bg-white/[0.08]" />
            <div class="mt-2 h-3 w-2/3 animate-pulse rounded bg-black/[0.04] dark:bg-white/[0.05]" />
          </div>
        </div>

        <template v-else>
          <div v-if="!visibleEmails.length" class="flex h-60 flex-col items-center justify-center px-6 text-center">
            <Inbox class="mb-3 size-7 stroke-[1.5] text-muted-foreground/70" />
            <div class="text-[13px] font-medium text-foreground">这里很安静</div>
            <p class="mt-1 text-pretty text-xs text-muted-foreground">
              {{ mailboxView === 'history' ? '当前邮箱或文件夹里暂无历史邮件。' : mailboxView === 'sent' ? '尚未同步到已发送邮件。' : mailboxView === 'archive' ? '暂无已归档的邮件。' : '当前视图暂无可展示的邮件。' }}
            </p>
          </div>

          <!-- Timeline-interleaved Rollup Bundles + Regular Emails -->
          <template v-for="entry in rollupPartition.timeline" :key="entry.key">
            <div
              v-if="entry.kind === 'bucket'"
              class="overflow-hidden rounded-xl border border-border/75 bg-black/[0.025] dark:bg-white/[0.03]"
            >
              <div
                class="flex cursor-pointer flex-col gap-1 px-3 py-2.5 transition-colors hover:bg-black/[0.035] dark:hover:bg-white/[0.05]"
                @click="toggleRollupExpand(entry.rule.id)"
              >
                <div class="flex items-center gap-2">
                  <Layers class="size-3.5 shrink-0 text-muted-foreground" />
                  <span class="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
                    {{ entry.rule.name }}
                  </span>
                  <span
                    v-if="entry.unreadCount"
                    class="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-zinc-900 px-1.5 text-[10px] font-semibold leading-none text-white tabular-nums dark:bg-zinc-100 dark:text-zinc-900"
                  >
                    {{ entry.unreadCount }}
                  </span>
                  <ChevronDown
                    class="size-3.5 shrink-0 text-muted-foreground transition-transform duration-150"
                    :class="expandedRollupIds.has(entry.rule.id) ? 'rotate-180' : ''"
                  />
                </div>
                <div class="flex items-center justify-between gap-2 pl-[22px]">
                  <span class="truncate text-[11px] tabular-nums text-muted-foreground/85">
                    已折叠 {{ entry.emails.length }} 封 · {{ formatEmailDate(entry.latestDate) }}
                  </span>
                  <button
                    v-if="entry.unreadCount"
                    type="button"
                    class="shrink-0 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground dark:hover:bg-white/[0.1]"
                    @click.stop="markRollupBucketRead(entry.emails)"
                  >
                    全部已读
                  </button>
                </div>
              </div>

              <div v-if="expandedRollupIds.has(entry.rule.id)" class="border-t border-border/60 bg-[var(--lumina-sheet)]/70 p-1">
                <button
                  v-for="email in entry.emails"
                  :key="email.id"
                  type="button"
                  class="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors"
                  :class="selectedEmailId === email.id ? 'lumina-row-selected' : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'"
                  @click="$emit('selectEmail', email)"
                  @contextmenu.prevent="openEmailContextMenu($event, email)"
                >
                  <span
                    v-if="!email.isRead"
                    class="size-1.5 shrink-0 rounded-full bg-blue-600 dark:bg-blue-400"
                  />
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center justify-between gap-2">
                      <span class="truncate text-[12px]" :class="email.isRead ? 'text-muted-foreground' : 'font-semibold text-foreground'">
                        {{ correspondent(email) }}
                      </span>
                      <span class="shrink-0 text-[10.5px] tabular-nums text-muted-foreground">
                        {{ formatEmailDate(email.date) }}
                      </span>
                    </div>
                    <div class="truncate text-[12px]" :class="email.isRead ? 'text-muted-foreground/85' : 'font-medium text-foreground'">
                      {{ email.subject || '(无主题)' }}
                    </div>
                  </div>
                </button>
              </div>
            </div>

            <div
              v-else
              class="mail-card group relative cursor-pointer rounded-xl text-left outline-none transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
              :class="[
                selectedEmailId === entry.email.id ? 'lumina-row-selected' : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.05]',
                listDensity === 'compact' ? 'px-3.5 py-2.5' : 'px-3.5 py-3',
              ]"
              role="button"
              tabindex="0"
              @mousedown.prevent
              @click="$emit('selectEmail', entry.email)"
              @keydown.enter="$emit('selectEmail', entry.email)"
              @contextmenu.prevent="openEmailContextMenu($event, entry.email)"
            >
            <!-- Line 1: Unread dot / Hover Checkbox + Sender + Date -->
            <div class="mb-1 flex items-center gap-2">
              <button
                type="button"
                class="flex size-4 shrink-0 items-center justify-center rounded-[5px] border transition-all"
                :class="[
                  props.selectedBatchEmailIds.has(entry.email.id)
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'hidden border-border/90 bg-[var(--lumina-sheet)] text-transparent group-hover:flex',
                ]"
                aria-label="选择邮件"
                @click.stop="$emit('toggleBatchEmail', entry.email)"
              >
                <Check class="size-2.5 stroke-[3]" />
              </button>

              <span
                v-if="!entry.email.isRead && !props.selectedBatchEmailIds.has(entry.email.id)"
                class="size-1.5 shrink-0 rounded-full bg-blue-600 group-hover:hidden dark:bg-blue-400"
              />

              <span
                class="min-w-0 flex-1 truncate text-[13px]"
                :class="entry.email.isRead ? 'text-muted-foreground' : 'font-semibold text-foreground'"
              >
                {{ mailboxView === 'sent' ? `发给 ${correspondent(entry.email)}` : correspondent(entry.email) }}
              </span>

              <span class="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                {{ formatEmailDate(entry.email.date) }}
              </span>
            </div>

            <!-- Line 2: Subject -->
            <h3
              class="mb-0.5 truncate text-[13px]"
              :class="entry.email.isRead ? 'text-muted-foreground' : 'font-medium text-foreground'"
            >
              {{ entry.email.subject || '(无主题)' }}
            </h3>

            <!-- Line 3: Snippet Preview (only in comfortable mode) -->
            <p v-if="listDensity === 'comfortable' && entry.email.snippet" class="line-clamp-2 text-[12px] leading-[1.48] text-muted-foreground/85">
              {{ entry.email.snippet }}
            </p>

            <!-- Footer Metadata -->
            <div class="mt-2 flex items-start justify-between gap-2">
              <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground/80">
                <AppTooltip :content="entry.email.account.email">
                  <span class="inline-flex max-w-[140px] items-center gap-1.5">
                    <span
                      class="size-1.5 shrink-0 rounded-full"
                      :style="accountDotStyle(entry.email.account)"
                    />
                    <span class="truncate">{{ getAccountCardLabel(entry.email.account) }}</span>
                  </span>
                </AppTooltip>
                <span
                  v-if="entry.email.agentTicketStatus"
                  class="rounded bg-black/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-foreground/80 dark:bg-white/[0.08]"
                >
                  {{ ticketStatusLabel(entry.email.agentTicketStatus) }}
                </span>
                <span
                  v-for="tag in visibleEmailLabels(entry.email.labels)"
                  :key="tag"
                  class="max-w-[96px] truncate rounded bg-black/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-foreground/80 dark:bg-white/[0.08]"
                >
                  #{{ tag }}
                </span>
              </div>
              <div class="flex shrink-0 items-center gap-1.5 pt-0.5 text-muted-foreground">
                <Paperclip v-if="entry.email.hasAttachment" class="size-3" />
                <Star v-if="entry.email.isFlagged" class="size-3 fill-amber-500 text-amber-500" />
              </div>
            </div>

            <!-- Frosted Glass Hover Quick Actions -->
            <div class="lumina-glass-pill absolute right-2.5 top-2 hidden items-center gap-0.5 rounded-[9px] p-0.5 group-hover:flex">
              <AppTooltip :content="entry.email.isFlagged ? '取消星标' : '标为星标'">
                <button
                  type="button"
                  class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-black/[0.06] hover:text-amber-600 dark:hover:bg-white/[0.08]"
                  :aria-label="entry.email.isFlagged ? '取消星标' : '标为星标'"
                  @click.stop="$emit('emailOperation', entry.email, entry.email.isFlagged ? 'unflag' : 'flag')"
                >
                  <Star class="size-3.5" :class="entry.email.isFlagged ? 'fill-amber-500 text-amber-500' : ''" />
                </button>
              </AppTooltip>
              <AppTooltip :content="entry.email.isRead ? '标为未读' : '标为已读'">
                <button
                  type="button"
                  class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-black/[0.06] hover:text-foreground dark:hover:bg-white/[0.08]"
                  :aria-label="entry.email.isRead ? '标为未读' : '标为已读'"
                  @click.stop="$emit('emailOperation', entry.email, entry.email.isRead ? 'mark-unread' : 'mark-read')"
                >
                  <Mail v-if="entry.email.isRead" class="size-3.5" />
                  <MailOpen v-else class="size-3.5" />
                </button>
              </AppTooltip>
              <AppTooltip content="归档">
                <button
                  type="button"
                  class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-black/[0.06] hover:text-foreground dark:hover:bg-white/[0.08]"
                  aria-label="归档"
                  @click.stop="$emit('emailOperation', entry.email, 'archive')"
                >
                  <Archive class="size-3.5" />
                </button>
              </AppTooltip>
              <AppTooltip content="删除">
                <button
                  type="button"
                  class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-red-500/10 hover:text-red-600"
                  aria-label="删除"
                  @click.stop="$emit('emailOperation', entry.email, 'delete')"
                >
                  <Trash2 class="size-3.5" />
                </button>
              </AppTooltip>
            </div>
            </div>
          </template>

          <!-- Infinite Scroll Sentinel & Footer -->
          <div
            v-if="visibleEmails.length"
            ref="loadMoreSentinel"
            class="flex items-center justify-center py-3 text-[11.5px] text-muted-foreground"
          >
            <span v-if="props.isLoadingMoreEmails" class="inline-flex items-center gap-1.5">
              <Loader2 class="size-3.5 animate-spin" />
              正在加载更多邮件...
            </span>
            <button
              v-else-if="props.hasMoreEmails"
              type="button"
              class="rounded-lg border border-border/70 bg-[var(--lumina-sheet)] px-3 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
              @click="emit('loadMore')"
            >
              加载更多邮件
            </button>
            <span v-else-if="props.loadedEmailCapReached" class="px-3 text-center text-muted-foreground/70">
              已加载前 {{ visibleEmails.length }} 封邮件，请用搜索或筛选缩小范围
            </span>
            <span v-else-if="visibleEmails.length >= 20" class="text-muted-foreground/70">
              已加载全部 {{ visibleEmails.length }} 封邮件
            </span>
          </div>
        </template>
      </div>
    </ScrollArea>
    </div>

    <!-- Floating Bottom Batch Action Pill -->
    <div v-if="props.selectedBatchEmailIds.size" class="pointer-events-none absolute inset-x-3 bottom-3.5 z-20 flex flex-col items-center gap-2">
      <!-- Expandable Agent Batch Drawer -->
      <div
        v-if="showBatchAgentDrawer && props.dedicatedAgentAccounts.length"
        class="pointer-events-auto grid w-full gap-2 rounded-xl border border-border bg-[var(--lumina-sheet)] p-3 shadow-[var(--lumina-shadow-float)]"
      >
        <div class="flex items-center justify-between text-xs font-medium">
          <span>批量工单与分派</span>
          <button type="button" class="text-muted-foreground hover:text-foreground" @click="showBatchAgentDrawer = false">
            <X class="size-3.5" />
          </button>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <select v-model="batchTicketStatus" class="h-8 rounded-lg border border-input bg-background px-2 text-xs">
            <option value="open">待处理</option>
            <option value="in_progress">处理中</option>
            <option value="waiting">等待回复</option>
            <option value="closed">已关闭</option>
          </select>
          <Input v-model="batchTicketAssignee" class="h-8 rounded-lg text-xs" placeholder="处理人（可选）" />
        </div>
        <div class="flex items-center gap-2">
          <Input v-model="batchTicketSlaAt" class="h-8 flex-1 rounded-lg text-xs" type="datetime-local" />
          <Button variant="outline" class="h-8 shrink-0 rounded-lg px-2.5 text-xs" @click="submitBatchTicketOperation">
            改状态
          </Button>
        </div>
        <Input
          v-if="batchTicketStatus === 'closed'"
          v-model="batchTicketClosedReason"
          class="h-8 rounded-lg text-xs"
          placeholder="关闭原因"
        />
        <div class="flex items-center gap-2 border-t border-border/60 pt-2">
          <select v-model="selectedAssignAccountId" class="h-8 min-w-0 flex-1 rounded-lg border border-input bg-background px-2 text-xs">
            <option v-for="account in props.dedicatedAgentAccounts" :key="account.id" :value="account.id">
              {{ account.displayName || account.email }}
            </option>
          </select>
          <Button
            variant="outline"
            class="h-8 shrink-0 rounded-lg px-2.5 text-xs"
            :disabled="!selectedAssignAccountId"
            @click="$emit('assignToAgentMailbox', selectedAssignAccountId); showBatchAgentDrawer = false"
          >
            分派
          </Button>
        </div>
      </div>

      <!-- Compact Dark Pill -->
      <div class="pointer-events-auto flex max-w-full items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs text-primary-foreground shadow-[var(--lumina-shadow-float)]">
        <span class="mr-1 shrink-0 font-medium tabular-nums">已选 {{ props.selectedBatchEmailIds.size }}</span>
        <button type="button" class="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11.5px] text-amber-300 opacity-95 hover:bg-white/15 dark:text-amber-600 dark:hover:bg-black/10" @click="$emit('aiDigestSelection')">
          <Sparkles class="size-3" />
          AI 整理
        </button>
        <button type="button" class="rounded-full px-2 py-1 text-[11.5px] opacity-90 hover:bg-white/15 dark:hover:bg-black/10" @click="$emit('batchOperation', 'mark-read')">
          已读
        </button>
        <button type="button" class="rounded-full px-2 py-1 text-[11.5px] opacity-90 hover:bg-white/15 dark:hover:bg-black/10" @click="$emit('batchOperation', 'archive')">
          归档
        </button>
        <button
          v-if="props.dedicatedAgentAccounts.length"
          type="button"
          class="rounded-full px-2 py-1 text-[11.5px] opacity-90 hover:bg-white/15 dark:hover:bg-black/10"
          @click="showBatchAgentDrawer = !showBatchAgentDrawer"
        >
          Agent
        </button>
        <button type="button" class="rounded-full px-2 py-1 text-[11.5px] text-red-300 hover:bg-white/15 dark:text-red-600 dark:hover:bg-black/10" @click="$emit('batchOperation', 'delete')">
          删除
        </button>
        <button type="button" class="ml-0.5 inline-flex size-5 items-center justify-center rounded-full opacity-75 hover:bg-white/15 hover:opacity-100" aria-label="取消选择" @click="$emit('clearBatchSelection'); showBatchAgentDrawer = false">
          <X class="size-3" />
        </button>
      </div>
    </div>

    <!-- Email Right-Click Context Menu -->
    <Teleport to="body">
      <div
        v-if="contextMenu"
        class="fixed inset-0 z-50"
        @click="closeContextMenu"
        @contextmenu.prevent="closeContextMenu"
      >
        <div
          class="fixed w-[248px] rounded-2xl border border-border bg-[var(--lumina-sheet)] p-2 shadow-[var(--lumina-shadow-float)]"
          :style="{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }"
          @click.stop
        >
          <div class="truncate border-b border-border/60 px-2 py-1.5 text-[11px] font-medium text-muted-foreground">
            {{ contextMenu.email.fromName || contextMenu.email.fromAddress }}
          </div>

          <div class="grid gap-0.5 py-1">
            <button
              type="button"
              class="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-foreground hover:bg-black/[0.045] dark:hover:bg-white/[0.06]"
              @click="$emit('emailOperation', contextMenu.email, contextMenu.email.isRead ? 'mark-unread' : 'mark-read'); closeContextMenu()"
            >
              <Mail v-if="contextMenu.email.isRead" class="size-3.5 text-muted-foreground" />
              <MailOpen v-else class="size-3.5 text-muted-foreground" />
              <span>{{ contextMenu.email.isRead ? '标为未读' : '标为已读' }}</span>
            </button>
            <button
              type="button"
              class="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-foreground hover:bg-black/[0.045] dark:hover:bg-white/[0.06]"
              @click="$emit('emailOperation', contextMenu.email, contextMenu.email.isFlagged ? 'unflag' : 'flag'); closeContextMenu()"
            >
              <Star class="size-3.5 text-muted-foreground" />
              <span>{{ contextMenu.email.isFlagged ? '取消星标' : '标为星标' }}</span>
            </button>
            <button
              type="button"
              class="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-foreground hover:bg-black/[0.045] dark:hover:bg-white/[0.06]"
              @click="contextTranslateExpanded = !contextTranslateExpanded"
            >
              <span class="inline-flex items-center gap-2">
                <Languages class="size-3.5 text-muted-foreground" />
                <span>翻译邮件</span>
              </span>
              <span class="inline-flex items-center gap-1 text-[10.5px] text-muted-foreground">
                <span v-if="getRememberedSenderTranslateLang(contextMenu.email.fromAddress)">
                  {{ getRememberedSenderTranslateLang(contextMenu.email.fromAddress) }}
                </span>
                <ChevronDown class="size-3 transition-transform" :class="contextTranslateExpanded ? 'rotate-180' : ''" />
              </span>
            </button>
            <div v-if="contextTranslateExpanded" class="mb-1 flex flex-wrap gap-1 rounded-xl bg-black/[0.03] p-1.5 dark:bg-white/[0.04]">
              <button
                v-for="lang in CONTEXT_TRANSLATE_LANGS"
                :key="lang"
                type="button"
                class="rounded-md border px-2 py-0.5 text-[11px] transition-colors"
                :class="getRememberedSenderTranslateLang(contextMenu.email.fromAddress) === lang
                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                  : 'border-border/75 bg-[var(--lumina-sheet)] text-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'"
                @click="triggerContextTranslate(contextMenu.email, lang)"
              >
                {{ lang }}
              </button>
            </div>
            <button
              type="button"
              class="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-foreground hover:bg-black/[0.045] dark:hover:bg-white/[0.06]"
              @click="$emit('emailOperation', contextMenu.email, 'archive'); closeContextMenu()"
            >
              <Archive class="size-3.5 text-muted-foreground" />
              <span>归档</span>
            </button>
            <button
              type="button"
              class="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-destructive hover:bg-red-500/10"
              @click="$emit('emailOperation', contextMenu.email, 'delete'); closeContextMenu()"
            >
              <Trash2 class="size-3.5" />
              <span>删除</span>
            </button>
          </div>

          <div class="border-t border-border/60 pt-2">
            <div class="mb-1.5 flex items-center gap-1 px-2 text-[11px] font-medium text-muted-foreground">
              <Layers class="size-3" />
              <span>收纳到折叠规则</span>
              <AppTooltip content="将该发件人的邮件自动折叠为一个时间线分组卡片，点击可展开或一键已读，不干扰重要邮件。">
                <span class="inline-flex cursor-help items-center text-muted-foreground/75 transition-colors hover:text-foreground">
                  <HelpCircle class="size-3" />
                </span>
              </AppTooltip>
            </div>
            <div v-if="rollupRules.length" class="mb-1.5 max-h-32 space-y-0.5 overflow-y-auto">
              <button
                v-for="rule in rollupRules"
                :key="rule.id"
                type="button"
                class="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-black/[0.045] dark:hover:bg-white/[0.06]"
                :disabled="savingRollupRules"
                @click="toggleEmailInRollupRule(contextMenu.email, rule)"
              >
                <span class="truncate text-foreground">{{ rule.name }}</span>
                <Check v-if="isEmailInRollupRule(contextMenu.email, rule)" class="size-3 shrink-0 text-foreground" />
              </button>
            </div>
            <div class="flex items-center gap-1 px-1">
              <input
                v-model="contextNewRuleName"
                type="text"
                placeholder="新建规则名..."
                class="h-7 min-w-0 flex-1 rounded-lg border border-border/75 bg-[var(--lumina-sheet-subtle)] px-2 text-[11px] text-foreground outline-none focus:border-foreground/40"
                @keydown.enter.prevent="createRollupRuleForEmail(contextMenu.email)"
              >
              <button
                type="button"
                class="inline-flex h-7 shrink-0 items-center rounded-lg bg-zinc-900 px-2 text-[11px] font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
                :disabled="savingRollupRules || !contextNewRuleName.trim()"
                @click="createRollupRuleForEmail(contextMenu.email)"
              >
                新建
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- Rollup Rules Dialog -->
    <Dialog v-model:open="showRollupModal">
      <DialogContent class="max-w-lg rounded-2xl p-6">
        <DialogHeader>
          <DialogTitle>低密度邮件聚合规则</DialogTitle>
          <DialogDescription>
            将订阅周报、促销通知、系统告警等低密度邮件自动折叠为顶部聚合卡片，不影响按发件人聚合视图。
          </DialogDescription>
        </DialogHeader>

        <div class="mt-3 max-h-[44vh] space-y-2 overflow-y-auto pr-1">
          <div
            v-for="rule in rollupRules"
            :key="rule.id"
            class="flex items-center justify-between gap-3 rounded-xl border border-border/75 bg-black/[0.02] px-3.5 py-2.5 dark:bg-white/[0.03]"
          >
            <div class="min-w-0 flex-1">
              <div class="text-[13px] font-medium text-foreground">{{ rule.name }}</div>
              <div class="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                <span v-if="rule.fromContains">发件人：{{ rule.fromContains }}</span>
                <span v-if="rule.fromContains && rule.subjectContains"> · </span>
                <span v-if="rule.subjectContains">主题：{{ rule.subjectContains }}</span>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-2">
              <button
                type="button"
                role="switch"
                :aria-checked="rule.enabled"
                :disabled="savingRollupRules"
                class="relative inline-flex h-[20px] w-[34px] shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-150 disabled:opacity-50"
                :class="rule.enabled ? 'bg-zinc-900 dark:bg-zinc-100' : 'bg-black/15 dark:bg-white/20'"
                @click="toggleRollupRuleEnabled(rule.id, !rule.enabled)"
              >
                <span
                  class="pointer-events-none block size-[16px] rounded-full bg-white shadow-xs transition-transform duration-150 dark:bg-zinc-900"
                  :class="rule.enabled ? 'translate-x-3.5' : 'translate-x-0'"
                />
              </button>
              <button
                type="button"
                class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-black/[0.06] hover:text-destructive dark:hover:bg-white/[0.08]"
                aria-label="删除规则"
                :disabled="savingRollupRules"
                @click="deleteRollupRule(rule.id)"
              >
                <Trash2 class="size-3.5" />
              </button>
            </div>
          </div>
          <div v-if="!rollupRules.length" class="py-6 text-center text-xs text-muted-foreground">
            暂无聚合规则，可在下方添加。
          </div>
        </div>

        <div class="mt-4 space-y-2.5 border-t border-border/70 pt-4">
          <div class="text-xs font-medium text-foreground">新增聚合规则</div>
          <Input v-model="newRollupName" placeholder="规则名称（如：监控告警、快递账单）" class="h-9 rounded-lg text-xs" />
          <div class="grid grid-cols-2 gap-2">
            <Input v-model="newRollupFrom" placeholder="发件人关键词（逗号分隔）" class="h-9 rounded-lg text-xs" />
            <Input v-model="newRollupSubject" placeholder="主题关键词（逗号分隔）" class="h-9 rounded-lg text-xs" />
          </div>
          <div class="flex justify-end">
            <Button size="sm" class="rounded-lg text-xs" :disabled="savingRollupRules" @click="addRollupRule">
              <Plus class="mr-1 size-3.5" />
              添加规则
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  </section>
</template>
