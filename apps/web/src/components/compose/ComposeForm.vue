<script setup lang="ts">
import { AlertCircle, CheckCircle2, Download, Eye, Loader2, Mail, Paperclip, RotateCcw, Send, ShieldAlert, Sparkles, Upload, X } from 'lucide-vue-next'
import { formatAccountStatus, formatAttachmentSize, getErrorMessage } from '~/composables/useMailFormatters'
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
const isSendConfirmOpen = ref(false)
const richTextEditor = ref<InstanceType<typeof RichTextEditor> | null>(null)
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

function onDropAttachments(event: DragEvent) {
  isDraggingAttachment.value = false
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
  <main class="lumina-sheet flex min-w-0 flex-col rounded-2xl xl:h-full xl:min-h-0 xl:overflow-hidden">
    <!-- Clean Hairline-Separated Envelope Header -->
    <div class="shrink-0 divide-y divide-border/60 px-5 pt-2">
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

      <button
        type="button"
        class="ml-auto inline-flex h-7 items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-500/15 dark:text-amber-200"
        @click="showAiAssistant = !showAiAssistant"
      >
        <Sparkles class="size-3.5" />
        <span>AI 写作助手</span>
      </button>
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
    <div class="flex flex-1 flex-col gap-4 p-4 sm:p-5 xl:min-h-0 xl:overflow-y-auto">
      <RichTextEditor
        ref="richTextEditor"
        v-model:body-html="compose.bodyHtml"
        v-model:body-text="compose.bodyText"
        min-height-class="min-h-[260px]"
      />
      <div
        class="lumina-inset-group grid shrink-0 gap-2.5 rounded-xl p-3.5 transition-colors"
        :class="isDraggingAttachment ? 'border-blue-500/40 bg-blue-500/5' : ''"
        @dragenter.prevent="isDraggingAttachment = true"
        @dragover.prevent="isDraggingAttachment = true"
        @dragleave.prevent="isDraggingAttachment = false"
        @drop.prevent="onDropAttachments"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-2 text-sm font-medium">
            <Paperclip class="h-4 w-4 text-muted-foreground" />
            <span>附件</span>
            <span class="text-xs text-muted-foreground">{{ compose.attachments.length }} 个</span>
          </div>
          <label class="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border bg-background px-3 text-xs font-medium hover:bg-muted">
            添加附件
            <input class="hidden" type="file" multiple @change="event => {
              const input = event.target as HTMLInputElement
              if (input.files?.length) emit('addAttachments', input.files)
              input.value = ''
            }">
          </label>
        </div>
        <div class="flex items-center gap-2 rounded-lg border border-dashed border-border bg-background/60 px-3 py-3 text-xs text-muted-foreground">
          <Upload class="h-4 w-4 shrink-0" />
          <span class="text-pretty">可拖拽文件到这里，最多 20 个，单个不超过 100MB，总大小不超过 200MB；PDF 上传后可预览和下载。</span>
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
    <div class="sticky bottom-0 z-10 flex shrink-0 flex-col gap-2 rounded-b-2xl border-t border-border/60 bg-[var(--lumina-sheet)]/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-3">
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
            <Send class="h-4 w-4" />
            <span>{{ props.isSending ? '发送中' : '发送邮件' }}</span>
          </Button>
        </div>
      </div>
    </div>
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
