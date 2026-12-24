<script setup lang="ts">
import { notifyTaskChange } from '~/lib/mail-tasks'
import { onClickOutside } from '@vueuse/core'
import {
  Archive,
  BellOff,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Eye,
  GripHorizontal,
  HelpCircle,
  KeyRound,
  Languages,
  Layers,
  Loader2,
  Mail,
  MailOpen,
  Paperclip,
  Plus,
  Reply,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-vue-next'
import type { UserLabelItem } from '~/composables/useMailbox'
import { formatAttachmentSize, formatEmailDate, getErrorMessage } from '~/composables/useMailFormatters'
import { useReadingPreferences } from '~/composables/useReadingPreferences'
import { showToast } from '~/composables/useToast'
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
  userLabels?: UserLabelItem[]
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
  toggleLabel: [name: string]
  createLabel: [payload: { name: string; color?: string }]
  filterBySender: [email: string]
}>()

const TRANSLATE_LANG_OPTIONS = [
  '简体中文',
  '繁體中文',
  'English',
  '日本語',
  '한국어',
  'Français',
  'Deutsch',
  'Español',
] as const

const SENDER_TRANSLATE_STORAGE_KEY = 'koi:sender-translate-langs'

function readSenderTranslateLang(fromAddress?: string | null): string {
  if (!fromAddress || typeof window === 'undefined') return ''
  try {
    const map = JSON.parse(localStorage.getItem(SENDER_TRANSLATE_STORAGE_KEY) || '{}') as Record<string, string>
    return map[fromAddress.toLowerCase()] || ''
  } catch {
    return ''
  }
}

function saveSenderTranslateLang(fromAddress: string | null | undefined, lang: string) {
  if (!fromAddress || typeof window === 'undefined') return
  try {
    const map = JSON.parse(localStorage.getItem(SENDER_TRANSLATE_STORAGE_KEY) || '{}') as Record<string, string>
    map[fromAddress.toLowerCase()] = lang
    localStorage.setItem(SENDER_TRANSLATE_STORAGE_KEY, JSON.stringify(map))
  } catch {
    // ignore storage errors
  }
}

const translateMenuRef = ref<HTMLElement | null>(null)
const translateMenuOpen = ref(false)
const rememberedSenderTranslateLang = ref('')
let pendingExternalTranslate: { emailId: string; targetLanguage: string } | null = null

onClickOutside(translateMenuRef, () => {
  translateMenuOpen.value = false
})

watch(() => props.selectedEmail?.fromAddress, (addr) => {
  rememberedSenderTranslateLang.value = readSenderTranslateLang(addr)
  translateMenuOpen.value = false
}, { immediate: true })

function extractBlockElements(root: HTMLElement): HTMLElement[] {
  const children = Array.from(root.children).filter((el): el is HTMLElement => {
    if (!(el instanceof HTMLElement)) return false
    return Boolean(el.textContent?.trim() || el.querySelector('img, table, hr'))
  })
  // Unwrap single wrapper <div>/<section>/<article> so inner <p>/<ol>/<ul> paragraphs align cleanly.
  if (children.length === 1 && ['DIV', 'SECTION', 'ARTICLE', 'MAIN'].includes(children[0]!.tagName)) {
    const inner = extractBlockElements(children[0]!)
    if (inner.length > 0) return inner
  }
  return children
}

function buildInterleavedBilingualHtml(originalHtml: string, translatedContent: string): string {
  if (typeof DOMParser === 'undefined') return originalHtml
  const parser = new DOMParser()
  const origDoc = parser.parseFromString(`<div>${originalHtml}</div>`, 'text/html')
  const origRoot = origDoc.body.firstElementChild as HTMLElement | null
  if (!origRoot) return originalHtml

  const isTransHtml = /<[a-z][\s\S]*>/i.test(translatedContent)
  const transHtml = isTransHtml
    ? translatedContent
    : translatedContent
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p) => `<p>${p.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')}</p>`)
        .join('')

  const transDoc = parser.parseFromString(`<div>${transHtml}</div>`, 'text/html')
  const transRoot = transDoc.body.firstElementChild as HTMLElement | null
  if (!transRoot) return originalHtml

  const origBlocks = extractBlockElements(origRoot)
  const transBlocks = extractBlockElements(transRoot)

  if (!origBlocks.length || !transBlocks.length) {
    return `${originalHtml}<hr style="margin:1.25em 0;border:none;border-top:1px dashed rgba(120,120,128,0.28);" />${transHtml}`
  }

  const transStyle = 'margin-top:0.25em;margin-bottom:1.15em;opacity:0.78;'
  const listTransStyle = 'display:block;margin-top:0.25em;opacity:0.78;'

  // Interleave paragraph by paragraph when block structures align (or differ by at most 2 blocks).
  if (Math.abs(origBlocks.length - transBlocks.length) <= 2) {
    const out: string[] = []
    const count = Math.max(origBlocks.length, transBlocks.length)
    for (let i = 0; i < count; i += 1) {
      const ob = origBlocks[i]
      const tb = transBlocks[i]
      if (ob && tb && (ob.tagName === 'OL' || ob.tagName === 'UL') && (tb.tagName === 'OL' || tb.tagName === 'UL')) {
        const cloned = ob.cloneNode(true) as HTMLElement
        const origItems = Array.from(cloned.children).filter((el) => el.tagName === 'LI')
        const transItems = Array.from(tb.children).filter((el) => el.tagName === 'LI')
        if (origItems.length === transItems.length && origItems.length > 0) {
          origItems.forEach((li, idx) => {
            const sub = origDoc.createElement('span')
            sub.setAttribute('style', listTransStyle)
            sub.innerHTML = transItems[idx]!.innerHTML
            li.appendChild(sub)
          })
          out.push(cloned.outerHTML)
          continue
        }
      }
      if (ob) {
        const clonedOrig = ob.cloneNode(true) as HTMLElement
        if (tb) {
          const prevStyle = clonedOrig.getAttribute('style') || ''
          clonedOrig.setAttribute('style', `${prevStyle}${prevStyle && !prevStyle.trim().endsWith(';') ? ';' : ''}margin-bottom:0.25em;`)
        }
        out.push(clonedOrig.outerHTML)
      }
      if (tb) {
        const clonedTrans = tb.cloneNode(true) as HTMLElement
        const prevStyle = clonedTrans.getAttribute('style') || ''
        clonedTrans.setAttribute('style', `${prevStyle}${prevStyle && !prevStyle.trim().endsWith(';') ? ';' : ''}${transStyle}`)
        out.push(clonedTrans.outerHTML)
      }
    }
    return out.join('\n')
  }

  // Fallback for complex multi-table layouts: render translated body directly below with identical styling.
  return `${originalHtml}<div style="margin-top:1.25em;padding-top:1em;border-top:1px dashed rgba(120,120,128,0.28);${transStyle}">${transHtml}</div>`
}

const bilingualBodyHtml = computed(() => {
  if (!isSplitTranslationActive.value || !aiTranslation.value?.translatedText) {
    return props.emailBodyHtml
  }
  return buildInterleavedBilingualHtml(props.emailBodyHtml, aiTranslation.value.translatedText)
})

function selectTranslateLanguage(lang: string) {
  translateMenuOpen.value = false
  if (props.selectedEmail?.fromAddress) {
    saveSenderTranslateLang(props.selectedEmail.fromAddress, lang)
    rememberedSenderTranslateLang.value = lang
  }
  void runAiTranslate(lang)
}

function handleExternalTranslateEvent(event: Event) {
  const custom = event as CustomEvent<{ emailId?: string; targetLanguage?: string }>
  const emailId = custom.detail?.emailId
  const targetLanguage = custom.detail?.targetLanguage
  if (!emailId || !targetLanguage) return
  if (props.selectedEmail?.id === emailId) {
    rememberedSenderTranslateLang.value = targetLanguage
    void runAiTranslate(targetLanguage)
  } else {
    pendingExternalTranslate = { emailId, targetLanguage }
  }
}

onMounted(() => {
  window.addEventListener('koi:trigger-translate', handleExternalTranslateEvent)
})

onBeforeUnmount(() => {
  window.removeEventListener('koi:trigger-translate', handleExternalTranslateEvent)
})

const SYSTEM_LABEL_SET = new Set([
  'inbox', 'archive', 'sent', 'drafts', 'trash', 'spam', 'junk', 'starred', 'agent assigned', 'important',
  '收件箱', '归档', '已发送', '草稿箱', '草稿', '已删除', '垃圾邮件', '垃圾箱', '星标', '重要',
])

const SENDER_LANGUAGE_OPTIONS = [
  { value: '', label: '自动识别' },
  { value: '简体中文', label: '简体中文' },
  { value: '繁體中文', label: '繁體中文' },
  { value: 'English', label: 'English' },
  { value: '日本語', label: '日本語' },
  { value: '한국어', label: '한국어' },
  { value: 'Français', label: 'Français' },
  { value: 'Deutsch', label: 'Deutsch' },
  { value: 'Español', label: 'Español' },
]

type QuickRollupRule = {
  id: string
  name: string
  enabled: boolean
  fromContains?: string
  subjectContains?: string
}

const senderPopoverHostRef = ref<HTMLElement | null>(null)
const showSenderPopover = ref(false)
const showSenderLangDropdown = ref(false)
const senderPopoverLoading = ref(false)
const senderPolicySaving = ref(false)
const senderPolicyForm = reactive({
  preferredLanguage: '',
  autoTranslateIncoming: false,
  autoTranslateReply: false,
  autoExtractTasks: false,
  preSendGuard: false,
})
const senderRollupRules = ref<QuickRollupRule[]>([])
const newSenderRollupName = ref('')
const savingSenderRollup = ref(false)

onClickOutside(senderPopoverHostRef, () => {
  showSenderPopover.value = false
  showSenderLangDropdown.value = false
})

watch(() => props.selectedEmail?.id, () => {
  showSenderPopover.value = false
  showSenderLangDropdown.value = false
})

async function toggleSenderPopover() {
  if (!props.selectedEmail?.fromAddress) return
  if (showSenderPopover.value) {
    showSenderPopover.value = false
    showSenderLangDropdown.value = false
    return
  }
  showSenderPopover.value = true
  senderPopoverLoading.value = true
  const fromAddr = props.selectedEmail.fromAddress.toLowerCase()
  try {
    const [policyRes, rollupRes] = await Promise.all([
      $fetch<{
        policies: Record<string, {
          preferredLanguage?: string | null
          autoTranslateIncoming?: boolean
          autoTranslateReply?: boolean
          autoExtractTasks?: boolean
          preSendGuard?: boolean
        }>
      }>('/api/contacts/policy-lookup', {
        method: 'POST',
        body: { emails: [fromAddr] },
      }).catch(() => ({ policies: {} as Record<string, any> })),
      $fetch<{ rules: QuickRollupRule[] }>('/api/rollup-rules').catch(() => ({ rules: [] })),
    ])
    const p = policyRes.policies?.[fromAddr]
    senderPolicyForm.preferredLanguage = p?.preferredLanguage ?? ''
    senderPolicyForm.autoTranslateIncoming = Boolean(p?.autoTranslateIncoming)
    senderPolicyForm.autoTranslateReply = Boolean(p?.autoTranslateReply)
    senderPolicyForm.autoExtractTasks = Boolean(p?.autoExtractTasks)
    senderPolicyForm.preSendGuard = Boolean(p?.preSendGuard)
    senderRollupRules.value = rollupRes.rules || []
  } finally {
    senderPopoverLoading.value = false
  }
}

async function saveSenderPolicy() {
  if (!props.selectedEmail?.fromAddress) return
  senderPolicySaving.value = true
  try {
    await $fetch('/api/contacts/hub/save', {
      method: 'POST',
      body: {
        email: props.selectedEmail.fromAddress,
        displayName: props.selectedEmail.fromName || undefined,
        preferredLanguage: senderPolicyForm.preferredLanguage || null,
        autoTranslateIncoming: senderPolicyForm.autoTranslateIncoming,
        autoTranslateReply: senderPolicyForm.autoTranslateReply,
        autoExtractTasks: senderPolicyForm.autoExtractTasks,
        preSendGuard: senderPolicyForm.preSendGuard,
      },
    })
    showToast('发件人 AI 协作策略已保存', { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error) || '保存策略失败', { type: 'error' })
  } finally {
    senderPolicySaving.value = false
  }
}

function selectSenderLanguage(lang: string) {
  senderPolicyForm.preferredLanguage = lang
  showSenderLangDropdown.value = false
  void saveSenderPolicy()
}

function isSenderInRollupRule(rule: QuickRollupRule): boolean {
  const addr = props.selectedEmail?.fromAddress?.toLowerCase()
  if (!addr) return false
  const tokens = (rule.fromContains || '').split(/[,，]/).map((s) => s.trim().toLowerCase()).filter(Boolean)
  return tokens.includes(addr)
}

async function toggleSenderInRollupRule(rule: QuickRollupRule) {
  const addr = props.selectedEmail?.fromAddress?.toLowerCase()
  if (!addr) return
  savingSenderRollup.value = true
  try {
    const tokens = (rule.fromContains || '').split(/[,，]/).map((s) => s.trim()).filter(Boolean)
    const exists = tokens.some((t) => t.toLowerCase() === addr)
    const nextTokens = exists ? tokens.filter((t) => t.toLowerCase() !== addr) : [...tokens, addr]
    const nextRules = senderRollupRules.value.map((r) =>
      r.id === rule.id ? { ...r, enabled: true, fromContains: nextTokens.join(', ') || undefined } : r,
    )
    const res = await $fetch<{ rules: QuickRollupRule[] }>('/api/rollup-rules', {
      method: 'PUT',
      body: { rules: nextRules },
    })
    senderRollupRules.value = res.rules || nextRules
    window.dispatchEvent(new CustomEvent('koi:rollup-rules-updated'))
    showToast(exists ? `已从「${rule.name}」移出` : `已收纳到「${rule.name}」`, { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error) || '更新聚合规则失败', { type: 'error' })
  } finally {
    savingSenderRollup.value = false
  }
}

async function createAndAddSenderRollupRule() {
  const name = newSenderRollupName.value.trim()
  const addr = props.selectedEmail?.fromAddress?.toLowerCase()
  if (!name || !addr) {
    showToast('请输入新聚合规则名称', { type: 'error' })
    return
  }
  savingSenderRollup.value = true
  try {
    const nextRules: QuickRollupRule[] = [
      ...senderRollupRules.value,
      {
        id: `rollup-${Date.now().toString(36)}`,
        name,
        enabled: true,
        fromContains: addr,
      },
    ]
    const res = await $fetch<{ rules: QuickRollupRule[] }>('/api/rollup-rules', {
      method: 'PUT',
      body: { rules: nextRules },
    })
    senderRollupRules.value = res.rules || nextRules
    newSenderRollupName.value = ''
    window.dispatchEvent(new CustomEvent('koi:rollup-rules-updated'))
    showToast(`已创建规则「${name}」并加入该发件人`, { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error) || '创建聚合规则失败', { type: 'error' })
  } finally {
    savingSenderRollup.value = false
  }
}

function viewAllEmailsFromSender() {
  if (!props.selectedEmail?.fromAddress) return
  showSenderPopover.value = false
  emit('filterBySender', props.selectedEmail.fromAddress)
}

const emailVisibleLabels = computed(() => {
  const raw = props.selectedEmail?.labels ?? []
  return raw.filter((label) => {
    const trimmed = label.trim()
    if (!trimmed) return false
    const lower = trimmed.toLowerCase()
    return !SYSTEM_LABEL_SET.has(lower) && !lower.startsWith('assigned-source:') && !lower.startsWith('folder:')
  })
})

const labelPickerOpen = ref(false)
const labelPickerRef = ref<HTMLElement | null>(null)
const newInlineLabel = ref('')

onClickOutside(labelPickerRef, () => {
  labelPickerOpen.value = false
})

function addAndApplyNewLabel() {
  const name = newInlineLabel.value.trim()
  if (!name) return
  emit('createLabel', { name })
  if (!emailVisibleLabels.value.includes(name)) {
    emit('toggleLabel', name)
  }
  newInlineLabel.value = ''
}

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
const aiSummary = ref<{ summary: string; actionItems: string[]; keyInfo: string[]; capturedCount?: number } | null>(null)
const aiSummaryCollapsed = ref(false)

const aiTranslateLoading = ref(false)
const aiTranslateError = ref('')
const aiTranslation = ref<{ targetLanguage: string; translatedSubject: string; translatedText: string } | null>(null)
const isSplitTranslationActive = computed(() => Boolean((aiTranslation.value && showSavedTranslation.value) || aiTranslateLoading.value || aiTranslateError.value))
const isTranslationHtml = computed(() => Boolean(aiTranslation.value?.translatedText && /<(p|div|h[1-6]|br|ul|ol|li|table|strong|span|a)\b/i.test(aiTranslation.value.translatedText)))
const showSavedTranslation = ref(true)
const autoTranslatedEmailIds = new Set<string>()
const autoExtractedEmailIds = new Set<string>()
const isExtractingTasks = ref(false)
const snoozeMenuOpen = ref(false)
const snoozeMenuRef = ref<HTMLElement | null>(null)
onClickOutside(snoozeMenuRef, () => { snoozeMenuOpen.value = false })

const unsubscribeModalOpen = ref(false)
const unsubscribeBlockSender = ref(true)
const unsubscribeArchiveHistory = ref(true)
const isUnsubscribing = ref(false)
const isBackTranslatingQuickReply = ref(false)

const detailMeta = computed(() => props.selectedEmail as EmailDetail | null)

async function runExtractTasksEvents(auto = false) {
  const email = props.selectedEmail
  if (!email?.id) return
  if (!auto) isExtractingTasks.value = true
  try {
    const res = await $fetch<{ tasks: unknown[]; events: unknown[]; skipped?: boolean }>(`/api/ai/email/${email.id}/extract`, {
      method: 'POST',
      body: { auto },
    })
    if (!res.skipped) {
      const tCount = res.tasks?.length || 0
      if (tCount) notifyTaskChange()
      const eCount = res.events?.length || 0
      if (tCount || eCount) {
        showToast(`已提取 ${tCount} 条待办、${eCount} 条日程到「事项与日程」`, { type: 'success' })
      } else if (!auto) {
        showToast('未在当前邮件中检测到明确的待办或日程')
      }
    }
  } catch (error) {
    if (!auto) showToast(getErrorMessage(error) || '提取失败', { type: 'error' })
  } finally {
    if (!auto) isExtractingTasks.value = false
  }
}

async function applySnoozePreset(preset: '3h' | 'tomorrow' | 'nextWeek' | 'clear') {
  const email = props.selectedEmail
  if (!email?.id) return
  snoozeMenuOpen.value = false
  let target: Date | null = null
  const now = new Date()
  if (preset === '3h') {
    target = new Date(now.getTime() + 3 * 60 * 60 * 1000)
  } else if (preset === 'tomorrow') {
    target = new Date(now)
    target.setDate(target.getDate() + 1)
    target.setHours(9, 0, 0, 0)
  } else if (preset === 'nextWeek') {
    target = new Date(now)
    const daysToMonday = (8 - target.getDay()) % 7 || 7
    target.setDate(target.getDate() + daysToMonday)
    target.setHours(9, 0, 0, 0)
  }
  try {
    await $fetch(`/api/emails/${email.id}/snooze`, {
      method: 'POST',
      body: { snoozedUntil: target ? target.toISOString() : null },
    })
    showToast(target ? '已设置稍后提醒，到点将浮现至「此刻」' : '已取消稍后提醒', { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error) || '设置提醒失败', { type: 'error' })
  }
}

async function executeUnsubscribe() {
  const email = detailMeta.value
  if (!email?.id) return
  isUnsubscribing.value = true
  try {
    const res = await $fetch<{ ok: boolean; unsubscribedRemotely: boolean; unsubscribeUrl?: string | null; archivedCount: number }>(`/api/emails/${email.id}/unsubscribe`, {
      method: 'POST',
      body: {
        url: email.unsubscribeUrl,
        blockSender: unsubscribeBlockSender.value,
        archiveHistory: unsubscribeArchiveHistory.value,
      },
    })
    unsubscribeModalOpen.value = false
    if (!res.unsubscribedRemotely && res.unsubscribeUrl) {
      window.open(res.unsubscribeUrl, '_blank', 'noopener,noreferrer')
    }
    const parts = [res.unsubscribedRemotely ? '已发送退订请求' : '已打开退订链接']
    if (unsubscribeBlockSender.value) parts.push('已屏蔽发件人')
    if (res.archivedCount > 0) parts.push(`已归档 ${res.archivedCount} 封历史邮件`)
    showToast(parts.join(' · '), { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error) || '退订失败', { type: 'error' })
  } finally {
    isUnsubscribing.value = false
  }
}

async function backTranslateQuickReply() {
  const lang = detailMeta.value?.contactPolicy?.preferredLanguage || 'English'
  if (!quickReplyText.value.trim()) {
    showToast('请先输入回复内容', { type: 'error' })
    return
  }
  isBackTranslatingQuickReply.value = true
  try {
    const res = await $fetch<{ result: { translatedText: string; targetLanguage: string } }>('/api/ai/translate-reply', {
      method: 'POST',
      body: { text: quickReplyText.value.trim(), targetLanguage: lang },
    })
    quickReplyText.value = res.result.translatedText
    showToast(`已回译为 ${res.result.targetLanguage}`, { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error) || '回译失败', { type: 'error' })
  } finally {
    isBackTranslatingQuickReply.value = false
  }
}

// OTP Verification Code Extraction for Detail View
const detectedOtpCode = computed(() => {
  const email = props.selectedEmail as EmailDetail | null
  if (!email) return null
  const combined = `${email.subject || ''}\n${email.bodyText || email.snippet || ''}`
  if (!/(验证码|动态码|校验码|安全码|登录码|确认码|一次性密码|verification\s*code|security\s*code|login\s*code|one[- ]time|passcode|\botp\b)/i.test(combined)) {
    return null
  }
  const nearKeyword = combined.match(/(?:验证码|动态码|校验码|安全码|登录码|确认码|verification\s*code|security\s*code|login\s*code|passcode|otp)[^\w\u4e00-\u9fa5]{0,12}(?:is|为|是|:|：)?\s*([0-9]{4,8}|[A-Z0-9]{6})\b/i)
  if (nearKeyword?.[1]) {
    const candidate = nearKeyword[1].trim()
    if (!/^(19|20)\d{2}$/.test(candidate)) return candidate
  }
  const standaloneDigits = combined.match(/(?<![\d-])\b(\d{4,8})\b(?![\d-])/g) || []
  for (const digits of standaloneDigits) {
    if (/^(19|20)\d{2}$/.test(digits)) continue
    return digits
  }
  return null
})
const otpCopied = ref(false)

async function copyDetectedOtp(deleteAfter = false) {
  if (!detectedOtpCode.value) return
  const code = detectedOtpCode.value
  try {
    await navigator.clipboard.writeText(code)
    otpCopied.value = true
    setTimeout(() => { otpCopied.value = false }, 1800)
    if (deleteAfter) {
      showToast(`已复制验证码 ${code}`, { type: 'success' })
      emit('delete')
    } else {
      showToast(`已复制验证码 ${code}`, { type: 'success' })
    }
  } catch {
    showToast('复制失败，请检查剪贴板权限', { type: 'error' })
  }
}

// Draggable Floating Cards State (Summary & Translation)
const summaryPos = reactive({ x: 0, y: 0 })
const translatePos = reactive({ x: 0, y: 0 })

function startFloatDrag(target: 'summary' | 'translate', event: PointerEvent) {
  if ((event.target as HTMLElement | null)?.closest('button')) return
  const pos = target === 'summary' ? summaryPos : translatePos
  const startClientX = event.clientX
  const startClientY = event.clientY
  const startX = pos.x
  const startY = pos.y
  const rawZoom = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--koi-font-scale')) || 1

  const onMove = (e: PointerEvent) => {
    pos.x = startX + (e.clientX - startClientX) / rawZoom
    pos.y = startY + (e.clientY - startClientY) / rawZoom
  }
  const onUp = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
}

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

watch(
  () => props.selectedEmail,
  (email, prev) => {
    const emailChanged = email?.id !== prev?.id
    if (emailChanged) {
      aiSummary.value = null
      aiSummaryError.value = ''
      aiSummaryCollapsed.value = false
      aiTranslateError.value = ''
      aiReplyError.value = ''
      showSavedTranslation.value = true
      summaryPos.x = 0
      summaryPos.y = 0
      translatePos.x = 0
      translatePos.y = 0
      otpCopied.value = false
    }

    if (!email) {
      aiTranslation.value = null
      return
    }

    const detail = email as EmailDetail
    if (detail.translatedText) {
      aiTranslation.value = {
        targetLanguage: detail.translatedLang || '简体中文',
        translatedSubject: detail.translatedSubject || detail.subject,
        translatedText: detail.translatedText,
      }
      return
    }

    if (emailChanged) {
      aiTranslation.value = null
    }

    if (pendingExternalTranslate && pendingExternalTranslate.emailId === detail.id) {
      const { targetLanguage } = pendingExternalTranslate
      pendingExternalTranslate = null
      rememberedSenderTranslateLang.value = targetLanguage
      void runAiTranslate(targetLanguage)
      return
    }

    const rememberedForSender = readSenderTranslateLang(detail.fromAddress)
    const targetAutoLang = detail.autoTranslateLang
      || (detail.contactPolicy?.autoTranslateIncoming ? (rememberedForSender || detail.defaultTranslateLang || '简体中文') : null)
    if (targetAutoLang && !autoTranslatedEmailIds.has(detail.id) && !aiTranslateLoading.value) {
      autoTranslatedEmailIds.add(detail.id)
      void runAiTranslate(targetAutoLang)
    }
    if (detail.contactPolicy?.autoExtractTasks && !autoExtractedEmailIds.has(detail.id)) {
      const ageMs = Date.now() - new Date(detail.date).getTime()
      if (ageMs <= 7 * 24 * 60 * 60 * 1000) {
        autoExtractedEmailIds.add(detail.id)
        void runExtractTasksEvents(true)
      }
    }
  },
  { immediate: true },
)

async function runAiSummarize() {
  if (!props.selectedEmail?.id) return
  aiSummaryLoading.value = true
  aiSummaryError.value = ''
  aiSummaryCollapsed.value = false
  try {
    const res = await $fetch<{ result: { summary: string; actionItems: string[]; keyInfo: string[]; capturedCount?: number } }>(
      `/api/ai/email/${props.selectedEmail.id}/summarize`,
      { method: 'POST' },
    )
    aiSummary.value = res.result
    if (res.result.capturedCount) notifyTaskChange()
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
  showSavedTranslation.value = true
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
  <main class="koi-sheet relative flex h-full min-h-0 flex-1 flex-col overflow-hidden lg:rounded-2xl">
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
              <Mail v-if="props.selectedEmail?.isRead" class="size-4" />
              <MailOpen v-else class="size-4" />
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
          class="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground disabled:opacity-40 dark:hover:bg-white/[0.06]"
          title="AI 总结邮件"
          :disabled="!props.selectedEmail || aiSummaryLoading"
          @click="runAiSummarize"
        >
          <Loader2 v-if="aiSummaryLoading" class="size-3.5 shrink-0 animate-spin" />
          <Sparkles v-else class="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span class="hidden sm:inline">AI 总结</span>
        </button>
        <div ref="translateMenuRef" class="relative shrink-0">
          <button
            type="button"
            class="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground disabled:opacity-40 dark:hover:bg-white/[0.06]"
            :class="translateMenuOpen || aiTranslation ? 'bg-black/[0.05] text-foreground dark:bg-white/[0.08]' : ''"
            :disabled="!props.selectedEmail || aiTranslateLoading"
            @click="translateMenuOpen = !translateMenuOpen"
          >
            <Loader2 v-if="aiTranslateLoading" class="size-3.5 shrink-0 animate-spin" />
            <Languages v-else class="size-3.5 shrink-0" />
            <span class="hidden sm:inline">翻译</span>
            <ChevronDown class="size-3 shrink-0 opacity-70" />
          </button>

          <div
            v-if="translateMenuOpen"
            class="absolute right-0 top-full z-40 mt-1.5 w-48 rounded-xl border border-border bg-[var(--koi-sheet)] p-1.5 shadow-[var(--koi-shadow-float)]"
          >
            <div class="px-2 py-1 text-[10.5px] text-muted-foreground">
              选择目标语言（记住此发件人）
            </div>
            <button
              v-for="lang in TRANSLATE_LANG_OPTIONS"
              :key="lang"
              type="button"
              class="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-black/[0.045] dark:hover:bg-white/[0.06]"
              :class="rememberedSenderTranslateLang === lang ? 'bg-black/[0.04] font-medium text-foreground dark:bg-white/[0.07]' : 'text-foreground/90'"
              @click="selectTranslateLanguage(lang)"
            >
              <span>{{ lang }}</span>
              <span v-if="rememberedSenderTranslateLang === lang" class="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                默认
                <Check class="size-3 text-foreground" />
              </span>
            </button>
            <button
              v-if="aiTranslation"
              type="button"
              class="mt-1 flex w-full items-center justify-between border-t border-border/60 px-2 pt-1.5 pb-1 text-left text-[11.5px] text-muted-foreground hover:text-foreground"
              @click="showSavedTranslation = false; aiTranslateError = ''; translateMenuOpen = false"
            >
              <span>关闭双语对照</span>
              <X class="size-3" />
            </button>
          </div>
        </div>

        <AppTooltip content="提取待办与日程">
          <button
            type="button"
            class="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground disabled:opacity-40 dark:hover:bg-white/[0.06]"
            :disabled="!props.selectedEmail || isExtractingTasks"
            @click="runExtractTasksEvents(false)"
          >
            <Loader2 v-if="isExtractingTasks" class="size-3.5 shrink-0 animate-spin" />
            <CalendarPlus v-else class="size-3.5 shrink-0" />
            <span class="hidden md:inline">提取事项</span>
          </button>
        </AppTooltip>

        <div ref="snoozeMenuRef" class="relative shrink-0">
          <AppTooltip content="稍后提醒">
            <button
              type="button"
              class="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground disabled:opacity-40 dark:hover:bg-white/[0.06]"
              :disabled="!props.selectedEmail"
              @click="snoozeMenuOpen = !snoozeMenuOpen"
            >
              <Clock class="size-3.5 shrink-0" />
              <span class="hidden xl:inline">稍后</span>
            </button>
          </AppTooltip>
          <div
            v-if="snoozeMenuOpen"
            class="absolute left-0 top-full z-30 mt-1 w-40 rounded-xl border border-border/80 bg-popover p-1 text-xs text-popover-foreground shadow-[0_12px_32px_rgba(24,24,27,0.16)]"
          >
            <button type="button" class="flex w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-accent" @click="applySnoozePreset('3h')">3 小时后</button>
            <button type="button" class="flex w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-accent" @click="applySnoozePreset('tomorrow')">明天上午 9:00</button>
            <button type="button" class="flex w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-accent" @click="applySnoozePreset('nextWeek')">下周一 9:00</button>
            <button v-if="detailMeta?.snoozedUntil" type="button" class="flex w-full rounded-lg px-2.5 py-1.5 text-left text-destructive hover:bg-red-500/10" @click="applySnoozePreset('clear')">取消稍后提醒</button>
          </div>
        </div>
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

    <!-- Floating AI Summary Card (Draggable, Out of Document Flow) -->
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="-translate-y-2 opacity-0 scale-95"
      enter-to-class="translate-y-0 opacity-100 scale-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="translate-y-0 opacity-100 scale-100"
      leave-to-class="-translate-y-2 opacity-0 scale-95"
    >
      <div
        v-if="aiSummary || aiSummaryError"
        class="pointer-events-auto absolute right-3 top-[60px] z-30 max-w-[calc(100%-1.5rem)] lg:right-5"
        :style="{ transform: `translate3d(${summaryPos.x}px, ${summaryPos.y}px, 0)` }"
      >
        <button
          v-if="aiSummaryCollapsed"
          type="button"
          class="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-[var(--koi-sheet)]/95 px-3 py-1.5 text-xs font-medium text-amber-800 shadow-[0_8px_24px_rgba(24,24,27,0.14)] backdrop-blur-md transition-colors hover:bg-amber-500/10 dark:text-amber-200"
          @click="aiSummaryCollapsed = false"
        >
          <Sparkles class="size-3.5" />
          <span>查看 AI 摘要</span>
        </button>

        <div
          v-else
          class="w-[min(380px,calc(100vw-1.5rem))] max-h-[60vh] overflow-y-auto rounded-2xl border border-amber-500/25 bg-[var(--koi-sheet)]/95 p-3.5 text-xs shadow-[0_14px_36px_rgba(24,24,27,0.16)] backdrop-blur-md"
        >
          <div
            class="flex cursor-grab items-center justify-between gap-2 select-none active:cursor-grabbing"
            @pointerdown="startFloatDrag('summary', $event)"
          >
            <div class="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-200">
              <GripHorizontal class="size-3.5 shrink-0 opacity-50" />
              <Sparkles class="size-3.5 shrink-0" />
              <span>AI 邮件总结</span>
            </div>
            <div class="flex items-center gap-1">
              <button
                v-if="aiSummary"
                type="button"
                class="rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]"
                @click="aiSummaryCollapsed = true"
              >
                收起
              </button>
              <button
                type="button"
                class="rounded-md p-0.5 text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]"
                aria-label="关闭总结"
                @click="aiSummary = null; aiSummaryError = ''; aiSummaryCollapsed = false"
              >
                <X class="size-3.5" />
              </button>
            </div>
          </div>
          <div v-if="aiSummaryError" class="mt-2 text-destructive">{{ aiSummaryError }}</div>
          <div v-else-if="aiSummary" class="mt-2.5 grid gap-2.5 text-foreground/90">
            <p class="leading-relaxed">{{ aiSummary.summary }}</p>
            <div v-if="aiSummary.actionItems.length" class="rounded-xl bg-amber-500/[0.07] p-2.5">
              <div class="font-medium text-foreground">待办事项 <span v-if="aiSummary.capturedCount" class="text-xs text-muted-foreground">已保存 {{ aiSummary.capturedCount }} 条到邮件待办</span></div>
              <ul class="mt-1 grid gap-1 text-muted-foreground">
                <li v-for="(item, idx) in aiSummary.actionItems" :key="idx">· {{ item }}</li>
              </ul>
            </div>
            <div v-if="aiSummary.keyInfo.length" class="flex flex-wrap gap-1.5">
              <span v-for="(info, idx) in aiSummary.keyInfo" :key="idx" class="rounded-md border border-border/70 bg-[var(--koi-sheet-subtle)] px-2 py-0.5 text-[11px] text-foreground">
                {{ info }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </Transition>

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
            : 'border-border bg-[var(--koi-sheet)] text-muted-foreground'"
        >
          <ChevronUp class="size-3.5" />
          {{ swipeDistance >= SWIPE_THRESHOLD ? '松手切换到上一封' : '继续下拉切换上一封' }}
        </span>
      </div>

      <ScrollArea class="min-h-0 flex-1">
        <div
          v-if="props.selectedEmail"
          class="mx-auto max-w-[700px] px-5 pt-6 transition-[max-width,padding] duration-200 lg:px-8 lg:pt-9"
          :class="[
            replyExpanded ? 'pb-6 lg:pb-[260px]' : 'pb-10 lg:pb-28',
          ]"
        >
          <h1 class="font-puhuiti text-balance text-[20px] font-semibold leading-snug tracking-tight text-foreground lg:text-[22px]" :class="isSplitTranslationActive && aiTranslation?.translatedSubject ? 'mb-1.5' : 'mb-5'">
          {{ props.selectedEmail.subject || '(无主题)' }}
        </h1>
        <p
          v-if="isSplitTranslationActive && aiTranslation?.translatedSubject"
          class="font-puhuiti mb-5 text-balance text-[16px] font-medium leading-snug text-foreground/75 lg:text-[17px]"
        >
          {{ aiTranslation.translatedSubject }}
        </p>

        <!-- Clean Sender Metadata Row -->
        <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div ref="senderPopoverHostRef" class="relative flex min-w-0 items-center">
            <button
              type="button"
              class="-ml-1.5 flex min-w-0 items-center gap-3 rounded-xl px-1.5 py-1 text-left transition-colors hover:bg-black/[0.045] dark:hover:bg-white/[0.06]"
              @click="toggleSenderPopover"
            >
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
            </button>

            <!-- Sender Quick Action & AI Policy Popover -->
            <div
              v-if="showSenderPopover"
              class="absolute left-0 top-full z-40 mt-2 w-[330px] max-w-[88vw] rounded-2xl border border-border bg-[var(--koi-sheet)] p-3.5 shadow-[var(--koi-shadow-float)]"
              @click.stop
            >
              <div class="flex items-start justify-between gap-2 border-b border-border/65 pb-2.5">
                <div class="min-w-0">
                  <div class="truncate text-[13px] font-semibold text-foreground">
                    {{ props.selectedEmail.fromName || props.selectedEmail.fromAddress }}
                  </div>
                  <div class="truncate text-[11px] text-muted-foreground">
                    {{ props.selectedEmail.fromAddress }}
                  </div>
                </div>
                <button
                  type="button"
                  class="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-border/75 bg-[var(--koi-sheet-subtle)] px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
                  @click="viewAllEmailsFromSender"
                >
                  <Search class="size-3" />
                  <span>查看 TA 的邮件</span>
                </button>
              </div>

              <div v-if="senderPopoverLoading" class="flex items-center justify-center py-6 text-xs text-muted-foreground">
                <Loader2 class="mr-1.5 size-3.5 animate-spin" />
                正在加载联系人策略...
              </div>

              <div v-else class="mt-3 space-y-3">
                <!-- Preferred Language Dropdown -->
                <div class="relative">
                  <div class="mb-1 text-[11px] font-medium text-muted-foreground">客户常用语言</div>
                  <button
                    type="button"
                    class="flex h-8 w-full items-center justify-between rounded-lg border border-border/75 bg-[var(--koi-sheet-subtle)] px-2.5 text-xs text-foreground"
                    @click="showSenderLangDropdown = !showSenderLangDropdown"
                  >
                    <span class="truncate">{{ SENDER_LANGUAGE_OPTIONS.find((o) => o.value === senderPolicyForm.preferredLanguage)?.label || senderPolicyForm.preferredLanguage || '自动识别' }}</span>
                    <ChevronDown class="size-3.5 text-muted-foreground" />
                  </button>
                  <div
                    v-if="showSenderLangDropdown"
                    class="absolute left-0 top-full z-50 mt-1 max-h-44 w-full overflow-y-auto rounded-xl border border-border bg-[var(--koi-sheet)] p-1 shadow-[var(--koi-shadow-float)]"
                  >
                    <button
                      v-for="opt in SENDER_LANGUAGE_OPTIONS"
                      :key="opt.value || '__auto'"
                      type="button"
                      class="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs hover:bg-black/[0.045] dark:hover:bg-white/[0.06]"
                      @click="selectSenderLanguage(opt.value)"
                    >
                      <span>{{ opt.label }}</span>
                      <Check v-if="senderPolicyForm.preferredLanguage === opt.value" class="size-3" />
                    </button>
                  </div>
                </div>

                <!-- AI Automation Switches -->
                <div class="space-y-1.5">
                  <div class="text-[11px] font-medium text-muted-foreground">AI 协作策略</div>
                  <div class="grid grid-cols-2 gap-1.5">
                    <label class="flex cursor-pointer items-center justify-between gap-1.5 rounded-lg border border-border/60 bg-[var(--koi-sheet-subtle)] px-2 py-1.5 text-[11.5px]">
                      <span class="truncate">自动翻译</span>
                      <input v-model="senderPolicyForm.autoTranslateIncoming" type="checkbox" class="size-3.5 accent-zinc-900 dark:accent-zinc-100" :disabled="senderPolicySaving" @change="saveSenderPolicy">
                    </label>
                    <label class="flex cursor-pointer items-center justify-between gap-1.5 rounded-lg border border-border/60 bg-[var(--koi-sheet-subtle)] px-2 py-1.5 text-[11.5px]">
                      <span class="truncate">回复回译</span>
                      <input v-model="senderPolicyForm.autoTranslateReply" type="checkbox" class="size-3.5 accent-zinc-900 dark:accent-zinc-100" :disabled="senderPolicySaving" @change="saveSenderPolicy">
                    </label>
                    <label class="flex cursor-pointer items-center justify-between gap-1.5 rounded-lg border border-border/60 bg-[var(--koi-sheet-subtle)] px-2 py-1.5 text-[11.5px]">
                      <span class="truncate">提取事项</span>
                      <input v-model="senderPolicyForm.autoExtractTasks" type="checkbox" class="size-3.5 accent-zinc-900 dark:accent-zinc-100" :disabled="senderPolicySaving" @change="saveSenderPolicy">
                    </label>
                    <label class="flex cursor-pointer items-center justify-between gap-1.5 rounded-lg border border-border/60 bg-[var(--koi-sheet-subtle)] px-2 py-1.5 text-[11.5px]">
                      <span class="truncate">发前检查</span>
                      <input v-model="senderPolicyForm.preSendGuard" type="checkbox" class="size-3.5 accent-zinc-900 dark:accent-zinc-100" :disabled="senderPolicySaving" @change="saveSenderPolicy">
                    </label>
                  </div>
                </div>

                <!-- Add to Rollup Rule -->
                <div class="border-t border-border/65 pt-2.5">
                  <div class="mb-1.5 flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                    <Layers class="size-3" />
                    <span>收纳到低密度聚合规则</span>
                    <AppTooltip content="将该发件人的邮件自动折叠为一个时间线分组卡片，点击可展开或一键已读，不干扰重要邮件。">
                      <span class="inline-flex cursor-help items-center text-muted-foreground/75 transition-colors hover:text-foreground">
                        <HelpCircle class="size-3" />
                      </span>
                    </AppTooltip>
                  </div>
                  <div v-if="senderRollupRules.length" class="mb-2 flex flex-wrap gap-1.5">
                    <button
                      v-for="rule in senderRollupRules"
                      :key="rule.id"
                      type="button"
                      class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors"
                      :class="isSenderInRollupRule(rule) ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900' : 'border-border/75 bg-[var(--koi-sheet-subtle)] text-foreground hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'"
                      :disabled="savingSenderRollup"
                      @click="toggleSenderInRollupRule(rule)"
                    >
                      <Check v-if="isSenderInRollupRule(rule)" class="size-2.5" />
                      <span>{{ rule.name }}</span>
                    </button>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <input
                      v-model="newSenderRollupName"
                      type="text"
                      placeholder="新建规则名并加入..."
                      class="h-7 min-w-0 flex-1 rounded-lg border border-border/75 bg-[var(--koi-sheet-subtle)] px-2 text-[11.5px] text-foreground outline-none focus:border-foreground/40"
                      @keydown.enter.prevent="createAndAddSenderRollupRule"
                    >
                    <button
                      type="button"
                      class="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-zinc-900 px-2 text-[11px] font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                      :disabled="savingSenderRollup || !newSenderRollupName.trim()"
                      @click="createAndAddSenderRollupRule"
                    >
                      <Plus class="size-3" />
                      <span>创建</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div class="shrink-0 text-xs tabular-nums text-muted-foreground">
            {{ formatEmailDate(props.selectedEmail.date) }}
          </div>
        </div>

        <!-- Email Labels Bar -->
        <div class="mb-5 flex flex-wrap items-center gap-1.5">
          <span
            v-for="labelName in emailVisibleLabels"
            :key="labelName"
            class="inline-flex items-center gap-1 rounded-full border border-border/75 bg-[var(--koi-sheet-subtle)] px-2.5 py-0.5 text-[11.5px] text-foreground"
          >
            <Tag class="size-3 text-muted-foreground" />
            <span>{{ labelName }}</span>
            <button
              type="button"
              class="ml-0.5 rounded-full text-muted-foreground transition-colors hover:text-foreground"
              aria-label="移除标签"
              @click="emit('toggleLabel', labelName)"
            >
              <X class="size-3" />
            </button>
          </span>

          <div ref="labelPickerRef" class="relative">
            <button
              type="button"
              class="inline-flex h-6 items-center gap-1 rounded-full border border-dashed border-border/80 px-2.5 text-[11.5px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
              @click="labelPickerOpen = !labelPickerOpen"
            >
              <Plus class="size-3" />
              <span>标签</span>
            </button>

            <div
              v-if="labelPickerOpen"
              class="absolute left-0 top-full z-30 mt-1.5 w-56 rounded-xl border border-border/80 bg-popover p-2 text-popover-foreground shadow-[0_12px_32px_rgba(24,24,27,0.16)]"
            >
              <form class="mb-1.5 flex items-center gap-1" @submit.prevent="addAndApplyNewLabel">
                <input
                  v-model="newInlineLabel"
                  type="text"
                  maxlength="32"
                  class="h-7 min-w-0 flex-1 rounded-lg border border-border/80 bg-[var(--koi-sheet)] px-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-foreground/30 focus:outline-none"
                  placeholder="新建并打上标签..."
                >
                <button
                  type="submit"
                  class="inline-flex h-7 shrink-0 items-center rounded-lg bg-primary px-2 text-[11px] font-medium text-primary-foreground"
                >
                  添加
                </button>
              </form>

              <div v-if="props.userLabels?.length" class="max-h-48 overflow-y-auto">
                <button
                  v-for="label in props.userLabels"
                  :key="label.name"
                  type="button"
                  class="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-accent hover:text-accent-foreground"
                  @click="emit('toggleLabel', label.name)"
                >
                  <span class="inline-flex min-w-0 items-center gap-2">
                    <Tag class="size-3.5 shrink-0 text-muted-foreground" :style="label.color ? { color: label.color } : undefined" />
                    <span class="truncate">{{ label.name }}</span>
                  </span>
                  <Check v-if="emailVisibleLabels.includes(label.name)" class="size-3.5 shrink-0 text-foreground" />
                </button>
              </div>
              <div v-else class="px-2 py-1.5 text-[11px] text-muted-foreground">
                输入标签名称后按回车创建
              </div>
            </div>
          </div>
        </div>

        <!-- OTP Verification Code Quick-Copy Banner -->
        <div
          v-if="detectedOtpCode"
          class="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] px-3.5 py-2.5"
        >
          <div class="flex items-center gap-2.5">
            <KeyRound class="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span class="text-xs text-muted-foreground">检测到验证码</span>
            <span class="font-mono text-lg font-bold tracking-[0.16em] text-foreground select-all">
              {{ detectedOtpCode }}
            </span>
          </div>
          <div class="flex items-center gap-1.5">
            <button
              type="button"
              class="inline-flex h-7 items-center gap-1 rounded-lg bg-primary px-2.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
              @click="copyDetectedOtp(false)"
            >
              <Check v-if="otpCopied" class="size-3.5" />
              <Copy v-else class="size-3.5" />
              <span>{{ otpCopied ? '已复制' : '快速复制' }}</span>
            </button>
            <button
              type="button"
              class="inline-flex h-7 items-center gap-1 rounded-lg border border-border/80 bg-[var(--koi-sheet)] px-2 text-xs text-muted-foreground transition-colors hover:text-destructive"
              @click="copyDetectedOtp(true)"
            >
              <Trash2 class="size-3.5" />
              <span class="hidden sm:inline">复制并删除</span>
            </button>
          </div>
        </div>

        <!-- Security Warnings (Phishing / Spoof Detection) -->
        <div
          v-for="(warn, idx) in (detailMeta?.securityWarnings || [])"
          :key="idx"
          class="mb-4 flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs"
          :class="warn.level === 'danger'
            ? 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300'
            : 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200'"
        >
          <ShieldAlert class="mt-0.5 size-4 shrink-0" />
          <div class="min-w-0">
            <div class="font-semibold">{{ warn.title }}</div>
            <div class="mt-0.5 opacity-90">{{ warn.detail }}</div>
          </div>
        </div>

        <!-- Privacy / Tracker Blocker & One-Click Unsubscribe Strip -->
        <div
          v-if="(detailMeta?.trackerCount && detailMeta.trackerCount > 0) || detailMeta?.unsubscribeUrl"
          class="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-border/60 bg-[var(--koi-sheet-subtle)] px-3.5 py-2 text-xs text-muted-foreground"
        >
          <span v-if="detailMeta?.trackerCount && detailMeta.trackerCount > 0" class="inline-flex items-center gap-1.5">
            <ShieldAlert class="size-3.5 text-emerald-600 dark:text-emerald-400" />
            已拦截 {{ detailMeta.trackerCount }} 个疑似已读追踪像素
          </span>
          <span v-else class="inline-flex items-center gap-1.5">
            <BellOff class="size-3.5" />
            检测到订阅/营销邮件退订入口
          </span>
          <button
            v-if="detailMeta?.unsubscribeUrl"
            type="button"
            class="font-medium text-foreground hover:underline"
            @click="unsubscribeModalOpen = true"
          >
            一键退订
          </button>
        </div>

        <!-- Quiet Remote Image Privacy Banner -->
        <div
          v-if="props.hasRemoteImages && !props.loadsRemoteImages"
          class="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-[var(--koi-sheet-subtle)] px-3.5 py-2.5 text-xs text-muted-foreground"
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

        <!-- Collapsed Saved Translation Re-open Strip -->
        <div
          v-if="aiTranslation && !showSavedTranslation && !aiTranslateLoading"
          class="mb-4 flex items-center justify-between gap-2 rounded-xl border border-border/65 bg-[var(--koi-sheet-subtle)] px-3.5 py-2 text-xs text-muted-foreground"
        >
          <span class="inline-flex items-center gap-1.5">
            <Languages class="size-3.5 text-foreground/80" />
            <span>已保存 AI 译文（{{ aiTranslation.targetLanguage }}）</span>
          </span>
          <button
            type="button"
            class="font-medium text-foreground hover:underline"
            @click="showSavedTranslation = true"
          >
            展开双语对照
          </button>
        </div>

        <!-- Paragraph-by-Paragraph Bilingual Translation Bar -->
        <div
          v-if="isSplitTranslationActive"
          class="mb-4 flex items-center justify-between gap-2 rounded-xl border border-border/65 bg-[var(--koi-sheet-subtle)] px-3.5 py-2 text-xs"
        >
          <div class="flex min-w-0 items-center gap-1.5 font-medium text-foreground">
            <Languages class="size-3.5 shrink-0 text-muted-foreground" />
            <span class="truncate">段落双语对照（{{ aiTranslation?.targetLanguage || rememberedSenderTranslateLang || '简体中文' }}）</span>
            <span v-if="aiTranslation" class="shrink-0 whitespace-nowrap rounded bg-black/[0.06] px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground dark:bg-white/[0.1]">已记忆</span>
          </div>
          <button
            type="button"
            class="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
            @click="showSavedTranslation = false; aiTranslateError = ''"
          >
            <X class="size-3 shrink-0" />
            <span>收起译文</span>
          </button>
        </div>

        <div v-if="isSplitTranslationActive && aiTranslateLoading" class="mb-4 flex items-center gap-2 rounded-xl border border-border/60 bg-[var(--koi-sheet-subtle)]/60 px-3.5 py-3 text-xs text-muted-foreground">
          <Loader2 class="size-3.5 shrink-0 animate-spin" />
          <span>正在生成段落对照译文，请稍候...</span>
        </div>
        <div v-else-if="isSplitTranslationActive && aiTranslateError" class="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
          {{ aiTranslateError }}
        </div>

        <!-- Unified Email Body (Single-column original OR paragraph-interleaved bilingual with identical typography) -->
        <div class="min-w-0">
          <MailBody :html="bilingualBodyHtml" />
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
              class="group flex max-w-full items-center gap-2.5 rounded-[11px] border border-border/70 bg-[var(--koi-sheet-subtle)] py-2 pl-2.5 pr-3 transition-all hover:border-border hover:bg-[var(--koi-sheet)] hover:shadow-sm"
            >
              <span class="flex size-7 shrink-0 items-center justify-center rounded-md border border-border/60 bg-[var(--koi-sheet)] text-[9.5px] font-bold text-muted-foreground">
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
                  <span v-if="attachmentPreviewLabel(attachment)" :title="attachment.previewError || undefined"> · {{ attachmentPreviewLabel(attachment) }}</span>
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
          class="koi-inset-group mt-7 grid gap-3.5 rounded-xl p-4"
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
              <select v-model="ticketStatus" class="h-8 rounded-lg border border-border bg-[var(--koi-sheet)] px-2 text-xs text-foreground">
                <option v-for="option in ticketStatusOptions" :key="option.value" :value="option.value">
                  {{ option.label }}
                </option>
              </select>
            </label>
            <label class="grid gap-1 text-xs text-muted-foreground">
              处理人
              <Input v-model="ticketAssignee" class="h-8 rounded-lg bg-[var(--koi-sheet)] text-xs" maxlength="120" placeholder="姓名或邮箱" />
            </label>
            <label class="grid gap-1 text-xs text-muted-foreground">
              SLA 截止时间
              <Input v-model="ticketSlaAt" class="h-8 rounded-lg bg-[var(--koi-sheet)] text-xs" type="datetime-local" />
            </label>
          </div>

          <textarea
            v-model="ticketNote"
            class="min-h-16 rounded-lg border border-border bg-[var(--koi-sheet)] px-3 py-2 text-xs text-foreground outline-none focus:border-foreground"
            maxlength="4000"
            placeholder="记录处理进展或下一步动作..."
          />

          <Input
            v-if="ticketStatus === 'closed'"
            v-model="ticketClosedReason"
            class="h-8 rounded-lg bg-[var(--koi-sheet)] text-xs"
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
            : 'border-border bg-[var(--koi-sheet)] text-muted-foreground'"
        >
          <ChevronDown class="size-3.5" />
          {{ swipeDistance >= SWIPE_THRESHOLD ? '松手切换到下一封' : '继续上拉切换下一封' }}
        </span>
      </div>
    </div>

    <!-- Mobile Bottom Action Bar (All key actions within thumb reach) -->
    <div
      v-if="props.selectedEmail && !replyExpanded"
      class="flex shrink-0 items-center justify-between gap-1 border-t border-border/70 bg-[var(--koi-sheet)] px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-2 lg:hidden"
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
          <Mail v-if="props.selectedEmail?.isRead" class="size-[18px]" />
          <MailOpen v-else class="size-[18px]" />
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
        class="pointer-events-auto w-full overflow-hidden transition-[height] duration-150 lg:koi-glass-pill lg:max-w-[680px] lg:rounded-[14px]"
        :class="replyExpanded
          ? [
              'flex flex-col rounded-t-2xl border-t border-border bg-[var(--koi-sheet)] shadow-[0_-8px_24px_-8px_rgba(0,0,0,0.12)] pb-[env(safe-area-inset-bottom)] lg:block lg:h-auto lg:rounded-[14px] lg:border lg:pb-0',
              isKeyboardOpen ? 'h-[196px]' : 'h-[42dvh]',
            ]
          : 'koi-glass-pill rounded-[14px]'"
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
              class="h-7 rounded-full border border-border/80 bg-[var(--koi-sheet)] px-2.5 text-xs text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
              @click="expandQuickReply('收到，正在处理，稍后回复你。')"
            >
              收到，正在处理
            </button>
            <button
              type="button"
              class="h-7 rounded-full border border-border/80 bg-[var(--koi-sheet)] px-2.5 text-xs text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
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
                class="rounded-md border border-border/80 bg-[var(--koi-sheet-subtle)] px-2 py-0.5 text-[11px] font-medium text-foreground"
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
              class="shrink-0 whitespace-nowrap rounded-full border border-border/70 bg-[var(--koi-sheet-subtle)] px-2.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground disabled:opacity-40"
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
                v-if="detailMeta?.contactPolicy?.autoTranslateReply && detailMeta?.contactPolicy?.preferredLanguage"
                type="button"
                class="inline-flex h-8 items-center gap-1 rounded-lg border border-border/80 bg-[var(--koi-sheet)] px-2.5 text-xs text-foreground transition-colors hover:bg-black/[0.04] disabled:opacity-50 dark:hover:bg-white/[0.06]"
                :disabled="!quickReplyText.trim() || isBackTranslatingQuickReply"
                @click="backTranslateQuickReply"
              >
                <Loader2 v-if="isBackTranslatingQuickReply" class="size-3.5 animate-spin" />
                <Languages v-else class="size-3.5" />
                <span>回译为 {{ detailMeta.contactPolicy.preferredLanguage }}</span>
              </button>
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

    <!-- One-Click Unsubscribe Modal -->
    <Dialog v-model:open="unsubscribeModalOpen">
      <DialogContent class="max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle class="text-base">一键退订此邮件</DialogTitle>
          <DialogDescription>将向退订接口发送请求（或打开退订页），你也可以顺手屏蔽该发件人。</DialogDescription>
        </DialogHeader>
        <div class="grid gap-2.5 py-2 text-xs">
          <label class="flex cursor-pointer items-center gap-2 rounded-xl border border-border/70 bg-[var(--koi-sheet-subtle)] px-3 py-2.5">
            <input v-model="unsubscribeBlockSender" type="checkbox" class="size-4 accent-zinc-900 dark:accent-zinc-100">
            <span>同时在联系人中屏蔽该发件人</span>
          </label>
          <label class="flex cursor-pointer items-center gap-2 rounded-xl border border-border/70 bg-[var(--koi-sheet-subtle)] px-3 py-2.5">
            <input v-model="unsubscribeArchiveHistory" type="checkbox" class="size-4 accent-zinc-900 dark:accent-zinc-100">
            <span>同时将历史同类邮件全部归档并标为已读</span>
          </label>
        </div>
        <div class="flex justify-end gap-2">
          <button type="button" class="h-8 rounded-lg border border-border/80 px-3 text-xs text-muted-foreground hover:text-foreground" @click="unsubscribeModalOpen = false">取消</button>
          <button type="button" class="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-medium text-primary-foreground disabled:opacity-50" :disabled="isUnsubscribing" @click="executeUnsubscribe">
            <Loader2 v-if="isUnsubscribing" class="size-3.5 animate-spin" />
            <span>确认退订</span>
          </button>
        </div>
      </DialogContent>
    </Dialog>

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

        <div v-if="aiAttachmentTab !== 'qa'" class="max-h-[45dvh] overflow-y-auto rounded-xl bg-[var(--koi-sheet-subtle)] p-3.5 text-xs leading-relaxed text-foreground whitespace-pre-wrap">
          <div v-if="aiAttachmentLoading" class="flex items-center gap-2 text-muted-foreground">
            <Loader2 class="size-4 animate-spin" />
            <span>正在分析附件内容...</span>
          </div>
          <template v-else>{{ aiAttachmentAnswer || '暂无分析结果' }}</template>
        </div>

        <div v-else class="flex flex-col gap-3">
          <div class="max-h-[38dvh] space-y-2.5 overflow-y-auto rounded-xl bg-[var(--koi-sheet-subtle)] p-3.5 text-xs">
            <div v-if="!aiAttachmentHistory.length" class="text-muted-foreground">
              针对此附件输入任意问题，例如：“这份文档里的总金额和交付日期是什么？”
            </div>
            <div
              v-for="(msg, idx) in aiAttachmentHistory"
              :key="idx"
              class="rounded-lg px-3 py-2 whitespace-pre-wrap leading-relaxed"
              :class="msg.role === 'user' ? 'ml-8 bg-primary text-primary-foreground' : 'mr-8 bg-[var(--koi-sheet)] text-foreground'"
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
        <div class="relative h-[76vh] bg-[var(--koi-canvas)]">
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
