<script setup lang="ts">
import {
  Archive,
  ArrowLeft,
  Download,
  Eye,
  Image as ImageIcon,
  Loader2,
  Mail,
  MailOpen,
  MoreVertical,
  Paperclip,
  Send,
  ShieldAlert,
  Star,
  Trash2,
} from 'lucide-vue-next'
import { formatAttachmentSize, formatEmailDate } from '~/composables/useMailFormatters'
import type { AccountSummary, EmailDetail, EmailListItem, TicketHistoryItem } from '~/types/mail'

type MailAttachmentItem = NonNullable<EmailDetail['attachments']>[number]

const props = defineProps<{
  selectedEmail: EmailDetail | EmailListItem | null
  ticketHistory: TicketHistoryItem[]
  selectedAccount: AccountSummary | null
  detailPending: boolean
  emailBodyHtml: string
  hasRemoteImages: boolean
  loadsRemoteImages: boolean
}>()

const emit = defineEmits<{
  toggleFlag: []
  markUnread: []
  reply: []
  archive: []
  delete: []
  loadRemoteImages: []
  alwaysLoadRemoteImages: [scope: 'sender' | 'account']
  selectRelatedEmail: [email: EmailListItem]
  addLabel: [label: string]
  removeLabel: [label: string]
  updateTicket: [payload: {
    status: 'open' | 'in_progress' | 'waiting' | 'closed'
    assignee?: string | null
    note?: string | null
    closedReason?: string | null
    slaAt?: string | null
  }]
  backToList: []
}>()

const labelInput = ref('')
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

const LARGE_ATTACHMENT_CONFIRM_BYTES = 10 * 1024 * 1024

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
}, { immediate: true })

function submitLabel() {
  const label = labelInput.value.trim()
  if (!label) return
  emit('addLabel', label)
  labelInput.value = ''
}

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

const accountDotClasses = ['bg-indigo-500', 'bg-emerald-500', 'bg-rose-500', 'bg-sky-500', 'bg-amber-500']

function hashValue(value: string) {
  return [...value].reduce((sum, char) => sum + char.charCodeAt(0), 0)
}

function accountDotClass(value?: string | null) {
  if (!value) return 'bg-indigo-500'
  return accountDotClasses[hashValue(value) % accountDotClasses.length]
}

function avatarLabel() {
  const email = props.selectedEmail
  return (email?.fromName || email?.fromAddress || '?').trim().slice(0, 1).toUpperCase()
}

const highRiskAttachmentExtensions = new Set([
  'app',
  'bat',
  'cmd',
  'com',
  'cpl',
  'dll',
  'dmg',
  'exe',
  'hta',
  'jar',
  'js',
  'jse',
  'lnk',
  'msi',
  'ps1',
  'scr',
  'sh',
  'vbs',
  'wsf',
])
const watchedAttachmentExtensions = new Set(['7z', 'docm', 'gz', 'iso', 'rar', 'tar', 'xlsm', 'zip'])
const safePreviewContentTypes = new Set([
  'application/pdf',
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/csv',
  'text/plain',
])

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

function attachmentRisk(filename: string, contentType: string) {
  const extension = getFileExtension(filename)
  const normalizedContentType = contentType.toLowerCase()
  if (
    highRiskAttachmentExtensions.has(extension)
    || normalizedContentType.startsWith('application/x-msdownload')
    || normalizedContentType.startsWith('application/x-msdos-program')
    || normalizedContentType.startsWith('application/x-sh')
    || normalizedContentType.startsWith('application/x-bat')
  ) {
    return {
      level: 'danger' as const,
      label: '高风险类型',
      message: '请确认来源可信后再打开',
    }
  }

  if (
    watchedAttachmentExtensions.has(extension)
    || normalizedContentType === 'application/zip'
    || normalizedContentType === 'application/gzip'
    || normalizedContentType === 'application/x-7z-compressed'
    || normalizedContentType === 'application/x-rar-compressed'
    || normalizedContentType === 'application/x-tar'
    || normalizedContentType.includes('macroenabled')
  ) {
    return {
      level: 'warning' as const,
      label: '需谨慎',
      message: '压缩包或宏文档可能包含可执行内容',
    }
  }

  return null
}

function attachmentScanLabel(status?: string | null) {
  if (status === 'clean') return '扫描通过'
  if (status === 'infected') return '扫描拦截'
  if (status === 'skipped') return '未扫描'
  return '待扫描'
}

function attachmentScanClass(status?: string | null) {
  if (status === 'clean') return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200'
  if (status === 'infected') return 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-200'
  if (status === 'skipped') return 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
  return 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-200'
}

function canPreviewAttachment(attachment: MailAttachmentItem) {
  return safePreviewContentTypes.has((attachment.contentType || '').toLowerCase())
    && attachment.previewStatus !== 'error'
    && attachment.previewStatus !== 'unavailable'
}

function previewAttachmentUrl(attachment: MailAttachmentItem | null) {
  return attachment?.id ? `/api/attachments/${attachment.id}?preview=1` : ''
}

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

function isPdfAttachment(attachment: MailAttachmentItem) {
  return (attachment.contentType || '').toLowerCase() === 'application/pdf'
    || (attachment.filename || '').toLowerCase().endsWith('.pdf')
}

function attachmentPreviewLabel(attachment: MailAttachmentItem) {
  if (!isPdfAttachment(attachment)) return ''
  if (attachment.previewStatus === 'ready' && attachment.pdfPageCount) return `PDF ${attachment.pdfPageCount} 页`
  if (attachment.previewStatus === 'error') return 'PDF 预览解析失败'
  if (attachment.previewStatus === 'unavailable') return 'PDF 内容不可预览'
  return 'PDF'
}

function attachmentTypeGroup(attachment: MailAttachmentItem) {
  const contentType = (attachment.contentType || '').toLowerCase()
  const extension = getFileExtension(attachment.filename || '')
  if (isPdfAttachment(attachment)) return 'pdf'
  if (contentType.startsWith('image/')) return 'image'
  if (watchedAttachmentExtensions.has(extension)
    || contentType === 'application/zip'
    || contentType === 'application/gzip'
    || contentType === 'application/x-7z-compressed'
    || contentType === 'application/x-rar-compressed'
    || contentType === 'application/x-tar') return 'archive'
  return 'other'
}

function attachmentNeedsDownloadConfirmation(attachment: MailAttachmentItem) {
  return Boolean(
    (attachment.size ?? 0) > LARGE_ATTACHMENT_CONFIRM_BYTES
    || attachment.scanStatus === 'skipped'
    || attachmentRisk(attachment.filename || '附件', attachment.contentType || ''),
  )
}

function attachmentDownloadConfirmationReasons(attachment: MailAttachmentItem) {
  const reasons: string[] = []
  if ((attachment.size ?? 0) > LARGE_ATTACHMENT_CONFIRM_BYTES) {
    reasons.push(`文件较大：${formatAttachmentSize(attachment.size)}。`)
  }
  if (attachment.scanStatus === 'skipped') {
    reasons.push('安全扫描已跳过，请确认来源可信。')
  }
  const risk = attachmentRisk(attachment.filename || '附件', attachment.contentType || '')
  if (risk) {
    reasons.push(`${risk.label}：${risk.message}。`)
  }
  return reasons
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

function parseDownloadError(text: string) {
  if (!text) return ''
  try {
    const parsed = JSON.parse(text)
    return parsed?.message || parsed?.statusMessage || parsed?.data?.message || ''
  } catch {
    return text.slice(0, 200)
  }
}

function filenameFromContentDisposition(value: string | null) {
  if (!value) return ''
  const encoded = value.match(/filename\*=UTF-8''([^;]+)/i)?.[1]
  if (encoded) return decodeURIComponent(encoded)
  return value.match(/filename="([^"]+)"/i)?.[1] ?? ''
}

function getDownloadErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : '下载失败'
}

function getFileExtension(filename: string) {
  const lastSegment = filename.toLowerCase().split(/[\\/]/).pop() ?? ''
  const dotIndex = lastSegment.lastIndexOf('.')
  return dotIndex >= 0 ? lastSegment.slice(dotIndex + 1) : ''
}
</script>

<template>
  <main class="glass bento-card relative flex h-full min-h-0 flex-1 flex-col overflow-hidden">
    <header class="z-10 flex h-16 shrink-0 items-center justify-between border-b border-slate-100 px-4 dark:border-white/10 lg:px-6">
      <div class="flex items-center gap-1">
        <Button variant="ghost" size="icon" class="size-8 rounded-md text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-white/10" aria-label="返回邮件列表" @click="emit('backToList')">
          <ArrowLeft class="h-4 w-4" />
        </Button>
        <span class="mx-1 h-4 w-px bg-border" />
        <Button variant="ghost" size="icon" class="size-8 rounded-md text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-white/10" aria-label="星标" @click="emit('toggleFlag')">
          <Star class="h-4 w-4" :class="props.selectedEmail?.isFlagged ? 'fill-current text-indigo-500' : ''" />
        </Button>
        <Button variant="ghost" size="icon" class="size-8 rounded-md text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-white/10" aria-label="标为未读" @click="emit('markUnread')">
          <MailOpen class="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" class="size-8 rounded-md text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-white/10" aria-label="回复" @click="emit('reply')">
          <Send class="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" class="size-8 rounded-md text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-white/10" aria-label="归档" @click="emit('archive')">
          <Archive class="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" class="size-8 rounded-md text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-white/10" aria-label="删除" @click="emit('delete')">
          <Trash2 class="h-4 w-4" />
        </Button>
      </div>
      <div class="flex items-center gap-2">
        <div
          v-if="props.detailPending && props.selectedEmail"
          class="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-muted-foreground dark:bg-white/10"
        >
          <Loader2 class="size-3 animate-spin" />
          <span>更新正文</span>
        </div>
        <Button variant="ghost" size="icon" class="size-8 rounded-md text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-white/10" aria-label="更多">
          <MoreVertical class="h-4 w-4" />
        </Button>
      </div>
    </header>

    <ScrollArea class="min-h-0 flex-1">
      <div v-if="props.selectedEmail" class="mx-auto flex max-w-5xl flex-col gap-6 px-6 py-7 lg:px-10">
        <div class="flex flex-col gap-5">
          <div class="flex items-start justify-between gap-6">
            <div class="min-w-0">
              <h1 class="flex items-center gap-3 text-balance text-xl font-semibold text-foreground lg:text-[22px]">
                <span class="size-3 shrink-0 rounded-full" :class="accountDotClass(props.selectedEmail.accountId)" />
                <span class="min-w-0">{{ props.selectedEmail.subject }}</span>
              </h1>
            </div>
          </div>

          <div v-if="false" class="flex flex-wrap items-center gap-2">
            <Badge v-for="label in props.selectedEmail?.labels ?? []" :key="label" variant="secondary" class="rounded-full bg-muted text-muted-foreground">
              {{ label }}
              <button class="ml-1 text-muted-foreground hover:text-foreground" type="button" @click="emit('removeLabel', label)">×</button>
            </Badge>
            <form class="flex items-center gap-2" @submit.prevent="submitLabel">
              <Input v-model="labelInput" class="h-8 w-32 rounded-full bg-white/70 text-xs dark:bg-white/5" placeholder="添加标签" />
              <Button variant="outline" class="h-8 rounded-full px-3 text-xs" type="submit">添加</Button>
            </form>
          </div>
        </div>

        <div class="grid gap-4">
          <div
            v-if="props.hasRemoteImages && !props.loadsRemoteImages"
            class="flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-300 bg-red-50 px-4 py-2.5 text-sm text-red-600 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300"
          >
            <div class="flex min-w-0 items-center gap-2 font-medium">
              <ShieldAlert class="size-4 shrink-0" />
              <span class="text-pretty">Lumina 已拦截此邮件中的远程图片和可能的追踪像素。</span>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <Button variant="ghost" class="h-8 rounded-md px-2 text-xs text-red-600 hover:bg-red-100 hover:text-red-700 dark:text-red-300 dark:hover:bg-red-500/10" @click="emit('loadRemoteImages')">
                单次加载
              </Button>
              <Button variant="ghost" class="h-8 rounded-md px-2 text-xs text-red-600 hover:bg-red-100 hover:text-red-700 dark:text-red-300 dark:hover:bg-red-500/10" @click="emit('alwaysLoadRemoteImages', 'sender')">
                信任发件人
              </Button>
            </div>
          </div>

          <div class="flex flex-wrap items-start justify-between gap-4">
            <div class="flex min-w-0 items-center gap-3">
              <div class="flex size-11 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-base font-semibold text-white">
                {{ avatarLabel() }}
              </div>
              <div class="min-w-0">
                <h2 class="truncate text-[15px] font-semibold">{{ props.selectedEmail.fromName ?? props.selectedEmail.fromAddress }}</h2>
                <p class="mt-1 truncate text-sm text-muted-foreground">
                  {{ props.selectedEmail.fromAddress }}
                  <span class="text-muted-foreground/70">→ 收件人：{{ props.selectedAccount?.email ?? props.selectedEmail.account.email }}</span>
                </p>
              </div>
            </div>
            <div class="shrink-0 text-sm tabular-nums text-muted-foreground">
              {{ formatEmailDate(props.selectedEmail.date) }}
            </div>
          </div>

          <div v-if="props.selectedEmail.attachments?.length" class="grid gap-2">
            <div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 bg-slate-50 px-3 py-2 dark:bg-white/5">
              <div class="min-w-0">
                <div class="text-sm font-semibold">附件</div>
                <div class="mt-0.5 text-xs text-muted-foreground">
                  共 {{ props.selectedEmail.attachments.length }} 个，可下载 {{ downloadableAttachments.length }} 个
                  <span v-if="downloadAllSkippedCount">，{{ downloadAllSkippedCount }} 个将写入 manifest 跳过说明</span>
                </div>
              </div>
              <Button
                variant="outline"
                class="h-8 rounded-lg px-2 text-xs"
                :disabled="downloadingKey === 'all'"
                @click="prepareDownloadAll"
              >
                <Loader2 v-if="downloadingKey === 'all'" class="h-3.5 w-3.5 animate-spin" />
                <Download v-else class="h-3.5 w-3.5" />
                下载全部
              </Button>
            </div>
            <div v-if="attachmentActionError" class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
              {{ attachmentActionError }}
            </div>
            <div class="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
              <ShieldAlert class="mt-0.5 h-4 w-4 shrink-0" />
              <span class="text-pretty">附件来自邮件外部输入，Lumina 默认以下载方式打开；只有白名单类型可作为安全预览候选，未知类型不内嵌预览。</span>
            </div>
            <section v-for="group in attachmentGroups" :key="group.key" class="grid gap-2">
              <div class="flex items-center justify-between gap-3 px-1 text-xs font-medium text-muted-foreground">
                <span>{{ group.label }}</span>
                <span class="tabular-nums">{{ group.items.length }}</span>
              </div>
              <div class="grid gap-2">
                <div
                  v-for="attachment in group.items"
                  :key="attachment.id || `${attachment.filename}-${attachment.size}`"
                  class="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-border/60 bg-slate-50 px-3 py-2 dark:bg-white/5"
                >
                  <div class="flex min-w-0 items-start gap-2">
                    <Paperclip class="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    <div class="min-w-0">
                      <div class="flex min-w-0 flex-wrap items-center gap-2">
                        <div class="truncate text-sm font-medium">{{ attachment.filename || '附件' }}</div>
                        <Badge
                          v-if="attachmentPreviewLabel(attachment)"
                          variant="secondary"
                          class="h-5 rounded-md bg-sky-100 px-1.5 text-[10px] text-sky-700 dark:bg-sky-500/15 dark:text-sky-200"
                        >
                          {{ attachmentPreviewLabel(attachment) }}
                        </Badge>
                        <Badge
                          v-if="attachmentRisk(attachment.filename || '附件', attachment.contentType || '')"
                          variant="secondary"
                          class="h-5 rounded-md px-1.5 text-[10px]"
                          :class="attachmentRisk(attachment.filename || '附件', attachment.contentType || '')?.level === 'danger' ? 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-200' : 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-200'"
                        >
                          {{ attachmentRisk(attachment.filename || '附件', attachment.contentType || '')?.label }}
                        </Badge>
                        <Badge
                          variant="secondary"
                          class="h-5 rounded-md px-1.5 text-[10px]"
                          :class="attachmentScanClass(attachment.scanStatus)"
                        >
                          {{ attachmentScanLabel(attachment.scanStatus) }}
                        </Badge>
                      </div>
                      <div class="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <span class="truncate">{{ attachment.contentType || '未知类型' }}</span>
                        <span>/</span>
                        <span>{{ canPreviewAttachment(attachment) ? '白名单预览候选' : '默认下载，不内嵌预览' }}</span>
                      </div>
                      <div
                        v-if="attachmentRisk(attachment.filename || '附件', attachment.contentType || '')"
                        class="mt-1 text-xs"
                        :class="attachmentRisk(attachment.filename || '附件', attachment.contentType || '')?.level === 'danger' ? 'text-red-600 dark:text-red-300' : 'text-amber-700 dark:text-amber-300'"
                      >
                        {{ attachmentRisk(attachment.filename || '附件', attachment.contentType || '')?.message }}
                      </div>
                      <div v-if="attachment.previewStatus === 'error' || attachment.previewStatus === 'unavailable'" class="mt-1 text-xs text-amber-700 dark:text-amber-300">
                        {{ attachment.previewError || '预览不可用，仍可下载原文件。' }}
                      </div>
                      <div v-if="attachment.scanStatus === 'infected'" class="mt-1 text-xs text-red-600 dark:text-red-300">
                        {{ attachment.scanDetail || '安全扫描发现风险，已阻止下载和发送。' }}
                      </div>
                    </div>
                  </div>
                  <div class="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {{ formatAttachmentSize(attachment.size) }}
                  </div>
                  <div v-if="attachment.id && attachment.downloadable" class="flex shrink-0 items-center gap-1">
                    <Button
                      v-if="canPreviewAttachment(attachment)"
                      variant="outline"
                      class="h-8 rounded-lg px-2 text-xs"
                      @click="openPreviewAttachment(attachment)"
                    >
                      <Eye class="h-3.5 w-3.5" />
                      预览
                    </Button>
                    <Button
                      variant="outline"
                      class="h-8 rounded-lg px-2 text-xs"
                      :disabled="downloadingKey === attachment.id"
                      @click="prepareAttachmentDownload(attachment)"
                    >
                      <Loader2 v-if="downloadingKey === attachment.id" class="h-3.5 w-3.5 animate-spin" />
                      <Download v-else class="h-3.5 w-3.5" />
                      下载
                    </Button>
                  </div>
                  <div v-else class="max-w-36 shrink-0 text-right text-xs text-muted-foreground">
                    {{ attachment.downloadUnavailableReason || '不可下载' }}
                  </div>
                </div>
              </div>
            </section>
          </div>

          <form
            v-if="isAgentTicketEmail"
            class="grid gap-4 rounded-lg border border-indigo-100 bg-indigo-50/60 p-4 dark:border-indigo-400/20 dark:bg-indigo-400/10"
            @submit.prevent="submitTicket"
          >
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="text-sm font-semibold text-foreground">Agent 处理队列</div>
                <div class="mt-1 text-xs text-muted-foreground">用于专属 Agent 邮箱的分派副本跟踪处理状态、负责人、SLA 和关闭原因。</div>
              </div>
              <Badge variant="secondary" class="rounded-md bg-white text-xs text-indigo-700 dark:bg-white/10 dark:text-indigo-200">
                {{ ticketStatusLabel(ticketStatus) }}
              </Badge>
            </div>

            <div class="grid gap-3 lg:grid-cols-3">
              <label class="grid gap-1.5 text-xs font-medium text-muted-foreground">
                状态
                <select
                  v-model="ticketStatus"
                  class="h-9 rounded-md border border-border bg-white px-2 text-sm text-foreground outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 dark:bg-zinc-950"
                >
                  <option v-for="option in ticketStatusOptions" :key="option.value" :value="option.value">
                    {{ option.label }}
                  </option>
                </select>
              </label>
              <label class="grid gap-1.5 text-xs font-medium text-muted-foreground">
                处理人
                <Input v-model="ticketAssignee" class="h-9 rounded-md bg-white text-sm dark:bg-zinc-950" maxlength="120" placeholder="姓名或邮箱" />
              </label>
              <label class="grid gap-1.5 text-xs font-medium text-muted-foreground">
                SLA 截止时间
                <Input v-model="ticketSlaAt" class="h-9 rounded-md bg-white text-sm dark:bg-zinc-950" type="datetime-local" />
              </label>
            </div>

            <label class="grid gap-1.5 text-xs font-medium text-muted-foreground">
              备注
              <textarea
                v-model="ticketNote"
                class="min-h-20 rounded-md border border-border bg-white px-3 py-2 text-sm text-foreground outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 dark:bg-zinc-950"
                maxlength="4000"
                placeholder="记录处理进展、待确认信息或下一步动作"
              />
            </label>

            <label v-if="ticketStatus === 'closed'" class="grid gap-1.5 text-xs font-medium text-muted-foreground">
              关闭原因
              <Input v-model="ticketClosedReason" class="h-9 rounded-md bg-white text-sm dark:bg-zinc-950" maxlength="500" placeholder="例如：已回复客户 / 无需处理 / 重复邮件" required />
            </label>

            <div class="flex items-center justify-end">
              <Button class="h-9 rounded-md bg-indigo-500 px-4 text-sm text-white hover:bg-indigo-600" type="submit">
                保存处理状态
              </Button>
            </div>
          </form>

          <div
            v-if="isAgentTicketEmail"
            class="grid gap-3 rounded-lg border border-border/60 bg-slate-50 p-3 dark:bg-white/5"
          >
            <div class="flex items-center justify-between gap-3">
              <div class="text-xs font-semibold text-muted-foreground">处理历史</div>
              <Badge variant="secondary" class="rounded-md bg-white text-[10px] text-muted-foreground dark:bg-white/10">
                {{ props.ticketHistory.length }}
              </Badge>
            </div>
            <div v-if="!props.ticketHistory.length" class="rounded-lg px-2 py-2 text-xs text-muted-foreground">
              暂无处理历史。
            </div>
            <div v-else class="grid gap-2">
              <div
                v-for="item in props.ticketHistory.slice(0, 8)"
                :key="item.id"
                class="grid gap-1 rounded-lg border border-border/50 bg-white px-3 py-2 text-xs dark:bg-zinc-950"
              >
                <div class="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <span class="truncate font-medium text-foreground">{{ ticketHistoryActor(item) }}</span>
                  <span class="shrink-0 tabular-nums text-muted-foreground">{{ formatEmailDate(item.createdAt) }}</span>
                </div>
                <div class="text-pretty text-muted-foreground">{{ ticketHistorySummary(item) }}</div>
              </div>
            </div>
          </div>

          <div
            v-if="'assignmentSource' in props.selectedEmail && props.selectedEmail.assignmentSource"
            class="grid gap-3 rounded-lg border border-border/60 bg-slate-50 p-3 dark:bg-white/5"
          >
            <div class="flex items-center justify-between gap-3">
              <div class="text-xs font-semibold text-muted-foreground">来源邮件</div>
              <Badge variant="secondary" class="rounded-md bg-white text-[10px] text-muted-foreground dark:bg-white/10">
                分派追踪
              </Badge>
            </div>
            <button
              v-if="props.selectedEmail.assignmentSource.accessible && props.selectedEmail.assignmentSource.email"
              class="grid gap-1 rounded-lg px-2 py-2 text-left hover:bg-muted"
              type="button"
              @click="emit('selectRelatedEmail', props.selectedEmail.assignmentSource.email)"
            >
              <div class="truncate text-sm font-medium">{{ props.selectedEmail.assignmentSource.email.subject }}</div>
              <div class="flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span class="truncate">{{ props.selectedEmail.assignmentSource.email.fromName ?? props.selectedEmail.assignmentSource.email.fromAddress }}</span>
                <span class="shrink-0">/</span>
                <span class="truncate">{{ props.selectedEmail.assignmentSource.email.account.email }}</span>
                <span class="shrink-0">/</span>
                <span class="shrink-0">{{ formatEmailDate(props.selectedEmail.assignmentSource.email.date) }}</span>
              </div>
            </button>
            <div v-else class="rounded-lg px-2 py-2 text-xs text-muted-foreground">
              {{ props.selectedEmail.assignmentSource.reason || '源邮件当前不可访问' }}
            </div>
          </div>

          <div v-if="'relatedEmails' in props.selectedEmail && props.selectedEmail.relatedEmails?.length" class="grid gap-2 rounded-lg border border-border/60 bg-slate-50 p-3 dark:bg-white/5">
            <div class="text-xs font-semibold text-muted-foreground">相关邮件</div>
            <button
              v-for="email in props.selectedEmail.relatedEmails"
              :key="email.id"
              class="grid gap-1 rounded-lg px-2 py-2 text-left hover:bg-muted"
              @click="emit('selectRelatedEmail', email)"
            >
              <div class="truncate text-sm font-medium">{{ email.subject }}</div>
              <div class="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                <span class="truncate">{{ email.fromName ?? email.fromAddress }}</span>
                <span class="shrink-0">/</span>
                <span class="truncate">{{ email.account.email }}</span>
                <span class="shrink-0">/</span>
                <span class="shrink-0">{{ formatEmailDate(email.date) }}</span>
              </div>
            </button>
          </div>

          <div class="rounded-lg border border-border/60 bg-white p-4 shadow-sm dark:bg-zinc-950 dark:shadow-none">
            <MailBody :html="props.emailBodyHtml" />
          </div>

          <div class="mt-4 overflow-hidden rounded-lg border border-border/70">
            <div class="flex flex-wrap items-center gap-2 border-b border-border bg-slate-50 px-4 py-3 dark:bg-white/5">
              <span class="text-xs text-muted-foreground">快捷回复:</span>
              <button class="rounded-full border border-border bg-white px-3 py-1 text-xs text-muted-foreground shadow-sm hover:border-indigo-500/30 hover:text-indigo-600 dark:bg-zinc-950" type="button" @click="emit('reply')">
                已收到，正在处理
              </button>
              <button class="rounded-full border border-border bg-white px-3 py-1 text-xs text-muted-foreground shadow-sm hover:border-indigo-500/30 hover:text-indigo-600 dark:bg-zinc-950" type="button" @click="emit('reply')">
                稍后回复
              </button>
            </div>
            <div class="grid gap-3 bg-white p-4 dark:bg-zinc-950">
              <div class="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <span class="truncate">发件人：{{ props.selectedAccount?.email ?? props.selectedEmail.account.email }}</span>
                <Button variant="ghost" class="h-8 rounded-md px-2 text-xs text-indigo-600 dark:text-indigo-300" @click="emit('reply')">
                  打开回复
                </Button>
              </div>
              <button class="min-h-16 rounded-md border border-dashed border-border bg-slate-50 px-3 py-3 text-left text-sm text-muted-foreground hover:bg-slate-100 dark:bg-white/5 dark:hover:bg-white/10" type="button" @click="emit('reply')">
                点击此处进入回复编辑...
              </button>
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-3 text-muted-foreground">
                  <Paperclip class="size-4" />
                  <ImageIcon class="size-4" />
                </div>
                <Button class="h-9 rounded-md bg-indigo-500 px-4 text-sm text-white hover:bg-indigo-600" @click="emit('reply')">
                  回复
                  <Send class="size-4" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="flex min-h-[420px] flex-col items-center justify-center gap-4 text-muted-foreground">
        <Mail class="h-12 w-12 stroke-[1.5]" />
        <div class="text-sm font-medium">
          {{ props.detailPending ? '正在加载邮件' : '选择一封邮件进行阅读' }}
        </div>
      </div>
    </ScrollArea>

    <Dialog :open="Boolean(previewAttachment)" @update:open="(open) => { if (!open) closePreviewAttachment() }">
      <DialogContent class="max-w-5xl rounded-xl p-0">
        <DialogHeader class="border-b border-border px-4 py-3">
          <DialogTitle class="text-base">附件预览</DialogTitle>
          <DialogDescription class="truncate text-xs">
            {{ previewAttachment?.filename || '附件' }}
          </DialogDescription>
        </DialogHeader>
        <div class="relative h-[76vh] bg-slate-100 dark:bg-zinc-950">
          <div v-if="previewLoading" class="absolute inset-0 z-10 flex items-center justify-center bg-background/70 text-sm text-muted-foreground">
            <Loader2 class="mr-2 h-4 w-4 animate-spin" />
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
            <Download class="h-3.5 w-3.5" />
            下载原文件
          </Button>
          <Button class="h-8 rounded-lg text-xs" @click="closePreviewAttachment">
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog :open="Boolean(pendingDownload)" @update:open="(open) => { if (!open) pendingDownload = null }">
      <DialogContent class="max-w-md rounded-xl">
        <DialogHeader>
          <DialogTitle>确认下载附件</DialogTitle>
          <DialogDescription>
            {{ pendingDownload?.type === 'all' ? '本次将打包下载邮件附件。' : '此附件需要确认后再下载。' }}
          </DialogDescription>
        </DialogHeader>
        <div class="grid gap-3 text-sm">
          <div v-if="pendingDownload?.attachment" class="rounded-lg border border-border bg-muted/40 p-3">
            <div class="truncate font-medium">{{ pendingDownload.attachment.filename }}</div>
            <div class="mt-1 text-xs text-muted-foreground">
              {{ pendingDownload.attachment.contentType || '未知类型' }} / {{ formatAttachmentSize(pendingDownload.attachment.size) }}
            </div>
          </div>
          <div v-else class="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
            可下载 {{ downloadableAttachments.length }} 个附件，跳过 {{ downloadAllSkippedCount }} 个。
          </div>
          <div class="grid gap-1.5">
            <div v-for="reason in pendingDownloadReasons" :key="reason" class="flex gap-2 text-xs text-amber-700 dark:text-amber-300">
              <ShieldAlert class="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{{ reason }}</span>
            </div>
          </div>
        </div>
        <DialogFooter class="gap-2">
          <Button variant="outline" class="h-8 rounded-lg text-xs" @click="pendingDownload = null">取消</Button>
          <Button class="h-8 rounded-lg bg-indigo-500 text-xs text-white hover:bg-indigo-600" @click="confirmPendingDownload">确认下载</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </main>
</template>
