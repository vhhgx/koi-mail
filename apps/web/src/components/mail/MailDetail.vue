<script setup lang="ts">
import {
  Archive,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Download,
  Eye,
  Languages,
  Loader2,
  Mail,
  MailOpen,
  Paperclip,
  Reply,
  ShieldAlert,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-vue-next'
import { formatAttachmentSize, formatEmailDate, getErrorMessage } from '~/composables/useMailFormatters'
import { useReadingPreferences } from '~/composables/useReadingPreferences'
import type { AccountSummary, EmailDetail, EmailListItem, TicketHistoryItem } from '~/types/mail'
import {
  attachmentDownloadConfirmationReasons,
  attachmentNeedsDownloadConfirmation,
  attachmentPreviewLabel,
  attachmentRisk,
  attachmentScanClass,
  attachmentScanLabel,
  attachmentTypeGroup,
  canPreviewAttachment,
  filenameFromContentDisposition,
  getDownloadErrorMessage,
  parseDownloadError,
  previewAttachmentUrl,
  type MailAttachmentItem,
} from './mail-attachment-utils'

const props = defineProps<{
  selectedEmail: EmailDetail | EmailListItem | null
  ticketHistory: TicketHistoryItem[]
  selectedAccount: AccountSummary | null
  detailPending: boolean
  emailBodyHtml: string
  hasRemoteImages: boolean
  loadsRemoteImages: boolean
  onQuickReply?: (bodyText: string) => Promise<boolean>
}>()

const emit = defineEmits<{
  toggleFlag: []
  markUnread: []
  reply: [initialBodyText?: string]
  archive: []
  delete: []
  loadRemoteImages: []
  alwaysLoadRemoteImages: [scope: 'sender' | 'account']
  selectRelatedEmail: [email: EmailListItem]
  updateTicket: [payload: {
    status: 'open' | 'in_progress' | 'waiting' | 'closed'
    assignee?: string | null
    note?: string | null
    closedReason?: string | null
    slaAt?: string | null
  }]
  backToList: []
  stepPrev: []
  stepNext: []
}>()

const replyExpanded = ref(false)
const quickReplyText = ref('')
const isSendingQuickReply = ref(false)
const quickReplyInputRef = ref<HTMLTextAreaElement | null>(null)
const isMobileViewport = ref(typeof window !== 'undefined' ? window.innerWidth < 1024 : false)
const isKeyboardOpen = ref(false)
let maxViewportHeight = typeof window !== 'undefined' ? window.innerHeight : 0

function updateViewportMode() {
  if (typeof window === 'undefined') return
  isMobileViewport.value = window.innerWidth < 1024
  const currentHeight = window.visualViewport?.height ?? window.innerHeight
  if (currentHeight > maxViewportHeight) {
    maxViewportHeight = currentHeight
  }
  isKeyboardOpen.value = isMobileViewport.value && maxViewportHeight > 0 && (maxViewportHeight - currentHeight > 140)
}

onMounted(() => {
  maxViewportHeight = window.visualViewport?.height ?? window.innerHeight
  updateViewportMode()
  window.addEventListener('resize', updateViewportMode)
  window.visualViewport?.addEventListener('resize', updateViewportMode)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', updateViewportMode)
  window.visualViewport?.removeEventListener('resize', updateViewportMode)
})

const { mobileSwipeNav } = useReadingPreferences()
const detailScrollHost = ref<HTMLElement | null>(null)
const swipeDirection = ref<'prev' | 'next' | null>(null)
const swipeDistance = ref(0)
const SWIPE_DEADZONE = 36
const SWIPE_THRESHOLD = 115
const SWIPE_MIN_DURATION_MS = 140
let touchStartY = 0
let touchStartX = 0
let touchStartTime = 0
let touchStartScrollTop = 0
let touchAtTop = false
let touchAtBottom = false
let touchScrolled = false

function getDetailViewport(): HTMLElement | null {
  if (!detailScrollHost.value) return null
  return detailScrollHost.value.querySelector<HTMLElement>('[data-reka-scroll-area-viewport]') ?? detailScrollHost.value
}

function handleDetailTouchStart(event: TouchEvent) {
  if (!mobileSwipeNav.value || !props.selectedEmail || replyExpanded.value) return
  if (typeof window !== 'undefined' && window.innerWidth >= 1024) return
  if (event.touches.length !== 1) return
  const touch = event.touches[0]
  if (!touch) return
  const viewport = getDetailViewport()
  if (!viewport) return
  touchStartY = touch.clientY
  touchStartX = touch.clientX
  touchStartTime = Date.now()
  touchStartScrollTop = viewport.scrollTop
  touchAtTop = viewport.scrollTop <= 1
  touchAtBottom = viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 2
  touchScrolled = false
  swipeDirection.value = null
  swipeDistance.value = 0
}

function handleDetailTouchMove(event: TouchEvent) {
  if (!mobileSwipeNav.value || !props.selectedEmail || replyExpanded.value || touchScrolled) return
  if (typeof window !== 'undefined' && window.innerWidth >= 1024) return
  if (event.touches.length !== 1) return
  const touch = event.touches[0]
  if (!touch) return
  const viewport = getDetailViewport()
  if (viewport && Math.abs(viewport.scrollTop - touchStartScrollTop) > 2) {
    touchScrolled = true
    swipeDirection.value = null
    swipeDistance.value = 0
    return
  }
  const deltaY = touch.clientY - touchStartY
  const deltaX = touch.clientX - touchStartX
  if (Math.abs(deltaX) > Math.abs(deltaY) * 0.8 && Math.abs(deltaX) > 12) {
    swipeDirection.value = null
    swipeDistance.value = 0
    return
  }
  if (touchAtTop && deltaY > SWIPE_DEADZONE) {
    swipeDirection.value = 'prev'
    swipeDistance.value = Math.min(160, deltaY - SWIPE_DEADZONE)
  } else if (touchAtBottom && deltaY < -SWIPE_DEADZONE) {
    swipeDirection.value = 'next'
    swipeDistance.value = Math.min(160, Math.abs(deltaY) - SWIPE_DEADZONE)
  } else {
    swipeDirection.value = null
    swipeDistance.value = 0
  }
}

function handleDetailTouchEnd() {
  const duration = Date.now() - touchStartTime
  if (!replyExpanded.value && mobileSwipeNav.value && !touchScrolled && duration >= SWIPE_MIN_DURATION_MS) {
    if (swipeDirection.value === 'prev' && swipeDistance.value >= SWIPE_THRESHOLD) {
      emit('stepPrev')
    } else if (swipeDirection.value === 'next' && swipeDistance.value >= SWIPE_THRESHOLD) {
      emit('stepNext')
    }
  }
  swipeDirection.value = null
  swipeDistance.value = 0
  touchScrolled = false
}

watch(replyExpanded, (expanded) => {
  if (expanded) {
    swipeDirection.value = null
    swipeDistance.value = 0
  }
})

const ticketStatus = ref<'open' | 'in_progress' | 'waiting' | 'closed'>('open')
const ticketAssignee = ref('')
const ticketNote = ref('')
const ticketClosedReason = ref('')
const ticketSlaAt = ref('')
const previewAttachment = ref<MailAttachmentItem | null>(null)
const previewLoading = ref(false)
const attachmentActionError = ref('')
const downloadingKey = ref('')
const pendingDownload = ref<{
  type: 'single' | 'all'
  attachment?: MailAttachmentItem
} | null>(null)

const ticketStatusOptions = [
  { value: 'open', label: '待处理' },
  { value: 'in_progress', label: '处理中' },
  { value: 'waiting', label: '等待回复' },
  { value: 'closed', label: '已关闭' },
] as const

const isAgentTicketEmail = computed(() => {
  const email = props.selectedEmail
  if (!email) return false
  return Boolean(
    props.selectedAccount?.isAgentDedicated
    || email.account?.isAgentDedicated
    || email.labels?.includes('Agent Assigned')
    || email.labels?.some((label) => label.startsWith('assigned-source:')),
  )
})

watch(() => props.selectedEmail, (email) => {
  ticketStatus.value = normalizeTicketStatus(email?.agentTicketStatus)
  ticketAssignee.value = email?.agentTicketAssignee ?? ''
  ticketNote.value = email?.agentTicketNote ?? ''
  ticketClosedReason.value = email?.agentTicketClosedReason ?? ''
  ticketSlaAt.value = toDateTimeLocalValue(email?.agentTicketSlaAt)
  replyExpanded.value = false
  quickReplyText.value = ''
  nextTick(() => {
    const viewport = getDetailViewport()
    if (viewport) viewport.scrollTop = 0
  })
}, { immediate: true })

function expandQuickReply(prefill = '') {
  if (!props.selectedEmail) return
  replyExpanded.value = true
  if (prefill) {
    quickReplyText.value = prefill
  }
  nextTick(() => {
    quickReplyInputRef.value?.focus()
  })
}

async function submitQuickReply() {
  const text = quickReplyText.value.trim()
  if (!text || isSendingQuickReply.value || !props.onQuickReply) return
  isSendingQuickReply.value = true
  try {
    const ok = await props.onQuickReply(text)
    if (ok) {
      quickReplyText.value = ''
      replyExpanded.value = false
    }
  } finally {
    isSendingQuickReply.value = false
  }
}

defineExpose({
  focusReply() {
    expandQuickReply()
  },
})

function submitTicket() {
  if (!props.selectedEmail || !isAgentTicketEmail.value) return
  emit('updateTicket', {
    status: ticketStatus.value,
    assignee: ticketAssignee.value.trim() || null,
    note: ticketNote.value.trim() || null,
    closedReason: ticketStatus.value === 'closed' ? ticketClosedReason.value.trim() || null : null,
    slaAt: ticketSlaAt.value ? new Date(ticketSlaAt.value).toISOString() : null,
  })
}

function normalizeTicketStatus(value: unknown) {
  return ticketStatusOptions.some((option) => option.value === value)
    ? value as 'open' | 'in_progress' | 'waiting' | 'closed'
    : 'open'
}

function ticketStatusLabel(value?: string | null) {
  return ticketStatusOptions.find((option) => option.value === value)?.label ?? '待处理'
}

function ticketHistoryActor(item: TicketHistoryItem) {
  return item.actorEmail || item.actorId || (item.actorType === 'system' ? '系统' : item.actorType)
}

function ticketHistorySummary(item: TicketHistoryItem) {
  const current = item.current
  const previous = item.previous
  const parts = [
    current?.status ? `状态：${ticketStatusLabel(previous?.status)} → ${ticketStatusLabel(current.status)}` : '',
    typeof current?.assignee === 'string' ? `处理人：${previous?.assignee || '未分配'} → ${current.assignee || '未分配'}` : '',
    current?.slaAt ? `SLA：${formatEmailDate(current.slaAt)}` : '',
    current?.hasClosedReason ? '已填写关闭原因' : '',
    item.batch ? `批量更新${item.successCount !== null && typeof item.successCount !== 'undefined' ? `，成功 ${item.successCount} 封` : ''}` : '',
  ].filter(Boolean)

  return parts.length ? parts.join(' / ') : '处理状态已更新'
}

function toDateTimeLocalValue(value?: string | null) {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

const avatarBgClasses = ['bg-zinc-900 dark:bg-zinc-700', 'bg-blue-600', 'bg-emerald-600', 'bg-amber-600', 'bg-rose-600']

function hashValue(value: string) {
  return [...value].reduce((sum, char) => sum + char.charCodeAt(0), 0)
}

function senderAvatarClass() {
  const key = props.selectedEmail?.fromAddress || props.selectedEmail?.id || ''
  return avatarBgClasses[hashValue(key) % avatarBgClasses.length]
}

function avatarLabel() {
  const email = props.selectedEmail
  return (email?.fromName || email?.fromAddress || '?').trim().slice(0, 1).toUpperCase()
}

function attachmentExt(filename?: string) {
  if (!filename) return 'FILE'
  const parts = filename.split('.')
  return parts.length > 1 ? parts[parts.length - 1].slice(0, 4).toUpperCase() : 'FILE'
}

const attachmentGroups = computed(() => {
  const groups = [
    { key: 'pdf', label: 'PDF', items: [] as MailAttachmentItem[] },
    { key: 'image', label: '图片', items: [] as MailAttachmentItem[] },
    { key: 'archive', label: '压缩包', items: [] as MailAttachmentItem[] },
    { key: 'other', label: '其他', items: [] as MailAttachmentItem[] },
  ]
  const byKey = new Map(groups.map((group) => [group.key, group]))
  for (const attachment of props.selectedEmail?.attachments ?? []) {
    byKey.get(attachmentTypeGroup(attachment))?.items.push(attachment)
  }
  return groups.filter((group) => group.items.length)
})

const downloadableAttachments = computed(() => (
  props.selectedEmail?.attachments?.filter((attachment) => attachment.id && attachment.downloadable) ?? []
))

const downloadAllSkippedCount = computed(() => {
  const total = props.selectedEmail?.attachments?.length ?? 0
  return Math.max(0, total - downloadableAttachments.value.length)
})

const downloadAllNeedsConfirmation = computed(() => (
  downloadableAttachments.value.some((attachment) => attachmentNeedsDownloadConfirmation(attachment))
))

const pendingDownloadReasons = computed(() => {
  if (!pendingDownload.value) return []
  if (pendingDownload.value.type === 'single' && pendingDownload.value.attachment) {
    return attachmentDownloadConfirmationReasons(pendingDownload.value.attachment)
  }

  const reasons = new Set<string>()
  for (const attachment of downloadableAttachments.value) {
    for (const reason of attachmentDownloadConfirmationReasons(attachment)) {
      reasons.add(reason)
    }
  }
  if (downloadAllSkippedCount.value) {
    reasons.add(`${downloadAllSkippedCount.value} 个附件不可下载或将被跳过，zip 内会包含 manifest 说明。`)
  }
  return [...reasons]
})

function openPreviewAttachment(attachment: MailAttachmentItem) {
  if (!attachment.id || !canPreviewAttachment(attachment)) return
  attachmentActionError.value = ''
  previewAttachment.value = attachment
  previewLoading.value = true
}

function closePreviewAttachment() {
  previewAttachment.value = null
  previewLoading.value = false
}

function prepareAttachmentDownload(attachment: MailAttachmentItem) {
  if (!attachment.id || !attachment.downloadable) return
  attachmentActionError.value = ''
  if (attachmentNeedsDownloadConfirmation(attachment)) {
    pendingDownload.value = { type: 'single', attachment }
    return
  }
  void downloadAttachment(attachment)
}

function prepareDownloadAll() {
  if (!props.selectedEmail?.id) return
  attachmentActionError.value = ''
  if (downloadAllNeedsConfirmation.value || downloadAllSkippedCount.value) {
    pendingDownload.value = { type: 'all' }
    return
  }
  void downloadAllAttachments()
}

async function confirmPendingDownload() {
  const pending = pendingDownload.value
  pendingDownload.value = null
  if (!pending) return
  if (pending.type === 'single' && pending.attachment) {
    await downloadAttachment(pending.attachment)
    return
  }
  await downloadAllAttachments()
}

async function downloadAttachment(attachment: MailAttachmentItem) {
  if (!attachment.id) return
  downloadingKey.value = attachment.id
  try {
    await downloadBlob(`/api/attachments/${attachment.id}`, attachment.filename || 'attachment')
  } catch (error) {
    attachmentActionError.value = getDownloadErrorMessage(error)
  } finally {
    downloadingKey.value = ''
  }
}

async function downloadAllAttachments() {
  if (!props.selectedEmail?.id) return
  downloadingKey.value = 'all'
  try {
    await downloadBlob(`/api/emails/${props.selectedEmail.id}/attachments/download-all`, `attachments-${props.selectedEmail.id}.zip`)
  } catch (error) {
    attachmentActionError.value = getDownloadErrorMessage(error)
  } finally {
    downloadingKey.value = ''
  }
}

async function downloadBlob(url: string, fallbackFilename: string) {
  const response = await fetch(url, { credentials: 'include' })
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new Error(parseDownloadError(text) || `下载失败：HTTP ${response.status}`)
  }

  const blob = await response.blob()
  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = filenameFromContentDisposition(response.headers.get('content-disposition')) || fallbackFilename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
}

// ── AI Reading Tools (Summary, Translate, Smart Reply, Attachment Q&A) ──
const aiSummaryLoading = ref(false)
const aiSummaryError = ref('')
const aiSummary = ref<{ summary: string; actionItems: string[]; keyInfo: string[] } | null>(null)

const aiTranslateLoading = ref(false)
const aiTranslateError = ref('')
const aiTranslation = ref<{ targetLanguage: string; translatedSubject: string; translatedText: string } | null>(null)

const aiReplyLoading = ref(false)
const aiReplyError = ref('')

const aiAttachmentTarget = ref<MailAttachmentItem | null>(null)
const aiAttachmentTab = ref<'summary' | 'qa' | 'check'>('summary')
const aiAttachmentLoading = ref(false)
const aiAttachmentError = ref('')
const aiAttachmentAnswer = ref('')
const aiAttachmentNote = ref('')
const aiAttachmentQuestion = ref('')
const aiAttachmentHistory = ref<Array<{ role: 'user' | 'assistant'; content: string }>>([])

watch(() => props.selectedEmail?.id, () => {
  aiSummary.value = null
  aiSummaryError.value = ''
  aiTranslation.value = null
  aiTranslateError.value = ''
  aiReplyError.value = ''
})

async function runAiSummarize() {
  if (!props.selectedEmail?.id) return
  aiSummaryLoading.value = true
  aiSummaryError.value = ''
  try {
    const res = await $fetch<{ result: { summary: string; actionItems: string[]; keyInfo: string[] } }>(
      `/api/ai/email/${props.selectedEmail.id}/summarize`,
      { method: 'POST' },
    )
    aiSummary.value = res.result
  } catch (error) {
    aiSummaryError.value = getErrorMessage(error)
  } finally {
    aiSummaryLoading.value = false
  }
}

async function runAiTranslate(targetLanguage = '简体中文') {
  if (!props.selectedEmail?.id) return
  aiTranslateLoading.value = true
  aiTranslateError.value = ''
  try {
    const res = await $fetch<{ result: { targetLanguage: string; translatedSubject: string; translatedText: string } }>(
      `/api/ai/email/${props.selectedEmail.id}/translate`,
      { method: 'POST', body: { targetLanguage } },
    )
    aiTranslation.value = res.result
  } catch (error) {
    aiTranslateError.value = getErrorMessage(error)
  } finally {
    aiTranslateLoading.value = false
  }
}

async function runAiReply(intent: string) {
  if (!props.selectedEmail?.id) return
  replyExpanded.value = true
  aiReplyLoading.value = true
  aiReplyError.value = ''
  try {
    const res = await $fetch<{ result: { replyText: string } }>(
      `/api/ai/email/${props.selectedEmail.id}/reply`,
      { method: 'POST', body: { intent } },
    )
    quickReplyText.value = res.result.replyText
    await nextTick()
    quickReplyInputRef.value?.focus()
  } catch (error) {
    aiReplyError.value = getErrorMessage(error)
  } finally {
    aiReplyLoading.value = false
  }
}

function openAiAttachment(attachment: MailAttachmentItem) {
  aiAttachmentTarget.value = attachment
  aiAttachmentTab.value = 'summary'
  aiAttachmentError.value = ''
  aiAttachmentAnswer.value = ''
  aiAttachmentNote.value = ''
  aiAttachmentQuestion.value = ''
  aiAttachmentHistory.value = []
  void runAiAttachmentAnalyze('summary')
}

async function runAiAttachmentAnalyze(action: 'summary' | 'qa' | 'check') {
  const att = aiAttachmentTarget.value
  if (!att?.id) return
  if (action === 'qa' && !aiAttachmentQuestion.value.trim()) return

  aiAttachmentTab.value = action
  aiAttachmentLoading.value = true
  aiAttachmentError.value = ''
  const question = aiAttachmentQuestion.value.trim()

  try {
    const res = await $fetch<{ result: { answer: string; note?: string } }>(
      `/api/ai/attachment/${att.id}/analyze`,
      {
        method: 'POST',
        body: {
          action,
          question: action === 'qa' ? question : undefined,
          history: action === 'qa' ? aiAttachmentHistory.value : undefined,
          emailContext: props.selectedEmail && 'bodyText' in props.selectedEmail ? props.selectedEmail.bodyText : undefined,
        },
      },
    )
    aiAttachmentNote.value = res.result.note || ''
    if (action === 'qa') {
      aiAttachmentHistory.value = [
        ...aiAttachmentHistory.value,
        { role: 'user', content: question },
        { role: 'assistant', content: res.result.answer },
      ]
      aiAttachmentQuestion.value = ''
    } else {
      aiAttachmentAnswer.value = res.result.answer
    }
  } catch (error) {
    aiAttachmentError.value = getErrorMessage(error)
  } finally {
    aiAttachmentLoading.value = false
  }
}
</script>

<template>
  <main class="lumina-sheet relative flex h-full min-h-0 flex-1 flex-col overflow-hidden lg:rounded-2xl">
    <!-- Minimalist Reading Topbar -->
    <header class="z-10 flex h-[52px] shrink-0 items-center justify-between border-b border-border/60 px-3 lg:px-5">
      <div class="flex items-center gap-1">
        <button
          type="button"
          class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06] lg:hidden"
          aria-label="返回邮件列表"
          @click="emit('backToList')"
        >
          <ChevronLeft class="size-[18px]" />
        </button>
        <span class="mx-1 hidden h-4 w-px bg-border lg:hidden" />

        <div class="hidden items-center gap-0.5 lg:flex">
          <AppTooltip content="归档 (E)">
            <button
              type="button"
              class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground disabled:opacity-40 dark:hover:bg-white/[0.06]"
              aria-label="归档"
              :disabled="!props.selectedEmail"
              @click="emit('archive')"
            >
              <Archive class="size-4" />
            </button>
          </AppTooltip>
          <AppTooltip content="删除">
            <button
              type="button"
              class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-600 disabled:opacity-40"
              aria-label="删除"
              :disabled="!props.selectedEmail"
              @click="emit('delete')"
            >
              <Trash2 class="size-4" />
            </button>
          </AppTooltip>
          <AppTooltip :content="props.selectedEmail?.isRead ? '标为未读 (U)' : '已标为未读'">
            <button
              type="button"
              class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground disabled:opacity-40 dark:hover:bg-white/[0.06]"
              :aria-label="props.selectedEmail?.isRead ? '标为未读' : '已标为未读'"
              :disabled="!props.selectedEmail?.isRead"
              @click="emit('markUnread')"
            >
              <MailOpen class="size-4" />
            </button>
          </AppTooltip>

          <span class="mx-1.5 h-4 w-px bg-border" />

          <AppTooltip :content="props.selectedEmail?.isFlagged ? '取消星标 (S)' : '星标 (S)'">
            <button
              type="button"
              class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground disabled:opacity-40 dark:hover:bg-white/[0.06]"
              :aria-label="props.selectedEmail?.isFlagged ? '取消星标' : '星标'"
              :disabled="!props.selectedEmail"
              @click="emit('toggleFlag')"
            >
              <Star class="size-4" :class="props.selectedEmail?.isFlagged ? 'fill-amber-500 text-amber-500' : ''" />
            </button>
          </AppTooltip>
          <AppTooltip content="快捷回复 (R)">
            <button
              type="button"
              class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground disabled:opacity-40 dark:hover:bg-white/[0.06]"
              aria-label="回复"
              :disabled="!props.selectedEmail"
              @click="expandQuickReply()"
            >
              <Reply class="size-4" />
            </button>
          </AppTooltip>
          <AppTooltip v-if="props.selectedEmail" content="导出 .eml 原文">
            <a
              :href="`/api/emails/${props.selectedEmail.id}/eml`"
              download
              class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]"
              aria-label="导出 .eml"
            >
              <Download class="size-4" />
            </a>
          </AppTooltip>

          <span class="mx-1 h-4 w-px bg-border" />
        </div>

        <button
          type="button"
          class="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground disabled:opacity-40 dark:hover:bg-white/[0.06]"
          title="AI 总结邮件"
          :disabled="!props.selectedEmail || aiSummaryLoading"
          @click="runAiSummarize"
        >
          <Loader2 v-if="aiSummaryLoading" class="size-3.5 animate-spin" />
          <Sparkles v-else class="size-3.5 text-amber-600 dark:text-amber-400" />
          <span class="hidden sm:inline">AI 总结</span>
        </button>
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground disabled:opacity-40 dark:hover:bg-white/[0.06]"
          title="AI 翻译邮件"
          :disabled="!props.selectedEmail || aiTranslateLoading"
          @click="runAiTranslate('简体中文')"
        >
          <Loader2 v-if="aiTranslateLoading" class="size-3.5 animate-spin" />
          <Languages v-else class="size-3.5" />
          <span class="hidden sm:inline">翻译</span>
        </button>
      </div>

      <div class="flex items-center gap-1">
        <Loader2 v-if="props.detailPending && props.selectedEmail && !props.emailBodyHtml && !('bodyText' in props.selectedEmail && props.selectedEmail.bodyText)" class="mr-2 size-3.5 animate-spin text-muted-foreground" />
        <AppTooltip content="上一封 (K)">
          <button
            type="button"
            class="hidden size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06] lg:inline-flex"
            aria-label="上一封"
            @click="emit('stepPrev')"
          >
            <ChevronUp class="size-4" />
          </button>
        </AppTooltip>
        <AppTooltip content="下一封 (J)">
          <button
            type="button"
            class="hidden size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06] lg:inline-flex"
            aria-label="下一封"
            @click="emit('stepNext')"
          >
            <ChevronDown class="size-4" />
          </button>
        </AppTooltip>
      </div>
    </header>

    <!-- Editorial Reading Canvas (with Mobile Vertical Swipe Prev/Next) -->
    <div
      ref="detailScrollHost"
      class="relative flex min-h-0 flex-1 flex-col overflow-hidden"
      @touchstart.passive="handleDetailTouchStart"
      @touchmove.passive="handleDetailTouchMove"
      @touchend="handleDetailTouchEnd"
      @touchcancel="handleDetailTouchEnd"
    >
      <!-- Top Pull-to-Prev Indicator (Mobile) -->
      <div
        v-if="swipeDirection === 'prev' && swipeDistance > 0"
        class="pointer-events-none absolute inset-x-0 top-2 z-20 flex justify-center lg:hidden"
      >
        <span
          class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-medium shadow-sm transition-colors"
          :class="swipeDistance >= SWIPE_THRESHOLD
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-border bg-[var(--lumina-sheet)] text-muted-foreground'"
        >
          <ChevronUp class="size-3.5" />
          {{ swipeDistance >= SWIPE_THRESHOLD ? '松手切换到上一封' : '继续下拉切换上一封' }}
        </span>
      </div>

      <ScrollArea class="min-h-0 flex-1">
        <div
          v-if="props.selectedEmail"
          class="mx-auto max-w-[700px] px-5 pt-6 lg:px-10 lg:pb-28 lg:pt-9"
          :class="replyExpanded ? 'pb-6' : 'pb-10'"
        >
          <h1 class="font-puhuiti mb-5 text-balance text-[20px] font-semibold leading-snug tracking-tight text-foreground lg:text-[22px]">
          {{ props.selectedEmail.subject || '(无主题)' }}
        </h1>

        <!-- Clean Sender Metadata Row -->
        <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div class="flex min-w-0 items-center gap-3">
            <div class="flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white" :class="senderAvatarClass()">
              {{ avatarLabel() }}
            </div>
            <div class="min-w-0">
              <div class="truncate text-[13.5px] font-semibold text-foreground">
                {{ props.selectedEmail.fromName ?? props.selectedEmail.fromAddress }}
              </div>
              <div class="mt-0.5 truncate text-xs text-muted-foreground">
                {{ props.selectedEmail.fromAddress }}
                <span class="opacity-70"> · 发至 {{ props.selectedEmail.account?.email ?? props.selectedAccount?.email }}</span>
              </div>
            </div>
          </div>
          <div class="shrink-0 text-xs tabular-nums text-muted-foreground">
            {{ formatEmailDate(props.selectedEmail.date) }}
          </div>
        </div>

        <!-- Quiet Remote Image Privacy Banner -->
        <div
          v-if="props.hasRemoteImages && !props.loadsRemoteImages"
          class="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-[var(--lumina-sheet-subtle)] px-3.5 py-2.5 text-xs text-muted-foreground"
        >
          <span>已隐藏此邮件中的远程图片以保护隐私</span>
          <div class="flex items-center gap-3">
            <button type="button" class="font-medium text-blue-600 hover:underline dark:text-blue-400" @click="emit('loadRemoteImages')">
              显示图片
            </button>
            <button type="button" class="font-medium text-blue-600 hover:underline dark:text-blue-400" @click="emit('alwaysLoadRemoteImages', 'sender')">
              始终信任
            </button>
          </div>
        </div>

        <!-- AI Summary Card -->
        <div v-if="aiSummary || aiSummaryError" class="mb-4 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-3.5 text-xs">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-200">
              <Sparkles class="size-3.5" />
              <span>AI 邮件总结</span>
            </div>
            <button type="button" class="rounded p-0.5 text-muted-foreground hover:text-foreground" @click="aiSummary = null; aiSummaryError = ''">
              <X class="size-3.5" />
            </button>
          </div>
          <div v-if="aiSummaryError" class="mt-1.5 text-destructive">{{ aiSummaryError }}</div>
          <div v-else-if="aiSummary" class="mt-2 grid gap-2 text-foreground/90">
            <p class="leading-relaxed">{{ aiSummary.summary }}</p>
            <div v-if="aiSummary.actionItems.length">
              <div class="font-medium text-foreground">待办事项</div>
              <ul class="mt-1 grid gap-0.5 text-muted-foreground">
                <li v-for="(item, idx) in aiSummary.actionItems" :key="idx">· {{ item }}</li>
              </ul>
            </div>
            <div v-if="aiSummary.keyInfo.length" class="flex flex-wrap gap-1.5">
              <span v-for="(info, idx) in aiSummary.keyInfo" :key="idx" class="rounded-md bg-[var(--lumina-sheet)] px-2 py-0.5 text-[11px] text-foreground">
                {{ info }}
              </span>
            </div>
          </div>
        </div>

        <!-- AI Translation Card -->
        <div v-if="aiTranslation || aiTranslateError" class="mb-4 rounded-xl border border-border/70 bg-[var(--lumina-sheet-subtle)] p-3.5 text-xs">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 font-semibold text-foreground">
              <Languages class="size-3.5" />
              <span>AI 译文（{{ aiTranslation?.targetLanguage || '简体中文' }}）</span>
            </div>
            <div class="flex items-center gap-1">
              <button type="button" class="rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-foreground" @click="runAiTranslate('English')">译为英文</button>
              <button type="button" class="rounded p-0.5 text-muted-foreground hover:text-foreground" @click="aiTranslation = null; aiTranslateError = ''">
                <X class="size-3.5" />
              </button>
            </div>
          </div>
          <div v-if="aiTranslateError" class="mt-1.5 text-destructive">{{ aiTranslateError }}</div>
          <div v-else-if="aiTranslation" class="mt-2 grid gap-1.5">
            <div class="font-semibold text-foreground">{{ aiTranslation.translatedSubject }}</div>
            <div class="whitespace-pre-wrap leading-relaxed text-foreground/90">{{ aiTranslation.translatedText }}</div>
          </div>
        </div>

        <!-- Email Body Directly on Paper -->
        <div class="min-w-0">
          <MailBody :html="props.emailBodyHtml" />
        </div>

        <!-- Sleek Attachments Strip -->
        <div v-if="props.selectedEmail.attachments?.length" class="mt-7 border-t border-border/60 pt-5">
          <div class="mb-3 flex items-center justify-between gap-3">
            <div class="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <Paperclip class="size-3.5" />
              <span>{{ props.selectedEmail.attachments.length }} 个附件</span>
            </div>
            <button
              v-if="downloadableAttachments.length > 1"
              type="button"
              class="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline disabled:opacity-50 dark:text-blue-400"
              :disabled="downloadingKey === 'all'"
              @click="prepareDownloadAll"
            >
              <Loader2 v-if="downloadingKey === 'all'" class="size-3 animate-spin" />
              <Download v-else class="size-3" />
              打包下载全部
            </button>
          </div>

          <div v-if="attachmentActionError" class="mb-3 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-300">
            {{ attachmentActionError }}
          </div>

          <div class="flex flex-wrap gap-2">
            <div
              v-for="attachment in attachmentGroups.flatMap(g => g.items)"
              :key="attachment.id || `${attachment.filename}-${attachment.size}`"
              class="group flex max-w-full items-center gap-2.5 rounded-[11px] border border-border/70 bg-[var(--lumina-sheet-subtle)] py-2 pl-2.5 pr-3 transition-all hover:border-border hover:bg-[var(--lumina-sheet)] hover:shadow-sm"
            >
              <span class="flex size-7 shrink-0 items-center justify-center rounded-md border border-border/60 bg-[var(--lumina-sheet)] text-[9.5px] font-bold text-muted-foreground">
                {{ attachmentExt(attachment.filename) }}
              </span>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="max-w-[180px] truncate text-xs font-medium text-foreground">{{ attachment.filename || '附件' }}</span>
                  <span
                    v-if="attachmentRisk(attachment.filename || '', attachment.contentType || '')"
                    class="rounded px-1 py-0.5 text-[10px] font-medium"
                    :class="attachmentRisk(attachment.filename || '', attachment.contentType || '')?.level === 'danger' ? 'bg-red-500/15 text-red-600 dark:text-red-300' : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'"
                  >
                    {{ attachmentRisk(attachment.filename || '', attachment.contentType || '')?.label }}
                  </span>
                  <span
                    v-if="attachment.scanStatus === 'infected'"
                    class="rounded px-1 py-0.5 text-[10px] font-medium"
                    :class="attachmentScanClass(attachment.scanStatus)"
                  >
                    {{ attachmentScanLabel(attachment.scanStatus) }}
                  </span>
                </div>
                <div class="text-[11px] text-muted-foreground">
                  {{ formatAttachmentSize(attachment.size) }}
                  <span v-if="attachmentPreviewLabel(attachment)"> · {{ attachmentPreviewLabel(attachment) }}</span>
                </div>
              </div>
              <div v-if="attachment.id && attachment.downloadable" class="ml-1 flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  class="inline-flex size-7 items-center justify-center rounded-lg text-amber-600 hover:bg-black/[0.05] dark:text-amber-400 dark:hover:bg-white/[0.08]"
                  title="AI 文件总结 / 问答 / 检查"
                  @click="openAiAttachment(attachment)"
                >
                  <Sparkles class="size-3.5" />
                </button>
                <button
                  v-if="canPreviewAttachment(attachment)"
                  type="button"
                  class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                  title="预览"
                  @click="openPreviewAttachment(attachment)"
                >
                  <Eye class="size-3.5" />
                </button>
                <button
                  type="button"
                  class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                  title="下载"
                  :disabled="downloadingKey === attachment.id"
                  @click="prepareAttachmentDownload(attachment)"
                >
                  <Loader2 v-if="downloadingKey === attachment.id" class="size-3.5 animate-spin" />
                  <Download v-else class="size-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Agent Ticket Panel (only shown for Agent dedicated emails) -->
        <form
          v-if="isAgentTicketEmail"
          class="lumina-inset-group mt-7 grid gap-3.5 rounded-xl p-4"
          @submit.prevent="submitTicket"
        >
          <div class="flex items-center justify-between gap-3">
            <div class="text-xs font-semibold text-foreground">Agent 处理队列</div>
            <span class="rounded-full bg-black/[0.06] px-2 py-0.5 text-[11px] font-medium text-foreground dark:bg-white/[0.1]">
              {{ ticketStatusLabel(ticketStatus) }}
            </span>
          </div>

          <div class="grid gap-3 sm:grid-cols-3">
            <label class="grid gap-1 text-xs text-muted-foreground">
              状态
              <select v-model="ticketStatus" class="h-8 rounded-lg border border-border bg-[var(--lumina-sheet)] px-2 text-xs text-foreground">
                <option v-for="option in ticketStatusOptions" :key="option.value" :value="option.value">
                  {{ option.label }}
                </option>
              </select>
            </label>
            <label class="grid gap-1 text-xs text-muted-foreground">
              处理人
              <Input v-model="ticketAssignee" class="h-8 rounded-lg bg-[var(--lumina-sheet)] text-xs" maxlength="120" placeholder="姓名或邮箱" />
            </label>
            <label class="grid gap-1 text-xs text-muted-foreground">
              SLA 截止时间
              <Input v-model="ticketSlaAt" class="h-8 rounded-lg bg-[var(--lumina-sheet)] text-xs" type="datetime-local" />
            </label>
          </div>

          <textarea
            v-model="ticketNote"
            class="min-h-16 rounded-lg border border-border bg-[var(--lumina-sheet)] px-3 py-2 text-xs text-foreground outline-none focus:border-foreground"
            maxlength="4000"
            placeholder="记录处理进展或下一步动作..."
          />

          <Input
            v-if="ticketStatus === 'closed'"
            v-model="ticketClosedReason"
            class="h-8 rounded-lg bg-[var(--lumina-sheet)] text-xs"
            maxlength="500"
            placeholder="关闭原因（必填）"
            required
          />

          <div class="flex items-center justify-end">
            <Button class="h-8 rounded-lg px-3.5 text-xs" type="submit">保存处理状态</Button>
          </div>

          <div v-if="props.ticketHistory.length" class="border-t border-border/60 pt-3">
            <div class="mb-2 text-[11px] font-medium text-muted-foreground">处理历史 ({{ props.ticketHistory.length }})</div>
            <div class="grid gap-1.5">
              <div
                v-for="item in props.ticketHistory.slice(0, 5)"
                :key="item.id"
                class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"
              >
                <span class="truncate"><strong class="font-medium text-foreground">{{ ticketHistoryActor(item) }}</strong> · {{ ticketHistorySummary(item) }}</span>
                <span class="shrink-0 tabular-nums text-[11px]">{{ formatEmailDate(item.createdAt) }}</span>
              </div>
            </div>
          </div>
        </form>

        <!-- Assignment Source / Related Emails -->
        <div
          v-if="('assignmentSource' in props.selectedEmail && props.selectedEmail.assignmentSource) || ('relatedEmails' in props.selectedEmail && props.selectedEmail.relatedEmails?.length)"
          class="mt-6 grid gap-2 border-t border-border/60 pt-5"
        >
          <div class="text-xs font-medium text-muted-foreground">相关邮件</div>
          <button
            v-if="'assignmentSource' in props.selectedEmail && props.selectedEmail.assignmentSource?.accessible && props.selectedEmail.assignmentSource.email"
            type="button"
            class="flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
            @click="emit('selectRelatedEmail', props.selectedEmail.assignmentSource.email)"
          >
            <span class="truncate font-medium text-foreground">来源 · {{ props.selectedEmail.assignmentSource.email.subject }}</span>
            <span class="shrink-0 tabular-nums text-muted-foreground">{{ formatEmailDate(props.selectedEmail.assignmentSource.email.date) }}</span>
          </button>
          <button
            v-for="email in ('relatedEmails' in props.selectedEmail ? props.selectedEmail.relatedEmails : [])"
            :key="email.id"
            type="button"
            class="flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
            @click="emit('selectRelatedEmail', email)"
          >
            <span class="truncate font-medium text-foreground">{{ email.subject }}</span>
            <span class="shrink-0 tabular-nums text-muted-foreground">{{ formatEmailDate(email.date) }}</span>
          </button>
        </div>
      </div>

      <div v-else class="flex min-h-[420px] flex-col items-center justify-center gap-3 text-muted-foreground">
        <Mail class="size-10 stroke-[1.3] opacity-50" />
        <div class="text-xs font-medium">
          {{ props.detailPending ? '正在加载邮件...' : '选择一封邮件开始阅读' }}
        </div>
      </div>
    </ScrollArea>

      <!-- Bottom Pull-to-Next Indicator (Mobile) -->
      <div
        v-if="swipeDirection === 'next' && swipeDistance > 0"
        class="pointer-events-none absolute inset-x-0 bottom-16 z-20 flex justify-center lg:hidden"
      >
        <span
          class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-medium shadow-sm transition-colors"
          :class="swipeDistance >= SWIPE_THRESHOLD
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-border bg-[var(--lumina-sheet)] text-muted-foreground'"
        >
          <ChevronDown class="size-3.5" />
          {{ swipeDistance >= SWIPE_THRESHOLD ? '松手切换到下一封' : '继续上拉切换下一封' }}
        </span>
      </div>
    </div>

    <!-- Mobile Bottom Action Bar (All key actions within thumb reach) -->
    <div
      v-if="props.selectedEmail && !replyExpanded"
      class="flex shrink-0 items-center justify-between gap-1 border-t border-border/70 bg-[var(--lumina-sheet)] px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-2 lg:hidden"
    >
      <div class="flex flex-1 items-center justify-around gap-0.5">
        <button
          type="button"
          class="flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[10.5px] text-muted-foreground transition-colors active:bg-black/[0.06] dark:active:bg-white/[0.08]"
          @click="emit('toggleFlag')"
        >
          <Star class="size-[18px]" :class="props.selectedEmail.isFlagged ? 'fill-amber-500 text-amber-500' : ''" />
          <span>星标</span>
        </button>
        <button
          type="button"
          class="flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[10.5px] text-muted-foreground transition-colors active:bg-black/[0.06] dark:active:bg-white/[0.08]"
          @click="expandQuickReply()"
        >
          <Reply class="size-[18px]" />
          <span>回复</span>
        </button>
        <button
          type="button"
          class="flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[10.5px] text-muted-foreground transition-colors disabled:opacity-40 active:bg-black/[0.06] dark:active:bg-white/[0.08]"
          :disabled="!props.selectedEmail.isRead"
          @click="emit('markUnread')"
        >
          <MailOpen class="size-[18px]" />
          <span>未读</span>
        </button>
        <button
          type="button"
          class="flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[10.5px] text-muted-foreground transition-colors active:bg-black/[0.06] dark:active:bg-white/[0.08]"
          @click="emit('archive')"
        >
          <Archive class="size-[18px]" />
          <span>归档</span>
        </button>
        <button
          type="button"
          class="flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[10.5px] text-red-600 transition-colors active:bg-red-500/10 dark:text-red-400"
          @click="emit('delete')"
        >
          <Trash2 class="size-[18px]" />
          <span>删除</span>
        </button>
      </div>

      <!-- Prev / Next buttons in bottom bar when vertical swipe is turned off -->
      <div
        v-if="!mobileSwipeNav"
        class="flex shrink-0 items-center gap-0.5 border-l border-border/70 pl-1"
      >
        <button
          type="button"
          class="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors active:bg-black/[0.06] active:text-foreground dark:active:bg-white/[0.08]"
          aria-label="上一封"
          @click="emit('stepPrev')"
        >
          <ChevronUp class="size-[18px]" />
        </button>
        <button
          type="button"
          class="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors active:bg-black/[0.06] active:text-foreground dark:active:bg-white/[0.08]"
          aria-label="下一封"
          @click="emit('stepNext')"
        >
          <ChevronDown class="size-[18px]" />
        </button>
      </div>
    </div>

    <!-- Whisper Floating Inline Reply Dock (Desktop floating, Mobile flex split half-screen so original mail is never covered) -->
    <div
      v-if="props.selectedEmail"
      class="z-20 justify-center lg:pointer-events-none lg:absolute lg:inset-x-8 lg:bottom-4"
      :class="replyExpanded ? 'flex shrink-0' : 'hidden lg:flex'"
    >
      <div
        class="pointer-events-auto w-full overflow-hidden transition-[height] duration-150 lg:lumina-glass-pill lg:max-w-[680px] lg:rounded-[14px]"
        :class="replyExpanded
          ? [
              'flex flex-col rounded-t-2xl border-t border-border bg-[var(--lumina-sheet)] shadow-[0_-8px_24px_-8px_rgba(0,0,0,0.12)] pb-[env(safe-area-inset-bottom)] lg:block lg:h-auto lg:rounded-[14px] lg:border lg:pb-0',
              isKeyboardOpen ? 'h-[196px]' : 'h-[42dvh]',
            ]
          : 'lumina-glass-pill rounded-[14px]'"
      >
        <div
          v-if="!replyExpanded"
          class="flex h-[46px] cursor-text items-center justify-between gap-3 pl-4 pr-2"
          @click="expandQuickReply()"
        >
          <span class="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">
            回复 {{ props.selectedEmail.fromName || props.selectedEmail.fromAddress }}...
          </span>
          <div class="hidden shrink-0 items-center gap-1.5 sm:flex" @click.stop>
            <button
              type="button"
              class="h-7 rounded-full border border-border/80 bg-[var(--lumina-sheet)] px-2.5 text-xs text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
              @click="expandQuickReply('收到，正在处理，稍后回复你。')"
            >
              收到，正在处理
            </button>
            <button
              type="button"
              class="h-7 rounded-full border border-border/80 bg-[var(--lumina-sheet)] px-2.5 text-xs text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
              @click="expandQuickReply('好的，没问题。')"
            >
              没问题
            </button>
          </div>
        </div>

        <div v-else class="flex min-h-0 flex-1 flex-col gap-2 px-3.5 py-2.5 lg:gap-2.5 lg:p-3">
          <div class="flex shrink-0 items-center justify-between gap-2 border-b border-border/60 pb-1.5 lg:hidden">
            <span class="min-w-0 truncate text-xs font-medium text-foreground">
              回复 {{ props.selectedEmail.fromName || props.selectedEmail.fromAddress }}
            </span>
            <div class="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                class="rounded-md border border-border/80 bg-[var(--lumina-sheet-subtle)] px-2 py-0.5 text-[11px] font-medium text-foreground"
                @click="emit('reply', quickReplyText)"
              >
                完整编辑器
              </button>
              <button
                type="button"
                class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
                aria-label="收起回复"
                @click="replyExpanded = false"
              >
                <X class="size-3.5" />
              </button>
            </div>
          </div>

          <div class="flex shrink-0 items-center gap-1.5 overflow-x-auto px-0.5">
            <span class="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-muted-foreground">
              <Sparkles class="size-3 text-amber-600 dark:text-amber-400" />
              AI 帮我回
            </span>
            <button
              v-for="preset in [
                { label: '确认收到', prompt: '礼貌确认收到，表示会尽快处理' },
                { label: '询问进展', prompt: '询问最新进展和预计完成时间' },
                { label: '委婉拒绝', prompt: '委婉拒绝并说明暂时无法安排' },
              ]"
              :key="preset.label"
              type="button"
              class="shrink-0 whitespace-nowrap rounded-full border border-border/70 bg-[var(--lumina-sheet-subtle)] px-2.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground disabled:opacity-40"
              :disabled="aiReplyLoading"
              @click="runAiReply(preset.prompt)"
            >
              {{ preset.label }}
            </button>
            <Loader2 v-if="aiReplyLoading" class="size-3 shrink-0 animate-spin text-muted-foreground" />
            <span v-if="aiReplyError" class="shrink-0 text-[11px] text-destructive">{{ aiReplyError }}</span>
          </div>
          <textarea
            ref="quickReplyInputRef"
            v-model="quickReplyText"
            class="min-h-[56px] w-full flex-1 resize-none bg-transparent px-1 text-[14px] leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none lg:min-h-[84px] lg:flex-none lg:text-[13.5px]"
            :placeholder="isMobileViewport ? '输入回复内容...' : '输入回复内容，按 ⌘+Enter / Ctrl+Enter 发送...'"
            @keydown.meta.enter.prevent="submitQuickReply"
            @keydown.ctrl.enter.prevent="submitQuickReply"
            @keydown.esc.stop="replyExpanded = false"
          />
          <div class="flex shrink-0 items-center justify-end gap-2 lg:justify-between">
            <button
              type="button"
              class="hidden h-7 rounded-lg px-2.5 text-xs text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06] lg:inline-flex lg:items-center"
              @click="replyExpanded = false"
            >
              收起
            </button>
            <div class="flex items-center gap-2">
              <button
                type="button"
                class="hidden h-8 rounded-lg px-2.5 text-xs text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06] lg:inline-flex lg:items-center"
                @click="emit('reply', quickReplyText)"
              >
                完整编辑器
              </button>
              <button
                type="button"
                class="inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                :disabled="!quickReplyText.trim() || isSendingQuickReply"
                @click="submitQuickReply"
              >
                <Loader2 v-if="isSendingQuickReply" class="size-3.5 animate-spin" />
                发送
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- AI Attachment Summary / Q&A / Check Dialog -->
    <Dialog :open="Boolean(aiAttachmentTarget)" @update:open="(open) => { if (!open) aiAttachmentTarget = null }">
      <DialogContent class="max-w-2xl rounded-2xl">
        <DialogHeader>
          <DialogTitle class="flex items-center gap-2 text-base">
            <Sparkles class="size-4 text-amber-600 dark:text-amber-400" />
            <span class="truncate">{{ aiAttachmentTarget?.filename || '附件 AI 分析' }}</span>
          </DialogTitle>
          <DialogDescription>支持对附件进行 AI 总结、多轮问答与内容检查</DialogDescription>
        </DialogHeader>

        <div class="flex items-end gap-5 border-b border-border/70">
          <button
            type="button"
            class="-mb-px border-b-2 pb-2 text-xs font-medium transition-colors"
            :class="aiAttachmentTab === 'summary' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
            @click="runAiAttachmentAnalyze('summary')"
          >
            AI 文件总结
          </button>
          <button
            type="button"
            class="-mb-px border-b-2 pb-2 text-xs font-medium transition-colors"
            :class="aiAttachmentTab === 'qa' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
            @click="aiAttachmentTab = 'qa'"
          >
            AI 文件问答
          </button>
          <button
            type="button"
            class="-mb-px border-b-2 pb-2 text-xs font-medium transition-colors"
            :class="aiAttachmentTab === 'check' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
            @click="runAiAttachmentAnalyze('check')"
          >
            AI 文件检查
          </button>
        </div>

        <div v-if="aiAttachmentError" class="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {{ aiAttachmentError }}
        </div>
        <div v-if="aiAttachmentNote" class="text-[11px] text-muted-foreground">{{ aiAttachmentNote }}</div>

        <div v-if="aiAttachmentTab !== 'qa'" class="max-h-[45dvh] overflow-y-auto rounded-xl bg-[var(--lumina-sheet-subtle)] p-3.5 text-xs leading-relaxed text-foreground whitespace-pre-wrap">
          <div v-if="aiAttachmentLoading" class="flex items-center gap-2 text-muted-foreground">
            <Loader2 class="size-4 animate-spin" />
            <span>正在分析附件内容...</span>
          </div>
          <template v-else>{{ aiAttachmentAnswer || '暂无分析结果' }}</template>
        </div>

        <div v-else class="flex flex-col gap-3">
          <div class="max-h-[38dvh] space-y-2.5 overflow-y-auto rounded-xl bg-[var(--lumina-sheet-subtle)] p-3.5 text-xs">
            <div v-if="!aiAttachmentHistory.length" class="text-muted-foreground">
              针对此附件输入任意问题，例如：“这份文档里的总金额和交付日期是什么？”
            </div>
            <div
              v-for="(msg, idx) in aiAttachmentHistory"
              :key="idx"
              class="rounded-lg px-3 py-2 whitespace-pre-wrap leading-relaxed"
              :class="msg.role === 'user' ? 'ml-8 bg-primary text-primary-foreground' : 'mr-8 bg-[var(--lumina-sheet)] text-foreground'"
            >
              {{ msg.content }}
            </div>
            <div v-if="aiAttachmentLoading" class="flex items-center gap-2 text-muted-foreground">
              <Loader2 class="size-3.5 animate-spin" />
              <span>思考中...</span>
            </div>
          </div>
          <form class="flex gap-2" @submit.prevent="runAiAttachmentAnalyze('qa')">
            <Input
              v-model="aiAttachmentQuestion"
              class="h-9 flex-1 rounded-[9px] text-xs"
              placeholder="输入关于此附件的问题..."
              :disabled="aiAttachmentLoading"
            />
            <button
              type="submit"
              class="inline-flex h-9 shrink-0 items-center rounded-[9px] bg-primary px-3.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
              :disabled="aiAttachmentLoading || !aiAttachmentQuestion.trim()"
            >
              提问
            </button>
          </form>
        </div>
      </DialogContent>
    </Dialog>

    <!-- Attachment Preview Dialog -->
    <Dialog :open="Boolean(previewAttachment)" @update:open="(open) => { if (!open) closePreviewAttachment() }">
      <DialogContent class="max-w-5xl rounded-2xl p-0">
        <DialogHeader class="border-b border-border px-4 py-3">
          <DialogTitle class="text-base">附件预览</DialogTitle>
          <DialogDescription class="truncate text-xs">
            {{ previewAttachment?.filename || '附件' }}
          </DialogDescription>
        </DialogHeader>
        <div class="relative h-[76vh] bg-[var(--lumina-canvas)]">
          <div v-if="previewLoading" class="absolute inset-0 z-10 flex items-center justify-center bg-background/70 text-sm text-muted-foreground">
            <Loader2 class="mr-2 size-4 animate-spin" />
            正在加载预览
          </div>
          <iframe
            v-if="previewAttachment"
            class="h-full w-full border-0"
            :src="previewAttachmentUrl(previewAttachment)"
            title="附件预览"
            @load="previewLoading = false"
          />
        </div>
        <DialogFooter class="gap-2 border-t border-border px-4 py-3">
          <Button variant="outline" class="h-8 rounded-lg text-xs" @click="previewAttachment && prepareAttachmentDownload(previewAttachment)">
            <Download class="size-3.5" />
            下载原文件
          </Button>
          <Button class="h-8 rounded-lg text-xs" @click="closePreviewAttachment">
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <!-- Download Confirmation Dialog -->
    <Dialog :open="Boolean(pendingDownload)" @update:open="(open) => { if (!open) pendingDownload = null }">
      <DialogContent class="max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle>确认下载附件</DialogTitle>
          <DialogDescription>
            {{ pendingDownload?.type === 'all' ? '本次将打包下载邮件附件。' : '此附件需要确认后再下载。' }}
          </DialogDescription>
        </DialogHeader>
        <div class="grid gap-3 text-sm">
          <div v-if="pendingDownload?.attachment" class="rounded-xl border border-border bg-muted/40 p-3">
            <div class="truncate font-medium">{{ pendingDownload.attachment.filename }}</div>
            <div class="mt-1 text-xs text-muted-foreground">
              {{ pendingDownload.attachment.contentType || '未知类型' }} / {{ formatAttachmentSize(pendingDownload.attachment.size) }}
            </div>
          </div>
          <div v-else class="rounded-xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
            可下载 {{ downloadableAttachments.length }} 个附件，跳过 {{ downloadAllSkippedCount }} 个。
          </div>
          <div class="grid gap-1.5">
            <div v-for="reason in pendingDownloadReasons" :key="reason" class="flex gap-2 text-xs text-amber-700 dark:text-amber-300">
              <ShieldAlert class="mt-0.5 size-3.5 shrink-0" />
              <span>{{ reason }}</span>
            </div>
          </div>
        </div>
        <DialogFooter class="gap-2">
          <Button variant="outline" class="h-8 rounded-lg text-xs" @click="pendingDownload = null">取消</Button>
          <Button class="h-8 rounded-lg text-xs" @click="confirmPendingDownload">确认下载</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </main>
</template>
