<script setup lang="ts">
import { onClickOutside } from '@vueuse/core'
import { AlertCircle, BellRing, Check, CheckCircle2, ChevronDown, Clock, Download, Eye, Languages, Loader2, Mail, Maximize2, Minimize2, Paperclip, RotateCcw, Send, ShieldAlert, ShieldCheck, Sparkles, Upload, X } from 'lucide-vue-next'
import { formatAccountStatus, formatAttachmentSize, getErrorMessage } from '~/composables/useMailFormatters'
import { showToast } from '~/composables/useToast'
import RichTextEditor from './RichTextEditor.vue'
import type { AccountSummary, ComposeState, ContactItem, MailSignatureItem, MailTemplateItem } from '~/types/mail'

const composeAccountId = defineModel<string | null>('composeAccountId', { required: true })
const compose = defineModel<ComposeState>('compose', { required: true })

const props = defineProps<{
  accounts: AccountSummary[]
  composeAccount: AccountSummary | null
  contacts: ContactItem[]
  signatures: MailSignatureItem[]
  templates: MailTemplateItem[]
  isSavingDraft: boolean
  isSending: boolean
}>()

const emit = defineEmits<{
  clear: []
  saveDraft: []
  send: []
  addRecipient: [field: 'to' | 'cc' | 'bcc', contact: ContactItem]
  insertSignature: [signature: MailSignatureItem]
  insertTemplate: [template: MailTemplateItem]
  addAttachments: [files: FileList | File[]]
  removeAttachment: [index: number]
  replaceAttachment: [index: number, file: File]
  retryAttachment: [index: number]
}>()

const focusedRecipientField = ref<'to' | 'cc' | 'bcc'>('to')
const showCcField = ref(false)
const isEditorExpanded = ref(false)
const showBccField = ref(false)
const visibleRecipientFields = computed(() =>
  recipientFieldDefs.filter((field) =>
    field.id === 'to'
    || (field.id === 'cc' && (showCcField.value || Boolean(compose.value.cc?.trim())))
    || (field.id === 'bcc' && (showBccField.value || Boolean(compose.value.bcc?.trim()))),
  ),
)
const selectedSignatureId = ref('')
const selectedTemplateId = ref('')
const isDraggingAttachment = ref(false)
let dragDepth = 0
const isSendConfirmOpen = ref(false)
const richTextEditor = ref<InstanceType<typeof RichTextEditor> | null>(null)

// Scheduled Send, Follow-up Reminder, Pre-send Guard & Back-Translate
const scheduleEnabled = ref(false)
const schedulePopoverOpen = ref(false)
const schedulePopoverRef = ref<HTMLElement | null>(null)
const followUpEnabled = ref(false)
const followUpPopoverOpen = ref(false)
const followUpPopoverRef = ref<HTMLElement | null>(null)
const followUpPreset = ref<'1d' | '3d' | '7d' | '14d'>('3d')
const customScheduleDayOffset = ref(1)
const customScheduleHour = ref(9)
const customScheduleMinute = ref(0)

onClickOutside(schedulePopoverRef, () => {
  schedulePopoverOpen.value = false
})
onClickOutside(followUpPopoverRef, () => {
  followUpPopoverOpen.value = false
})

function toLocalIsoMinute(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function buildSchedulePresets() {
  const now = new Date()
  const in1h = new Date(now.getTime() + 60 * 60 * 1000)
  in1h.setSeconds(0, 0)

  const todayEvening = new Date(now)
  todayEvening.setHours(18, 0, 0, 0)
  if (todayEvening.getTime() <= now.getTime() + 15 * 60 * 1000) {
    todayEvening.setDate(todayEvening.getDate() + 1)
  }

  const tomorrowMorning = new Date(now)
  tomorrowMorning.setDate(tomorrowMorning.getDate() + 1)
  tomorrowMorning.setHours(9, 0, 0, 0)

  const nextMonday = new Date(now)
  const diff = (8 - nextMonday.getDay()) % 7 || 7
  nextMonday.setDate(nextMonday.getDate() + diff)
  nextMonday.setHours(9, 0, 0, 0)

  return [
    { key: '1h', label: '1 小时后', sub: formatShortDateTime(in1h), date: in1h },
    { key: '18h', label: todayEvening.getDate() === now.getDate() ? '今天 18:00' : '明天 18:00', sub: formatShortDateTime(todayEvening), date: todayEvening },
    { key: 'tmr9', label: '明早 09:00', sub: formatShortDateTime(tomorrowMorning), date: tomorrowMorning },
    { key: 'mon9', label: '下周一 09:00', sub: formatShortDateTime(nextMonday), date: nextMonday },
  ]
}

const schedulePresets = computed(() => buildSchedulePresets())

const scheduleDayChoices = computed(() => {
  const weekNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  const base = new Date()
  return Array.from({ length: 5 }, (_, offset) => {
    const d = new Date(base)
    d.setDate(base.getDate() + offset)
    const label = offset === 0 ? '今天' : offset === 1 ? '明天' : `${d.getMonth() + 1}/${d.getDate()} ${weekNames[d.getDay()]}`
    return { offset, label }
  })
})

function formatShortDateTime(date: Date) {
  const m = date.getMonth() + 1
  const d = date.getDate()
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  return `${m}月${d}日 ${hh}:${mm}`
}

const scheduleDisplayLabel = computed(() => {
  if (!scheduleEnabled.value || !compose.value.scheduledAt) return '定时发送'
  const parsed = new Date(compose.value.scheduledAt)
  if (!Number.isFinite(parsed.getTime())) return '定时发送'
  return formatShortDateTime(parsed)
})

function applyScheduleDate(date: Date) {
  scheduleEnabled.value = true
  compose.value.scheduledAt = toLocalIsoMinute(date)
  schedulePopoverOpen.value = false
}

function applyCustomSchedule() {
  const target = new Date()
  target.setDate(target.getDate() + customScheduleDayOffset.value)
  target.setHours(customScheduleHour.value, customScheduleMinute.value, 0, 0)
  if (target.getTime() <= Date.now() + 60_000) {
    showToast('定时时间需晚于当前时间', { type: 'error' })
    return
  }
  applyScheduleDate(target)
}

function stepScheduleHour(delta: number) {
  customScheduleHour.value = (customScheduleHour.value + delta + 24) % 24
}

function stepScheduleMinute(delta: number) {
  customScheduleMinute.value = (customScheduleMinute.value + delta + 60) % 60
}

function clearSchedule() {
  scheduleEnabled.value = false
  compose.value.scheduledAt = ''
  schedulePopoverOpen.value = false
}

const FOLLOW_UP_OPTIONS: Array<{ value: '1d' | '3d' | '7d' | '14d'; label: string; desc: string }> = [
  { value: '1d', label: '24 小时后', desc: '次日未回复即提醒' },
  { value: '3d', label: '3 天后', desc: '常规商务跟进节奏' },
  { value: '7d', label: '7 天后', desc: '一周内未回复提醒' },
  { value: '14d', label: '14 天后', desc: '长周期事项提醒' },
]

const followUpDisplayLabel = computed(() => {
  if (!followUpEnabled.value) return '未回复提醒'
  const hit = FOLLOW_UP_OPTIONS.find((item) => item.value === followUpPreset.value)
  return hit ? `${hit.label}未回提醒` : '未回复提醒'
})

function selectFollowUpPreset(value: '1d' | '3d' | '7d' | '14d') {
  followUpPreset.value = value
  followUpEnabled.value = true
  followUpPopoverOpen.value = false
}

function clearFollowUp() {
  followUpEnabled.value = false
  compose.value.followUpAt = ''
  followUpPopoverOpen.value = false
}

const matchedContactPolicies = ref<Array<{
  email: string
  preferredLanguage?: string | null
  autoTranslateReply?: boolean
  preSendGuard?: boolean
}>>([])

const hasPreSendGuardContact = computed(() => matchedContactPolicies.value.some((p) => p.preSendGuard))
const preferredReplyLang = computed(() => matchedContactPolicies.value.find((p) => p.autoTranslateReply && p.preferredLanguage)?.preferredLanguage || '')

const preSendCheckOpen = ref(false)
const preSendCheckLoading = ref(false)
const preSendCheckResult = ref<{
  riskLevel: 'safe' | 'warning' | 'danger'
  issues: Array<{ type?: string; severity?: string; message?: string }>
  polishedText: string
  summary: string
} | null>(null)
const preSendPassedOnce = ref(false)

const backTranslateOpen = ref(false)
const backTranslateLoading = ref(false)
const backTranslateLang = ref('English')
const backTranslateResult = ref<{ targetLanguage: string; translatedText: string; backTranslation: string } | null>(null)

watch(
  () => compose.value.to,
  async (toVal) => {
    preSendPassedOnce.value = false
    const emails = splitAddressList(toVal || '').map((item) => {
      const m = item.match(/<([^>]+)>/)
      return (m?.[1] || item).trim().toLowerCase()
    }).filter((e) => e.includes('@'))
    if (!emails.length) {
      matchedContactPolicies.value = []
      return
    }
    try {
      const res = await $fetch<{ policies: typeof matchedContactPolicies.value }>('/api/contacts/policy-lookup', {
        method: 'POST',
        body: { emails },
      })
      matchedContactPolicies.value = res.policies || []
      if (preferredReplyLang.value) {
        backTranslateLang.value = preferredReplyLang.value
      }
    } catch {
      matchedContactPolicies.value = []
    }
  },
  { immediate: true },
)

function syncFollowUpTimestamp() {
  if (!followUpEnabled.value) {
    compose.value.followUpAt = ''
    return
  }
  const days = followUpPreset.value === '1d' ? 1 : followUpPreset.value === '7d' ? 7 : followUpPreset.value === '14d' ? 14 : 3
  const target = new Date(Date.now() + days * 24 * 60 * 60 * 1000)
  compose.value.followUpAt = toLocalIsoMinute(target)
}

watch([followUpEnabled, followUpPreset], () => {
  syncFollowUpTimestamp()
})

watch(scheduleEnabled, (enabled) => {
  if (!enabled) {
    compose.value.scheduledAt = ''
  } else if (!compose.value.scheduledAt) {
    const soon = new Date(Date.now() + 2 * 60 * 60 * 1000)
    compose.value.scheduledAt = new Date(soon.getTime() - soon.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
  }
})

async function runPreSendCheck() {
  const plain = compose.value.bodyText?.trim() || ''
  if (!plain) {
    showToast('请先输入邮件正文后再检查', { type: 'error' })
    return
  }
  preSendCheckOpen.value = true
  preSendCheckLoading.value = true
  preSendCheckResult.value = null
  try {
    const res = await $fetch<{ result: NonNullable<typeof preSendCheckResult.value> }>('/api/ai/pre-send-check', {
      method: 'POST',
      body: {
        to: compose.value.to,
        subject: compose.value.subject,
        bodyText: plain,
        attachmentCount: compose.value.attachments.length,
      },
    })
    preSendCheckResult.value = res.result
    preSendPassedOnce.value = true
  } catch (error) {
    showToast(getErrorMessage(error) || '发前检查失败', { type: 'error' })
    preSendCheckOpen.value = false
  } finally {
    preSendCheckLoading.value = false
  }
}

function applyPolishedFromPreSend() {
  if (!preSendCheckResult.value?.polishedText) return
  compose.value.bodyText = preSendCheckResult.value.polishedText
  compose.value.bodyHtml = textToHtml(preSendCheckResult.value.polishedText)
  preSendCheckOpen.value = false
  showToast('已替换为 AI 润色版本', { type: 'success' })
}

function proceedSendAfterPreSendCheck() {
  preSendCheckOpen.value = false
  preSendPassedOnce.value = true
  emit('send')
}

async function runBackTranslate(lang?: string) {
  const plain = compose.value.bodyText?.trim() || ''
  if (!plain) {
    showToast('请先输入回复正文', { type: 'error' })
    return
  }
  const targetLang = lang || backTranslateLang.value || preferredReplyLang.value || 'English'
  backTranslateLang.value = targetLang
  backTranslateOpen.value = true
  backTranslateLoading.value = true
  backTranslateResult.value = null
  try {
    const res = await $fetch<{ result: NonNullable<typeof backTranslateResult.value> }>('/api/ai/translate-reply', {
      method: 'POST',
      body: { text: plain, targetLanguage: targetLang },
    })
    backTranslateResult.value = res.result
  } catch (error) {
    showToast(getErrorMessage(error) || '回译失败', { type: 'error' })
    backTranslateOpen.value = false
  } finally {
    backTranslateLoading.value = false
  }
}

function applyBackTranslatedText() {
  if (!backTranslateResult.value?.translatedText) return
  compose.value.bodyText = backTranslateResult.value.translatedText
  compose.value.bodyHtml = textToHtml(backTranslateResult.value.translatedText)
  backTranslateOpen.value = false
  showToast(`已替换为 ${backTranslateResult.value.targetLanguage} 译文`, { type: 'success' })
}
type RecipientField = 'to' | 'cc' | 'bcc'
const recipientDrafts = reactive<Record<RecipientField, string>>({
  to: '',
  cc: '',
  bcc: '',
})
const recipientFieldDefs: Array<{ id: RecipientField, label: string, placeholder: string }> = [
  { id: 'to', label: '收件人', placeholder: '输入邮箱，回车添加' },
  { id: 'cc', label: '抄送', placeholder: '抄送' },
  { id: 'bcc', label: '密送', placeholder: '密送' },
]
const recipientQuery = computed(() => {
  return recipientDrafts[focusedRecipientField.value].trim().toLowerCase()
})
const suggestedContacts = computed(() => {
  const query = recipientQuery.value
  return props.contacts
    .filter((contact) => {
      if (!query) return true
      return contact.email.toLowerCase().includes(query)
        || (contact.displayName ?? '').toLowerCase().includes(query)
        || (contact.company ?? '').toLowerCase().includes(query)
    })
    .slice(0, 6)
})
const selectedSignature = computed(() => props.signatures.find((signature) => signature.id === selectedSignatureId.value) ?? null)
const selectedTemplate = computed(() => props.templates.find((template) => template.id === selectedTemplateId.value) ?? null)
const defaultSignature = computed(() => {
  return props.signatures.find((signature) => signature.isDefault && signature.accountId === composeAccountId.value)
    ?? props.signatures.find((signature) => signature.isDefault && !signature.accountId)
    ?? null
})
const hasBlockingAttachments = computed(() => compose.value.attachments.some((attachment) => !attachment.id || attachment.status === 'queued' || attachment.status === 'uploading' || attachment.status === 'scanning' || attachment.status === 'error' || attachment.status === 'blocked'))
const blockingAttachmentReason = computed(() => {
  const queuedCount = compose.value.attachments.filter((attachment) => attachment.status === 'queued').length
  const uploadingCount = compose.value.attachments.filter((attachment) => attachment.status === 'uploading').length
  const scanningCount = compose.value.attachments.filter((attachment) => attachment.status === 'scanning').length
  const failedCount = compose.value.attachments.filter((attachment) => attachment.status === 'error').length
  const blockedCount = compose.value.attachments.filter((attachment) => attachment.status === 'blocked').length

  if (blockedCount) return `${blockedCount} 个附件被安全扫描拦截，请移除后再发送`
  if (failedCount) return `${failedCount} 个附件上传失败，请重试或移除`
  if (uploadingCount) return `${uploadingCount} 个附件正在上传，请等待完成`
  if (queuedCount) return `${queuedCount} 个附件等待上传，请等待队列完成`
  if (scanningCount) return `${scanningCount} 个附件正在扫描，请稍后发送`
  return ''
})
const sendSummary = computed(() => {
  const attachments = compose.value.attachments
  const riskyAttachments = attachments.filter((attachment) => attachment.riskLevel || attachment.scanStatus === 'skipped')
  return {
    to: splitAddressList(compose.value.to),
    cc: splitAddressList(compose.value.cc),
    bcc: splitAddressList(compose.value.bcc),
    attachmentCount: attachments.length,
    pdfCount: attachments.filter(isPdfAttachment).length,
    totalBytes: attachments.reduce((total, attachment) => total + (attachment.size || 0), 0),
    skippedScanCount: attachments.filter((attachment) => attachment.scanStatus === 'skipped').length,
    riskyAttachments,
  }
})
const shouldConfirmSend = computed(() => {
  return sendSummary.value.attachmentCount > 0
    || sendSummary.value.pdfCount > 0
    || sendSummary.value.skippedScanCount > 0
    || sendSummary.value.riskyAttachments.length > 0
})
const canSubmit = computed(() => {
  return !props.isSending
    && !hasBlockingAttachments.value
    && !hasInvalidRecipients.value
    && Boolean(composeAccountId.value)
    && hasValidToRecipient.value
    && Boolean(compose.value.subject)
    && Boolean(compose.value.bodyText || compose.value.bodyHtml || compose.value.attachments.length)
})
const hasInvalidRecipients = computed(() => {
  return recipientFieldDefs.some((field) => {
    const invalidChip = getRecipientChips(field.id).some((recipient) => !isValidRecipient(recipient))
    const draft = recipientDrafts[field.id].trim()
    return invalidChip || Boolean(draft && !isValidRecipient(draft))
  })
})
const hasValidToRecipient = computed(() => {
  return getRecipientChips('to').some(isValidRecipient) || isValidRecipient(recipientDrafts.to.trim())
})

function splitAddressList(value: string) {
  return value
    .split(/[,;]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function getRecipientChips(field: RecipientField) {
  return splitAddressList(compose.value[field] ?? '')
}

function getRecipientEmail(value: string) {
  const angleMatch = value.match(/<([^<>]+)>$/)
  return (angleMatch?.[1] ?? value).trim()
}

function isValidRecipient(value: string) {
  const address = getRecipientEmail(value)
  return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(address)
}

function addRecipientValues(field: RecipientField, values: string[]) {
  const existing = getRecipientChips(field)
  const seen = new Set(existing.map((recipient) => getRecipientEmail(recipient).toLowerCase()))
  const next = [...existing]
  for (const value of values.map((item) => item.trim()).filter(Boolean)) {
    const key = getRecipientEmail(value).toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    next.push(value)
  }
  compose.value[field] = next.join(', ')
}

function removeRecipientChip(field: RecipientField, index: number) {
  const next = getRecipientChips(field)
  next.splice(index, 1)
  compose.value[field] = next.join(', ')
}

function commitRecipientDraft(field: RecipientField) {
  const draft = recipientDrafts[field].trim()
  if (!draft) return
  addRecipientValues(field, draft.split(/[\n\r,;]+/))
  recipientDrafts[field] = ''
}

function commitAllRecipientDrafts() {
  recipientFieldDefs.forEach((field) => commitRecipientDraft(field.id))
}

function onRecipientKeydown(field: RecipientField, event: KeyboardEvent) {
  if (event.key === 'Enter' || event.key === 'Tab' || event.key === ',' || event.key === ';') {
    event.preventDefault()
    commitRecipientDraft(field)
    return
  }
  if (event.key === 'Backspace' && !recipientDrafts[field]) {
    const chips = getRecipientChips(field)
    if (chips.length) {
      removeRecipientChip(field, chips.length - 1)
    }
  }
}

function onRecipientPaste(field: RecipientField, event: ClipboardEvent) {
  const text = event.clipboardData?.getData('text') ?? ''
  if (!text) return
  event.preventDefault()
  addRecipientValues(field, text.split(/[\n\r,;]+/))
  recipientDrafts[field] = ''
}

function addContactRecipient(field: RecipientField, contact: ContactItem) {
  const label = contact.displayName ? `${contact.displayName} <${contact.email}>` : contact.email
  addRecipientValues(field, [label])
  recipientDrafts[field] = ''
}

function isPdfAttachment(attachment: ComposeState['attachments'][number]) {
  return attachment.contentType.toLowerCase() === 'application/pdf' || attachment.filename.toLowerCase().endsWith('.pdf')
}

function sendButtonClick() {
  commitAllRecipientDrafts()
  if (!canSubmit.value) return
  if (hasPreSendGuardContact.value && !preSendPassedOnce.value) {
    void runPreSendCheck()
    return
  }
  if (shouldConfirmSend.value) {
    isSendConfirmOpen.value = true
    return
  }
  emit('send')
}

function confirmSend() {
  isSendConfirmOpen.value = false
  emit('send')
}

function hasDraggedFiles(event: DragEvent) {
  const types = event.dataTransfer?.types
  if (!types) return false
  return Array.from(types).includes('Files')
}

function onFormDragEnter(event: DragEvent) {
  if (!hasDraggedFiles(event)) return
  event.preventDefault()
  dragDepth += 1
  isDraggingAttachment.value = true
}

function onFormDragOver(event: DragEvent) {
  if (!hasDraggedFiles(event)) return
  event.preventDefault()
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'copy'
  }
  isDraggingAttachment.value = true
}

function onFormDragLeave(event: DragEvent) {
  if (!isDraggingAttachment.value) return
  event.preventDefault()
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) {
    isDraggingAttachment.value = false
  }
}

function onDropAttachments(event: DragEvent) {
  dragDepth = 0
  isDraggingAttachment.value = false
  if (!hasDraggedFiles(event)) return
  event.preventDefault()
  const files = event.dataTransfer?.files
  if (files?.length) {
    emit('addAttachments', files)
  }
}

function replaceAttachmentInput(index: number, event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) {
    emit('replaceAttachment', index, file)
  }
  input.value = ''
}

function insertSelectedTemplate(template: MailTemplateItem) {
  const rendered = renderTemplate(template)
  if (!compose.value.subject && rendered.subject) {
    compose.value.subject = rendered.subject
  }
  if (rendered.bodyHtml.trim()) {
    richTextEditor.value?.insertHtml(rendered.bodyHtml)
  } else {
    richTextEditor.value?.insertPlainText(rendered.bodyText)
  }
  emit('insertTemplate', template)
}

function renderTemplate(template: MailTemplateItem) {
  return {
    subject: renderTemplateVariables(template.subject ?? '', 'text'),
    bodyText: renderTemplateVariables(template.bodyText ?? '', 'text'),
    bodyHtml: renderTemplateVariables(template.bodyHtml ?? '', 'html'),
  }
}

function renderTemplateVariables(value: string, mode: 'html' | 'text') {
  if (!value) return ''
  const variables = getTemplateVariables(mode)
  return value.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (match, token: string) => {
    const key = token.trim().toLowerCase()
    return Object.prototype.hasOwnProperty.call(variables, key) ? variables[key] : match
  })
}

function getTemplateVariables(mode: 'html' | 'text') {
  const signature = selectedSignature.value ?? defaultSignature.value
  const signatureText = signature?.contentText ?? ''
  const signatureHtml = signature?.contentHtml?.trim() || textToHtml(signatureText)
  const firstRecipient = splitAddressList(compose.value.to)[0] ?? recipientDrafts.to.trim()
  const customerName = getRecipientDisplayName(firstRecipient)
  const accountEmail = props.composeAccount?.email ?? ''
  const accountName = props.composeAccount?.displayName || accountEmail
  const date = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  const value = (text: string, html = text) => mode === 'html' ? escapeHtml(html) : text
  const signatureValue = mode === 'html' ? signatureHtml : signatureText

  return {
    customername: value(customerName),
    客户名: value(customerName),
    date: value(date),
    日期: value(date),
    accountemail: value(accountEmail),
    账号邮箱: value(accountEmail),
    accountname: value(accountName),
    账号名: value(accountName),
    signature: signatureValue,
    签名: signatureValue,
  } as Record<string, string>
}

function getRecipientDisplayName(value: string) {
  const normalized = value.trim()
  if (!normalized) return ''
  const angleMatch = normalized.match(/^(.+?)\s*<[^<>]+>$/)
  if (angleMatch?.[1]) return angleMatch[1].replace(/^"|"$/g, '').trim()
  const email = getRecipientEmail(normalized)
  return email.includes('@') ? email.split('@')[0] : email
}

function textToHtml(value: string) {
  const escaped = escapeHtml(value)
  if (!escaped.trim()) return ''
  return escaped.split(/\n{2,}/).map((block) => `<p>${block.replace(/\n/g, '<br>')}</p>`).join('')
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function insertSelectedSignature(signature: MailSignatureItem) {
  if (signature.contentHtml?.trim()) {
    richTextEditor.value?.insertHtml(signature.contentHtml)
  } else {
    richTextEditor.value?.insertPlainText(signature.contentText)
  }
  emit('insertSignature', signature)
}

function attachmentStatusLabel(attachment: ComposeState['attachments'][number]) {
  if (attachment.status === 'queued') return '等待上传'
  if (attachment.status === 'uploading') return `上传中${attachment.progress ? ` ${attachment.progress}%` : ''}`
  if (attachment.status === 'scanning') return '扫描中'
  if (attachment.status === 'blocked') return '已拦截'
  if (attachment.status === 'error') return attachment.error || '附件失败'
  if (attachment.id) return '已上传'
  return '待发送'
}

function isPreviewSafeContentType(contentType: string) {
  return ['application/pdf', 'image/gif', 'image/jpeg', 'image/png', 'image/webp', 'text/csv', 'text/plain'].includes(contentType.toLowerCase())
}

function canPreviewComposeAttachment(attachment: ComposeState['attachments'][number]) {
  return isPreviewSafeContentType(attachment.contentType) && attachment.previewStatus !== 'error' && attachment.previewStatus !== 'unavailable'
}

function attachmentPreviewLabel(attachment: ComposeState['attachments'][number]) {
  if (!isPdfAttachment(attachment)) return ''
  if (attachment.previewStatus === 'ready' && attachment.pdfPageCount) return `PDF ${attachment.pdfPageCount} 页`
  if (attachment.previewStatus === 'error') return 'PDF 预览解析失败'
  if (attachment.previewStatus === 'unavailable') return 'PDF 内容不可预览'
  return 'PDF'
}

// ── AI Compose Assistant (Write / Polish / English / Translate / Attachment Check) ──
const showAiAssistant = ref(false)
const aiMode = ref<'compose' | 'polish' | 'english' | 'translate'>('compose')
const aiPrompt = ref('')
const aiTone = ref('专业简洁')
const aiTargetLanguage = ref('英文')
const aiLoading = ref(false)
const aiError = ref('')
const aiResult = ref<{ subject: string; text: string; notes: string } | null>(null)

const aiCheckAttachmentId = ref<string | null>(null)
const aiCheckResult = ref<{ filename: string; answer: string } | null>(null)
const aiCheckError = ref('')

async function runAiCompose() {
  aiLoading.value = true
  aiError.value = ''
  try {
    const res = await $fetch<{ result: { subject: string; text: string; notes: string } }>('/api/ai/compose', {
      method: 'POST',
      body: {
        mode: aiMode.value,
        prompt: aiPrompt.value.trim(),
        tone: aiTone.value,
        targetLanguage: aiTargetLanguage.value,
        subject: compose.value.subject,
        bodyText: compose.value.bodyText,
      },
    })
    aiResult.value = res.result
  } catch (error) {
    aiError.value = getErrorMessage(error)
  } finally {
    aiLoading.value = false
  }
}

function applyAiComposeResult() {
  if (!aiResult.value) return
  if (aiResult.value.subject) {
    compose.value.subject = aiResult.value.subject
  }
  compose.value.bodyText = aiResult.value.text
  compose.value.bodyHtml = textToHtml(aiResult.value.text)
  aiResult.value = null
  showAiAssistant.value = false
}

async function runAiAttachmentCheck(attachment: ComposeState['attachments'][number]) {
  if (!attachment.id) return
  aiCheckAttachmentId.value = attachment.id
  aiCheckError.value = ''
  aiCheckResult.value = null
  try {
    const res = await $fetch<{ result: { filename: string; answer: string } }>(`/api/ai/attachment/${attachment.id}/analyze`, {
      method: 'POST',
      body: {
        action: 'check',
        emailContext: compose.value.bodyText,
      },
    })
    aiCheckResult.value = res.result
  } catch (error) {
    aiCheckError.value = getErrorMessage(error)
  } finally {
    aiCheckAttachmentId.value = null
  }
}
</script>

<template>
  <main
    class="lumina-sheet relative flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl"
    @dragenter="onFormDragEnter"
    @dragover="onFormDragOver"
    @dragleave="onFormDragLeave"
    @drop="onDropAttachments"
  >
    <!-- Full-Form Drag & Drop Overlay -->
    <Transition
      enter-active-class="transition duration-150 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition duration-100 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="isDraggingAttachment"
        class="pointer-events-none absolute inset-2 z-40 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-foreground/35 bg-[var(--lumina-sheet)]/90 backdrop-blur-sm"
      >
        <div class="flex size-12 items-center justify-center rounded-2xl bg-black/[0.06] text-foreground dark:bg-white/[0.1]">
          <Paperclip class="size-5" />
        </div>
        <div class="text-sm font-semibold text-foreground">松开鼠标即可添加附件</div>
        <div class="text-xs text-muted-foreground">支持同时拖入多个文件</div>
      </div>
    </Transition>
    <!-- Clean Hairline-Separated Envelope Header -->
    <div v-show="!isEditorExpanded" class="shrink-0 divide-y divide-border/60 px-5 pt-2">
      <!-- From Row -->
      <div class="flex items-center gap-3 py-2.5">
        <span class="w-12 shrink-0 text-xs font-medium text-muted-foreground">发件人</span>
        <div class="min-w-0 flex-1">
          <Select v-model="composeAccountId">
            <SelectTrigger class="h-8 border-0 bg-transparent px-1 text-[13px] shadow-none focus:ring-0">
              <div class="flex min-w-0 items-center gap-2">
                <Mail class="size-3.5 shrink-0 text-muted-foreground" />
                <span class="truncate font-medium text-foreground">{{ props.composeAccount?.email ?? '选择发件邮箱' }}</span>
              </div>
            </SelectTrigger>
            <SelectContent class="rounded-xl">
              <SelectGroup>
                <SelectItem v-for="account in props.accounts" :key="account.id" :value="account.id" class="cursor-pointer rounded-lg">
                  <div class="min-w-0">
                    <div class="truncate text-xs font-medium">{{ account.email }}</div>
                    <div class="truncate text-[11px] text-muted-foreground">{{ account.provider }} · {{ formatAccountStatus(account.status) }}</div>
                  </div>
                </SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        <div class="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
          <button
            v-if="!showCcField && !compose.cc?.trim()"
            type="button"
            class="rounded px-1.5 py-0.5 transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]"
            @click="showCcField = true; focusedRecipientField = 'cc'"
          >
            抄送
          </button>
          <button
            v-if="!showBccField && !compose.bcc?.trim()"
            type="button"
            class="rounded px-1.5 py-0.5 transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]"
            @click="showBccField = true; focusedRecipientField = 'bcc'"
          >
            密送
          </button>
        </div>
      </div>

      <!-- To / Cc / Bcc Rows -->
      <div
        v-for="field in visibleRecipientFields"
        :key="field.id"
        class="py-2"
        @click="focusedRecipientField = field.id"
      >
        <div class="flex min-h-8 flex-wrap items-center gap-1.5 text-[13px]">
          <span class="w-12 shrink-0 text-xs font-medium text-muted-foreground">{{ field.label }}</span>
          <span
            v-for="(recipient, index) in getRecipientChips(field.id)"
            :key="`${field.id}-${recipient}-${index}`"
            class="inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs"
            :class="isValidRecipient(recipient) ? 'border-border/80 bg-[var(--lumina-sheet-subtle)] text-foreground' : 'border-destructive/40 bg-destructive/10 text-destructive'"
            :title="isValidRecipient(recipient) ? getRecipientEmail(recipient) : '邮箱地址无效'"
          >
            <span class="max-w-[220px] truncate">{{ recipient }}</span>
            <button
              type="button"
              class="rounded-full text-muted-foreground hover:text-foreground"
              aria-label="移除收件人"
              @click.stop="removeRecipientChip(field.id, index)"
            >
              <X class="size-3" />
            </button>
          </span>
          <input
            v-model="recipientDrafts[field.id]"
            class="min-w-[160px] flex-1 bg-transparent px-1 py-1 text-[13px] outline-none placeholder:text-muted-foreground/70"
            :placeholder="getRecipientChips(field.id).length ? '' : field.placeholder"
            @focus="focusedRecipientField = field.id"
            @blur="commitRecipientDraft(field.id)"
            @keydown="event => onRecipientKeydown(field.id, event)"
            @paste="event => onRecipientPaste(field.id, event)"
          >
        </div>
        <div v-if="focusedRecipientField === field.id && suggestedContacts.length" class="mt-2 flex flex-wrap gap-1.5 pl-12">
          <button
            v-for="contact in suggestedContacts"
            :key="contact.id"
            type="button"
            class="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border/70 bg-[var(--lumina-sheet-subtle)] px-2.5 py-1 text-xs transition-colors hover:border-foreground/25 hover:bg-[var(--lumina-sheet)]"
            @mousedown.prevent="addContactRecipient(field.id, contact)"
          >
            <span class="truncate font-medium text-foreground">{{ contact.displayName || contact.email }}</span>
            <span class="shrink-0 text-muted-foreground">{{ contact.email }}</span>
          </button>
        </div>
        <div
          v-if="getRecipientChips(field.id).some(recipient => !isValidRecipient(recipient)) || (recipientDrafts[field.id].trim() && !isValidRecipient(recipientDrafts[field.id].trim()))"
          class="mt-1 pl-12 text-xs text-destructive"
        >
          {{ field.label }}包含无效邮箱地址
        </div>
      </div>

      <!-- Editorial Subject Row -->
      <div class="flex items-center gap-3 py-2.5">
        <span class="w-12 shrink-0 text-xs font-medium text-muted-foreground">主题</span>
        <input
          v-model="compose.subject"
          type="text"
          class="min-w-0 flex-1 bg-transparent py-1 text-[15px] font-medium text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground/65"
          placeholder="输入邮件主题..."
        >
      </div>
    </div>

    <!-- Compact Template & Signature Bar -->
    <div class="flex shrink-0 flex-wrap items-center gap-2 border-y border-border/60 bg-[var(--lumina-sheet-subtle)] px-5 py-2">
      <div class="flex min-w-0 items-center gap-1.5">
        <Select v-model="selectedTemplateId">
          <SelectTrigger class="h-7 w-40 rounded-lg border-border/70 bg-[var(--lumina-sheet)] text-xs">
            <span class="truncate">{{ selectedTemplate?.name ?? '选择模板...' }}</span>
          </SelectTrigger>
          <SelectContent class="rounded-xl">
            <SelectGroup>
              <SelectItem v-for="template in props.templates" :key="template.id" :value="template.id" class="cursor-pointer rounded-lg text-xs">
                {{ template.name }}
              </SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
        <button
          type="button"
          class="h-7 rounded-lg border border-border/70 bg-[var(--lumina-sheet)] px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
          :disabled="!selectedTemplate"
          @click="selectedTemplate && insertSelectedTemplate(selectedTemplate)"
        >
          插入
        </button>
      </div>

      <span class="h-4 w-px bg-border/80" />

      <div class="flex min-w-0 items-center gap-1.5">
        <Select v-model="selectedSignatureId">
          <SelectTrigger class="h-7 w-40 rounded-lg border-border/70 bg-[var(--lumina-sheet)] text-xs">
            <span class="truncate">{{ selectedSignature?.name ?? '选择签名...' }}</span>
          </SelectTrigger>
          <SelectContent class="rounded-xl">
            <SelectGroup>
              <SelectItem v-for="signature in props.signatures" :key="signature.id" :value="signature.id" class="cursor-pointer rounded-lg text-xs">
                {{ signature.name }}
              </SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
        <button
          type="button"
          class="h-7 rounded-lg border border-border/70 bg-[var(--lumina-sheet)] px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
          :disabled="!selectedSignature"
          @click="selectedSignature && insertSelectedSignature(selectedSignature)"
        >
          插入
        </button>
      </div>

      <div class="ml-auto flex items-center gap-1.5">
        <button
          type="button"
          class="inline-flex h-7 items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-500/15 dark:text-amber-200"
          @click="showAiAssistant = !showAiAssistant"
        >
          <Sparkles class="size-3.5" />
          <span>AI 写作助手</span>
        </button>
        <AppTooltip :content="isEditorExpanded ? '还原编辑区' : '放大编辑区（专注写作）'">
          <button
            type="button"
            class="inline-flex h-7 items-center gap-1 rounded-lg border border-border/70 bg-[var(--lumina-sheet)] px-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            :aria-label="isEditorExpanded ? '还原编辑区' : '放大编辑区'"
            @click="isEditorExpanded = !isEditorExpanded"
          >
            <Minimize2 v-if="isEditorExpanded" class="size-3.5" />
            <Maximize2 v-else class="size-3.5" />
            <span class="hidden sm:inline">{{ isEditorExpanded ? '还原' : '放大' }}</span>
          </button>
        </AppTooltip>
      </div>
    </div>

    <!-- Collapsible AI Compose / Polish / English / Translate Drawer -->
    <div v-if="showAiAssistant" class="shrink-0 border-b border-border/60 bg-[var(--lumina-sheet-subtle)] px-5 py-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-1 rounded-lg border border-border/70 bg-[var(--lumina-sheet)] p-0.5">
          <button
            v-for="tab in [
              { id: 'compose', label: 'AI 撰写' },
              { id: 'polish', label: 'AI 优化' },
              { id: 'english', label: '英文优化' },
              { id: 'translate', label: 'AI 翻译' },
            ] as const"
            :key="tab.id"
            type="button"
            class="h-6 rounded-md px-2.5 text-xs font-medium transition-colors"
            :class="aiMode === tab.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'"
            @click="aiMode = tab.id; aiError = ''; aiResult = null"
          >
            {{ tab.label }}
          </button>
        </div>

        <div class="flex items-center gap-2">
          <select
            v-if="aiMode !== 'translate'"
            v-model="aiTone"
            class="h-7 rounded-lg border border-border/70 bg-[var(--lumina-sheet)] px-2 text-xs text-foreground"
          >
            <option value="专业简洁">专业简洁</option>
            <option value="正式商务">正式商务</option>
            <option value="友好亲切">友好亲切</option>
            <option value="委婉克制">委婉克制</option>
          </select>
          <select
            v-else
            v-model="aiTargetLanguage"
            class="h-7 rounded-lg border border-border/70 bg-[var(--lumina-sheet)] px-2 text-xs text-foreground"
          >
            <option value="英文">翻译为英文</option>
            <option value="简体中文">翻译为中文</option>
            <option value="日文">翻译为日文</option>
            <option value="韩文">翻译为韩文</option>
          </select>
          <button type="button" class="rounded p-1 text-muted-foreground hover:text-foreground" @click="showAiAssistant = false">
            <X class="size-3.5" />
          </button>
        </div>
      </div>

      <div class="mt-2.5 flex gap-2">
        <Input
          v-model="aiPrompt"
          class="h-8 flex-1 rounded-[9px] bg-[var(--lumina-sheet)] text-xs"
          :placeholder="aiMode === 'compose' ? '输入邮件要点（如：通知客户周五前确认报价单）' : aiMode === 'translate' ? '可选补充要求（如：保留专有名词）' : '可选优化要求（如：更精简 / 更有说服力）'"
          @keydown.enter.prevent="runAiCompose"
        />
        <button
          type="button"
          class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[9px] bg-primary px-3.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
          :disabled="aiLoading"
          @click="runAiCompose"
        >
          <Loader2 v-if="aiLoading" class="size-3.5 animate-spin" />
          <Sparkles v-else class="size-3.5" />
          <span>{{ aiLoading ? '生成中...' : '生成' }}</span>
        </button>
      </div>

      <div v-if="aiError" class="mt-2 text-xs text-destructive">{{ aiError }}</div>

      <div v-if="aiResult" class="mt-2.5 rounded-xl border border-border/70 bg-[var(--lumina-sheet)] p-3 text-xs">
        <div v-if="aiResult.subject" class="font-semibold text-foreground">建议主题：{{ aiResult.subject }}</div>
        <div class="mt-1.5 max-h-40 overflow-y-auto whitespace-pre-wrap leading-relaxed text-foreground/90">{{ aiResult.text }}</div>
        <div v-if="aiResult.notes" class="mt-2 rounded-lg bg-[var(--lumina-sheet-subtle)] px-2.5 py-1.5 text-[11px] text-muted-foreground">
          {{ aiResult.notes }}
        </div>
        <div class="mt-2.5 flex justify-end gap-2">
          <button type="button" class="h-7 rounded-lg px-2.5 text-xs text-muted-foreground hover:text-foreground" @click="aiResult = null">放弃</button>
          <button type="button" class="h-7 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground" @click="applyAiComposeResult">应用到邮件</button>
        </div>
      </div>
    </div>

    <!-- Scrollable Body Editor + Attachments -->
    <div class="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3.5 sm:p-4">
      <RichTextEditor
        ref="richTextEditor"
        v-model:body-html="compose.bodyHtml"
        v-model:body-text="compose.bodyText"
        class="flex min-h-[260px] flex-1 flex-col"
        :min-height-class="isEditorExpanded ? 'min-h-[260px] flex-1' : 'min-h-[160px] flex-1'"
      />
      <div
        v-show="!isEditorExpanded || compose.attachments.length"
        class="lumina-inset-group grid shrink-0 gap-2 rounded-xl px-3.5 py-2.5 transition-colors"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-2 text-xs font-medium">
            <Paperclip class="h-3.5 w-3.5 text-muted-foreground" />
            <span>附件</span>
            <span class="text-muted-foreground">{{ compose.attachments.length }} 个</span>
            <span v-if="!compose.attachments.length" class="hidden text-[11px] font-normal text-muted-foreground/80 sm:inline">· 支持直接拖拽文件到页面任意位置</span>
          </div>
          <label class="inline-flex h-7 cursor-pointer items-center rounded-lg border border-border bg-background px-2.5 text-xs font-medium hover:bg-muted">
            添加附件
            <input class="hidden" type="file" multiple @change="event => {
              const input = event.target as HTMLInputElement
              if (input.files?.length) emit('addAttachments', input.files)
              input.value = ''
            }">
          </label>
        </div>
        <div v-if="compose.attachments.length" class="grid gap-2">
          <div
            v-for="(attachment, index) in compose.attachments"
            :key="attachment.clientId || `${attachment.filename}-${attachment.size}-${index}`"
            class="flex min-w-0 items-center justify-between gap-3 rounded-lg bg-background/80 px-3 py-2"
            :class="attachment.status === 'error' || attachment.status === 'blocked' ? 'border border-destructive/30 bg-destructive/5' : ''"
          >
            <div class="flex min-w-0 items-start gap-2">
              <AlertCircle v-if="attachment.status === 'error' || attachment.status === 'blocked'" class="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <CheckCircle2 v-else-if="attachment.status === 'saved'" class="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <Loader2 v-else-if="attachment.status === 'queued' || attachment.status === 'uploading' || attachment.status === 'scanning'" class="mt-0.5 h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
              <Paperclip v-else class="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <div class="min-w-0">
                <div class="truncate text-sm font-medium">{{ attachment.filename }}</div>
                <div class="truncate text-xs" :class="attachment.status === 'error' || attachment.status === 'blocked' ? 'text-destructive' : 'text-muted-foreground'">
                  <template v-if="attachment.status === 'error'">
                    {{ attachment.error || '附件读取失败' }}
                  </template>
                  <template v-else-if="attachment.status === 'blocked'">
                    {{ attachment.scanDetail || attachment.error || '安全扫描发现风险，已阻止发送' }}
                  </template>
                  <template v-else>
                    {{ attachment.contentType || '未知类型' }} · {{ formatAttachmentSize(attachment.size) }}
                    <span>· {{ attachmentStatusLabel(attachment) }}</span>
                    <span v-if="attachmentPreviewLabel(attachment)">· {{ attachmentPreviewLabel(attachment) }}</span>
                    <span v-if="attachment.status === 'uploading' && attachment.uploadSpeedText">· {{ attachment.uploadSpeedText }}</span>
                    <span v-if="attachment.status === 'uploading' && attachment.uploadEtaText">· 剩余 {{ attachment.uploadEtaText }}</span>
                    <span v-if="attachment.scanStatus && attachment.scanStatus !== 'clean'">· {{ attachment.scanStatus === 'skipped' ? '扫描跳过' : attachment.scanStatus }}</span>
                  </template>
                </div>
                <div v-if="attachment.previewStatus === 'error' || attachment.previewStatus === 'unavailable'" class="mt-1 text-xs text-amber-700 dark:text-amber-300">
                  {{ attachment.previewError || '预览不可用，仍可下载原文件' }}
                </div>
                <div v-if="attachment.status === 'uploading'" class="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                  <div class="h-full rounded-full bg-indigo-500 transition-all" :style="{ width: `${Math.max(8, Math.min(attachment.progress ?? 35, 100))}%` }" />
                </div>
                <div
                  v-if="attachment.riskReason && attachment.status !== 'blocked'"
                  class="mt-1 flex items-center gap-1 text-xs"
                  :class="attachment.riskLevel === 'danger' ? 'text-destructive' : 'text-amber-700 dark:text-amber-300'"
                >
                  <ShieldAlert class="h-3.5 w-3.5 shrink-0" />
                  <span class="truncate">{{ attachment.riskReason }}</span>
                </div>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <button
                v-if="attachment.id && attachment.status === 'saved'"
                type="button"
                class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-amber-600 hover:bg-muted dark:text-amber-400"
                title="AI 文件检查"
                aria-label="AI 文件检查"
                :disabled="aiCheckAttachmentId === attachment.id"
                @click="runAiAttachmentCheck(attachment)"
              >
                <Loader2 v-if="aiCheckAttachmentId === attachment.id" class="h-4 w-4 animate-spin" />
                <Sparkles v-else class="h-4 w-4" />
              </button>
              <a
                v-if="attachment.id && attachment.status === 'saved' && canPreviewComposeAttachment(attachment)"
                :href="`/api/attachments/${attachment.id}?preview=1`"
                class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="预览附件"
              >
                <Eye class="h-4 w-4" />
              </a>
              <a
                v-if="attachment.id && attachment.status === 'saved' && attachment.downloadable"
                :href="`/api/attachments/${attachment.id}`"
                class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="下载附件"
              >
                <Download class="h-4 w-4" />
              </a>
              <label
                v-if="attachment.id && attachment.status === 'saved'"
                class="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="重新上传附件"
                title="重新上传附件"
              >
                <Upload class="h-4 w-4" />
                <input class="hidden" type="file" @change="event => replaceAttachmentInput(index, event)">
              </label>
              <Button
                v-if="attachment.status === 'error' && attachment.canRetry"
                variant="ghost"
                size="icon"
                class="h-8 w-8 rounded-lg"
                aria-label="重试附件上传"
                @click="emit('retryAttachment', index)"
              >
                <RotateCcw class="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" class="h-8 w-8 rounded-lg" aria-label="移除附件" @click="emit('removeAttachment', index)">
                <X class="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
        <div v-if="aiCheckError" class="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {{ aiCheckError }}
        </div>
        <div v-if="aiCheckResult" class="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-3 text-xs">
          <div class="flex items-center justify-between gap-2">
            <span class="font-semibold text-amber-800 dark:text-amber-200">AI 文件检查：{{ aiCheckResult.filename }}</span>
            <button type="button" class="rounded p-0.5 text-muted-foreground hover:text-foreground" @click="aiCheckResult = null">
              <X class="size-3.5" />
            </button>
          </div>
          <div class="mt-1.5 whitespace-pre-wrap leading-relaxed text-foreground/90">{{ aiCheckResult.answer }}</div>
        </div>
      </div>
    </div>

    <!-- Pinned Action Footer -->
    <div class="sticky bottom-0 z-10 flex shrink-0 flex-col gap-2.5 rounded-b-2xl border-t border-border/60 bg-[var(--lumina-sheet)]/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-md sm:px-5 sm:py-3">
      <!-- Schedule Send & Follow-up Options Bar (Custom Popover Pills, No Native Controls) -->
      <div class="flex flex-wrap items-center gap-2 text-xs">
        <!-- Custom Scheduled Send Popover -->
        <div ref="schedulePopoverRef" class="relative">
          <button
            type="button"
            class="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-[11.5px] font-medium transition-colors"
            :class="scheduleEnabled
              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
              : 'border-border/80 bg-[var(--lumina-sheet)] text-muted-foreground hover:border-border hover:text-foreground'"
            @click="schedulePopoverOpen = !schedulePopoverOpen; followUpPopoverOpen = false"
          >
            <Clock class="size-3.5 shrink-0" />
            <span>{{ scheduleDisplayLabel }}</span>
            <ChevronDown class="size-3 shrink-0 opacity-75" />
          </button>

          <div
            v-if="schedulePopoverOpen"
            class="absolute bottom-full left-0 z-40 mb-2 w-[310px] rounded-2xl border border-border bg-[var(--lumina-sheet)] p-3 shadow-[var(--lumina-shadow-float)]"
          >
            <div class="mb-2 flex items-center justify-between">
              <span class="text-xs font-semibold text-foreground">定时发送时间</span>
              <button
                v-if="scheduleEnabled"
                type="button"
                class="text-[11px] text-muted-foreground hover:text-destructive"
                @click="clearSchedule"
              >
                取消定时
              </button>
            </div>
            <div class="grid grid-cols-2 gap-1.5">
              <button
                v-for="preset in schedulePresets"
                :key="preset.key"
                type="button"
                class="flex flex-col items-start rounded-xl border border-border/70 bg-[var(--lumina-sheet-subtle)] px-2.5 py-2 text-left transition-colors hover:border-foreground/30 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                @click="applyScheduleDate(preset.date)"
              >
                <span class="text-[12px] font-medium text-foreground">{{ preset.label }}</span>
                <span class="mt-0.5 text-[10.5px] tabular-nums text-muted-foreground">{{ preset.sub }}</span>
              </button>
            </div>

            <div class="mt-2.5 border-t border-border/60 pt-2.5">
              <div class="mb-1.5 text-[11px] font-medium text-muted-foreground">自定义日期与时间</div>
              <div class="flex flex-wrap gap-1">
                <button
                  v-for="day in scheduleDayChoices"
                  :key="day.offset"
                  type="button"
                  class="rounded-lg border px-2 py-1 text-[11px] transition-colors"
                  :class="customScheduleDayOffset === day.offset
                    ? 'border-zinc-900 bg-zinc-900 font-medium text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                    : 'border-border/70 bg-[var(--lumina-sheet-subtle)] text-foreground/85 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'"
                  @click="customScheduleDayOffset = day.offset"
                >
                  {{ day.label }}
                </button>
              </div>
              <div class="mt-2 flex items-center justify-between gap-2">
                <div class="inline-flex items-center gap-1 rounded-xl border border-border/75 bg-[var(--lumina-sheet-subtle)] px-2 py-1">
                  <button type="button" class="rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-black/[0.06] hover:text-foreground dark:hover:bg-white/[0.08]" @click="stepScheduleHour(-1)">−</button>
                  <span class="w-6 text-center text-xs font-semibold tabular-nums text-foreground">{{ String(customScheduleHour).padStart(2, '0') }}</span>
                  <button type="button" class="rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-black/[0.06] hover:text-foreground dark:hover:bg-white/[0.08]" @click="stepScheduleHour(1)">+</button>
                  <span class="px-0.5 text-xs font-semibold text-muted-foreground">:</span>
                  <button type="button" class="rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-black/[0.06] hover:text-foreground dark:hover:bg-white/[0.08]" @click="stepScheduleMinute(-15)">−</button>
                  <span class="w-6 text-center text-xs font-semibold tabular-nums text-foreground">{{ String(customScheduleMinute).padStart(2, '0') }}</span>
                  <button type="button" class="rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-black/[0.06] hover:text-foreground dark:hover:bg-white/[0.08]" @click="stepScheduleMinute(15)">+</button>
                </div>
                <button
                  type="button"
                  class="h-7 rounded-lg bg-zinc-900 px-3 text-[11.5px] font-medium text-white transition-opacity hover:opacity-90 dark:bg-zinc-100 dark:text-zinc-900"
                  @click="applyCustomSchedule"
                >
                  确定
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Custom Follow-up Reminder Popover -->
        <div ref="followUpPopoverRef" class="relative">
          <button
            type="button"
            class="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-[11.5px] font-medium transition-colors"
            :class="followUpEnabled
              ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
              : 'border-border/80 bg-[var(--lumina-sheet)] text-muted-foreground hover:border-border hover:text-foreground'"
            @click="followUpPopoverOpen = !followUpPopoverOpen; schedulePopoverOpen = false"
          >
            <BellRing class="size-3.5 shrink-0" />
            <span>{{ followUpDisplayLabel }}</span>
            <ChevronDown class="size-3 shrink-0 opacity-75" />
          </button>

          <div
            v-if="followUpPopoverOpen"
            class="absolute bottom-full left-0 z-40 mb-2 w-[236px] rounded-2xl border border-border bg-[var(--lumina-sheet)] p-2 shadow-[var(--lumina-shadow-float)]"
          >
            <div class="mb-1 flex items-center justify-between px-2 py-1">
              <span class="text-xs font-semibold text-foreground">未回复提醒</span>
              <button
                v-if="followUpEnabled"
                type="button"
                class="text-[11px] text-muted-foreground hover:text-destructive"
                @click="clearFollowUp"
              >
                关闭
              </button>
            </div>
            <div class="space-y-0.5">
              <button
                v-for="opt in FOLLOW_UP_OPTIONS"
                :key="opt.value"
                type="button"
                class="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-black/[0.045] dark:hover:bg-white/[0.06]"
                :class="followUpEnabled && followUpPreset === opt.value ? 'bg-black/[0.04] dark:bg-white/[0.07]' : ''"
                @click="selectFollowUpPreset(opt.value)"
              >
                <div>
                  <div class="text-[12px] font-medium text-foreground">{{ opt.label }}</div>
                  <div class="text-[10.5px] text-muted-foreground">{{ opt.desc }}</div>
                </div>
                <Check v-if="followUpEnabled && followUpPreset === opt.value" class="size-3.5 shrink-0 text-foreground" />
              </button>
            </div>
          </div>
        </div>

        <div class="ml-auto flex flex-wrap items-center gap-1.5">
          <button
            v-if="preferredReplyLang"
            type="button"
            class="inline-flex h-7 items-center gap-1 rounded-lg border border-border/80 bg-[var(--lumina-sheet)] px-2 text-[11.5px] font-medium text-foreground transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
            @click="runBackTranslate(preferredReplyLang)"
          >
            <Languages class="size-3.5" />
            <span>回译为 {{ preferredReplyLang }}</span>
          </button>
          <button
            type="button"
            class="inline-flex h-7 items-center gap-1 rounded-lg border border-border/80 bg-[var(--lumina-sheet)] px-2 text-[11.5px] text-muted-foreground transition-colors hover:text-foreground"
            @click="runPreSendCheck"
          >
            <ShieldCheck class="size-3.5" />
            <span>{{ hasPreSendGuardContact ? '发前检查（已开启）' : '发前检查' }}</span>
          </button>
        </div>
      </div>

      <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex items-center justify-between sm:block">
          <Button variant="ghost" class="h-8 rounded-xl px-2.5 text-xs text-muted-foreground sm:h-9" @click="emit('clear')">
            清空内容
          </Button>
        </div>
        <div class="grid gap-2">
          <div v-if="blockingAttachmentReason" class="flex max-w-full items-center gap-1.5 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-800 dark:text-amber-200">
            <AlertCircle class="h-3.5 w-3.5 shrink-0" />
            <span class="min-w-0 truncate">{{ blockingAttachmentReason }}</span>
          </div>
          <div class="grid grid-cols-[1fr_1.7fr] gap-2 sm:flex sm:items-center">
            <Button variant="outline" class="h-10 rounded-xl px-3 text-xs sm:h-9 sm:px-4" :disabled="props.isSavingDraft || !composeAccountId" @click="emit('saveDraft')">
              {{ props.isSavingDraft ? '保存中' : compose.draftId ? '更新草稿' : '保存草稿' }}
            </Button>
            <Button class="h-10 rounded-xl px-4 text-[13px] font-medium sm:h-9 sm:px-5" :disabled="!canSubmit" @click="sendButtonClick">
              <Clock v-if="scheduleEnabled" class="h-4 w-4" />
              <Send v-else class="h-4 w-4" />
              <span>{{ props.isSending ? '发送中' : scheduleEnabled ? '定时发送' : '发送邮件' }}</span>
            </Button>
          </div>
        </div>
      </div>
    </div>

    <!-- Pre-Send AI Guard & Polish Modal -->
    <Dialog v-model:open="preSendCheckOpen">
      <DialogContent class="max-w-xl rounded-2xl">
        <DialogHeader>
          <DialogTitle class="flex items-center gap-2 text-base">
            <ShieldCheck class="size-4 text-foreground" />
            <span>发前 AI 润色与安全检查</span>
          </DialogTitle>
          <DialogDescription>检查泄密风险、附件遗漏、语气得体度并提供一键润色版本</DialogDescription>
        </DialogHeader>
        <div v-if="preSendCheckLoading" class="flex h-36 items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 class="size-4 animate-spin" />
          <span>正在检查邮件内容...</span>
        </div>
        <div v-else-if="preSendCheckResult" class="grid gap-3 text-xs">
          <div
            class="rounded-xl border px-3.5 py-2.5 font-medium"
            :class="preSendCheckResult.riskLevel === 'danger'
              ? 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300'
              : preSendCheckResult.riskLevel === 'warning'
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'"
          >
            {{ preSendCheckResult.summary }}
          </div>
          <div v-if="preSendCheckResult.issues.length" class="grid gap-1.5">
            <div v-for="(issue, idx) in preSendCheckResult.issues" :key="idx" class="rounded-lg border border-border/70 bg-[var(--lumina-sheet-subtle)] px-3 py-2 text-foreground/90">
              · {{ issue.message }}
            </div>
          </div>
          <div class="rounded-xl border border-border/70 bg-[var(--lumina-sheet-subtle)] p-3">
            <div class="mb-1.5 font-medium text-foreground">AI 润色建议版</div>
            <div class="max-h-48 overflow-y-auto whitespace-pre-wrap leading-relaxed text-foreground/90">{{ preSendCheckResult.polishedText }}</div>
          </div>
          <div class="flex flex-wrap justify-end gap-2 pt-1">
            <Button variant="outline" class="h-8 rounded-lg text-xs" @click="applyPolishedFromPreSend">应用润色版</Button>
            <Button class="h-8 rounded-lg text-xs" @click="proceedSendAfterPreSendCheck">直接发送</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>

    <!-- Back-Translate Preview Modal -->
    <Dialog v-model:open="backTranslateOpen">
      <DialogContent class="max-w-xl rounded-2xl">
        <DialogHeader>
          <DialogTitle class="flex items-center gap-2 text-base">
            <Languages class="size-4" />
            <span>回译为对方语言（{{ backTranslateLang }}）</span>
          </DialogTitle>
          <DialogDescription>确认译文准确无误后再替换正文并发送</DialogDescription>
        </DialogHeader>
        <div v-if="backTranslateLoading" class="flex h-36 items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 class="size-4 animate-spin" />
          <span>正在翻译为 {{ backTranslateLang }}...</span>
        </div>
        <div v-else-if="backTranslateResult" class="grid gap-3 text-xs">
          <div class="rounded-xl border border-border/70 bg-[var(--lumina-sheet-subtle)] p-3">
            <div class="mb-1 font-medium text-foreground">{{ backTranslateResult.targetLanguage }} 译文</div>
            <div class="max-h-52 overflow-y-auto whitespace-pre-wrap leading-relaxed text-foreground">{{ backTranslateResult.translatedText }}</div>
          </div>
          <div v-if="backTranslateResult.backTranslation" class="rounded-xl border border-border/60 px-3 py-2 text-muted-foreground">
            <span class="font-medium text-foreground">中文语义核对：</span>{{ backTranslateResult.backTranslation }}
          </div>
          <div class="flex justify-end gap-2">
            <Button variant="outline" class="h-8 rounded-lg text-xs" @click="backTranslateOpen = false">取消</Button>
            <Button class="h-8 rounded-lg text-xs" @click="applyBackTranslatedText">替换到正文</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
    <Dialog v-model:open="isSendConfirmOpen">
      <DialogContent class="max-w-xl rounded-xl">
        <DialogHeader>
          <DialogTitle>确认发送邮件</DialogTitle>
          <DialogDescription>
            {{ props.composeAccount?.email ?? '当前邮箱' }} 将发送给 {{ sendSummary.to.length }} 个收件人。
          </DialogDescription>
        </DialogHeader>
        <div class="grid gap-3">
          <div class="grid gap-2 rounded-lg border border-border/70 bg-muted/30 p-3 text-sm">
            <div class="flex min-w-0 items-center justify-between gap-3">
              <span class="shrink-0 text-muted-foreground">收件人</span>
              <span class="min-w-0 truncate text-right font-medium">{{ sendSummary.to.join(', ') }}</span>
            </div>
            <div v-if="sendSummary.cc.length" class="flex min-w-0 items-center justify-between gap-3">
              <span class="shrink-0 text-muted-foreground">抄送</span>
              <span class="min-w-0 truncate text-right">{{ sendSummary.cc.join(', ') }}</span>
            </div>
            <div v-if="sendSummary.bcc.length" class="flex min-w-0 items-center justify-between gap-3">
              <span class="shrink-0 text-muted-foreground">密送</span>
              <span class="min-w-0 truncate text-right">{{ sendSummary.bcc.join(', ') }}</span>
            </div>
            <div class="flex min-w-0 items-center justify-between gap-3">
              <span class="shrink-0 text-muted-foreground">主题</span>
              <span class="min-w-0 truncate text-right font-medium">{{ compose.subject }}</span>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div class="rounded-lg border border-border/70 p-3">
              <div class="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Paperclip class="h-3.5 w-3.5" />
                附件
              </div>
              <div class="mt-1 text-lg font-semibold tabular-nums">{{ sendSummary.attachmentCount }}</div>
            </div>
            <div class="rounded-lg border border-border/70 p-3">
              <div class="text-xs text-muted-foreground">PDF</div>
              <div class="mt-1 text-lg font-semibold tabular-nums">{{ sendSummary.pdfCount }}</div>
            </div>
            <div class="rounded-lg border border-border/70 p-3">
              <div class="text-xs text-muted-foreground">总大小</div>
              <div class="mt-1 text-lg font-semibold tabular-nums">{{ formatAttachmentSize(sendSummary.totalBytes) }}</div>
            </div>
            <div class="rounded-lg border border-border/70 p-3">
              <div class="text-xs text-muted-foreground">需确认</div>
              <div class="mt-1 text-lg font-semibold tabular-nums">{{ sendSummary.riskyAttachments.length }}</div>
            </div>
          </div>
          <div v-if="sendSummary.riskyAttachments.length" class="rounded-lg border border-amber-300/70 bg-amber-50 p-3 text-sm dark:border-amber-500/30 dark:bg-amber-950/20">
            <div class="flex items-center gap-2 font-medium text-amber-800 dark:text-amber-200">
              <ShieldAlert class="h-4 w-4" />
              <span>附件需要显式确认</span>
            </div>
            <div class="mt-2 grid gap-1.5">
              <div
                v-for="attachment in sendSummary.riskyAttachments"
                :key="attachment.id || `${attachment.filename}-${attachment.size}`"
                class="flex min-w-0 items-center justify-between gap-3 text-xs"
              >
                <span class="min-w-0 truncate">{{ attachment.filename }}</span>
                <Badge variant="outline" class="shrink-0 rounded-md bg-background/70">
                  {{ attachment.scanStatus === 'skipped' ? '扫描跳过' : attachment.riskReason || '风险附件' }}
                </Badge>
              </div>
            </div>
          </div>
          <div v-else class="rounded-lg border border-emerald-300/60 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/20 dark:text-emerald-200">
            附件已上传完成，未发现需要阻止发送的风险。
          </div>
        </div>
        <DialogFooter class="gap-2">
          <Button variant="outline" class="h-9 rounded-lg" @click="isSendConfirmOpen = false">取消</Button>
          <Button class="h-9 rounded-lg" :disabled="props.isSending" @click="confirmSend">
            <Send class="h-4 w-4" />
            <span>{{ props.isSending ? '发送中' : '确认发送' }}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </main>
</template>
