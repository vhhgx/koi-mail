import { formatEmailDate } from '~/composables/useMailFormatters'
import type { ComposeState, DraftMessageItem } from '~/types/mail'

export function createEmptyCompose(): ComposeState {
  return {
    draftId: '',
    to: '',
    cc: '',
    bcc: '',
    subject: '',
    bodyText: '',
    bodyHtml: '',
    attachments: [],
    inReplyTo: undefined,
    references: [],
  }
}

const COMPOSE_RECOVERY_KEY = 'lumina-compose-recovery-v1'
const COMPOSE_RECOVERY_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const MAX_ATTACHMENT_COUNT = 20
const MAX_ATTACHMENT_BYTES = 100 * 1024 * 1024
const MAX_TOTAL_ATTACHMENT_BYTES = 200 * 1024 * 1024
const MAX_ATTACHMENT_FILENAME_LENGTH = 255
const MAX_CONCURRENT_ATTACHMENT_UPLOADS = 2
let attachmentClientIdSequence = 0
const HIGH_RISK_ATTACHMENT_EXTENSIONS = new Set([
  'com',
  'cpl',
  'dll',
  'exe',
  'hta',
  'jse',
  'lnk',
  'msi',
  'pif',
  'scr',
  'vbs',
  'wsf',
])
const HIGH_RISK_ATTACHMENT_MIME_PREFIXES = ['application/x-msdownload', 'application/x-msdos-program']
const SCRIPT_ATTACHMENT_EXTENSIONS = new Set(['app', 'bat', 'cmd', 'dmg', 'jar', 'js', 'ps1', 'py', 'sh'])
const SCRIPT_ATTACHMENT_MIME_PREFIXES = ['application/x-sh', 'application/x-bat', 'text/x-shellscript']
const WATCH_ATTACHMENT_EXTENSIONS = new Set(['7z', 'docm', 'gz', 'iso', 'rar', 'tar', 'xlsm', 'zip'])
const WATCH_ATTACHMENT_CONTENT_TYPES = new Set([
  'application/gzip',
  'application/vnd.ms-excel.sheet.macroenabled.12',
  'application/vnd.ms-word.document.macroenabled.12',
  'application/x-7z-compressed',
  'application/x-iso9660-image',
  'application/x-rar-compressed',
  'application/x-tar',
  'application/zip',
])

export type ComposeRecoverySnapshot = {
  version: 1
  savedAt: string
  composeAccountId: string | null
  selectedAccountId: string | null
  compose: ComposeState
}

export type ComposeRecoveryConflict = {
  localSavedAt: string
  localSavedAtLabel: string
  localSubject: string
  localTo: string
  localAttachmentCount: number
  serverUpdatedAt: string
  serverUpdatedAtLabel: string
  serverSubject: string
  serverTo: string
  serverAttachmentCount: number
  serverDraft: DraftMessageItem
}

export type UploadProgressSnapshot = {
  progress: number
  loaded: number
  total: number
  speedBytesPerSecond: number
  remainingSeconds: number | null
}

export function hasComposeContent(compose: ComposeState) {
  return Boolean(
    compose.to
    || compose.cc
    || compose.bcc
    || compose.subject
    || compose.bodyText
    || compose.bodyHtml
    || compose.attachments.length,
  )
}

export function findRecoveryServerDraft(snapshot: ComposeRecoverySnapshot, drafts: DraftMessageItem[]) {
  const draftId = snapshot.compose.draftId
  if (draftId) {
    const matchingDraft = drafts.find((draft) => draft.id === draftId)
    if (matchingDraft) return matchingDraft
  }

  const accountId = snapshot.composeAccountId ?? snapshot.selectedAccountId
  return drafts
    .filter((draft) => !accountId || draft.accountId === accountId)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())[0] ?? null
}

export function isRecoveredComposeEquivalentToDraft(local: ComposeState, server: DraftMessageItem) {
  return normalizeDraftText(local.to) === normalizeDraftText(server.to)
    && normalizeDraftText(local.cc) === normalizeDraftText(server.cc)
    && normalizeDraftText(local.bcc) === normalizeDraftText(server.bcc)
    && normalizeDraftText(local.subject) === normalizeDraftText(server.subject)
    && normalizeDraftText(local.bodyText) === normalizeDraftText(server.bodyText)
    && normalizeDraftText(local.bodyHtml) === normalizeDraftText(server.bodyHtml)
    && getComposeAttachmentIds(local).join('|') === getDraftAttachmentIds(server).join('|')
}

export function createRecoveryConflict(snapshot: ComposeRecoverySnapshot, serverDraft: DraftMessageItem): ComposeRecoveryConflict {
  return {
    localSavedAt: snapshot.savedAt,
    localSavedAtLabel: formatEmailDate(snapshot.savedAt),
    localSubject: snapshot.compose.subject || '（无主题）',
    localTo: snapshot.compose.to || '（无收件人）',
    localAttachmentCount: snapshot.compose.attachments.length,
    serverUpdatedAt: serverDraft.updatedAt,
    serverUpdatedAtLabel: formatEmailDate(serverDraft.updatedAt),
    serverSubject: serverDraft.subject || '（无主题）',
    serverTo: serverDraft.to || '（无收件人）',
    serverAttachmentCount: serverDraft.attachments?.length ?? 0,
    serverDraft,
  }
}

export function normalizeDraftText(value: string | null | undefined) {
  return (value ?? '').trim()
}

export function getComposeAttachmentIds(compose: ComposeState) {
  return compose.attachments
    .map((attachment) => attachment.id)
    .filter((id): id is string => Boolean(id))
    .sort()
}

export function getDraftAttachmentIds(draft: DraftMessageItem) {
  return (draft.attachments ?? [])
    .map((attachment) => attachment.id)
    .filter((id): id is string => Boolean(id))
    .sort()
}

export function readComposeRecoverySnapshot(): ComposeRecoverySnapshot | null {
  if (!import.meta.client) return null

  try {
    const parsed = JSON.parse(localStorage.getItem(COMPOSE_RECOVERY_KEY) || 'null') as Partial<ComposeRecoverySnapshot> | null
    if (!parsed || parsed.version !== 1 || !parsed.savedAt || !parsed.compose) {
      return null
    }

    const savedAt = new Date(parsed.savedAt)
    if (!Number.isFinite(savedAt.getTime()) || Date.now() - savedAt.getTime() > COMPOSE_RECOVERY_MAX_AGE_MS) {
      return null
    }

    return {
      version: 1,
      savedAt: parsed.savedAt,
      composeAccountId: typeof parsed.composeAccountId === 'string' ? parsed.composeAccountId : null,
      selectedAccountId: typeof parsed.selectedAccountId === 'string' ? parsed.selectedAccountId : null,
      compose: sanitizeRecoveredCompose(parsed.compose as ComposeState),
    }
  } catch {
    return null
  }
}

export function writeComposeRecoverySnapshot(snapshot: ComposeRecoverySnapshot) {
  if (!import.meta.client) return

  try {
    localStorage.setItem(COMPOSE_RECOVERY_KEY, JSON.stringify({
      ...snapshot,
      compose: sanitizeRecoveredCompose(snapshot.compose),
    } satisfies ComposeRecoverySnapshot))
  } catch {
    // Local recovery is best-effort; server drafts remain the durable path.
  }
}

export function clearComposeRecoverySnapshot() {
  if (!import.meta.client) return
  localStorage.removeItem(COMPOSE_RECOVERY_KEY)
}

export function sanitizeRecoveredCompose(value: ComposeState): ComposeState {
  return {
    draftId: typeof value.draftId === 'string' ? value.draftId : '',
    to: typeof value.to === 'string' ? value.to : '',
    cc: typeof value.cc === 'string' ? value.cc : '',
    bcc: typeof value.bcc === 'string' ? value.bcc : '',
    subject: typeof value.subject === 'string' ? value.subject : '',
    bodyText: typeof value.bodyText === 'string' ? value.bodyText : '',
    bodyHtml: typeof value.bodyHtml === 'string' ? value.bodyHtml : '',
    inReplyTo: typeof value.inReplyTo === 'string' ? value.inReplyTo : undefined,
    references: Array.isArray(value.references) ? value.references.filter((item): item is string => typeof item === 'string') : [],
    attachments: Array.isArray(value.attachments)
      ? value.attachments
          .filter((attachment) => attachment && typeof attachment.filename === 'string' && typeof attachment.id === 'string')
          .map((attachment) => ({
            ...attachment,
            clientId: typeof attachment.clientId === 'string' ? attachment.clientId : createAttachmentClientId(),
            contentBase64: undefined,
            status: attachment.status === 'blocked' ? 'blocked' : 'saved',
            progress: 100,
            canRetry: false,
          }))
      : [],
  }
}

export function mapStoredAttachmentToCompose(attachment: {
  id?: string
  filename: string
  contentType: string
  size: number | null
  downloadable?: boolean
  downloadUnavailableReason?: string | null
  scanStatus?: string | null
  scanVerdict?: string | null
  scanDetail?: string | null
  pdfPageCount?: number | null
  previewStatus?: string | null
  previewError?: string | null
}): ComposeState['attachments'][number] {
  const risk = classifyAttachmentRisk(attachment.filename, attachment.contentType)
  return {
    clientId: createAttachmentClientId(),
    id: attachment.id,
    filename: attachment.filename,
    contentType: attachment.contentType,
    size: attachment.size ?? 0,
    downloadable: attachment.downloadable,
    downloadUnavailableReason: attachment.downloadUnavailableReason,
    scanStatus: attachment.scanStatus,
    scanVerdict: attachment.scanVerdict,
    scanDetail: attachment.scanDetail,
    pdfPageCount: attachment.pdfPageCount,
    previewStatus: attachment.previewStatus,
    previewError: attachment.previewError,
    status: attachment.scanStatus === 'infected' ? 'blocked' : 'saved',
    error: attachment.scanStatus === 'infected' ? attachment.scanDetail || '安全扫描发现风险，已阻止发送' : '',
    canRetry: false,
    progress: 100,
    ...risk,
  }
}

export function validateAttachmentFile(file: File, currentCount: number, currentTotal: number) {
  const filename = file.name || 'attachment'
  if (currentCount + 1 > MAX_ATTACHMENT_COUNT) {
    return `附件数量不能超过 ${MAX_ATTACHMENT_COUNT} 个`
  }
  if (filename.length > MAX_ATTACHMENT_FILENAME_LENGTH) {
    return `文件名不能超过 ${MAX_ATTACHMENT_FILENAME_LENGTH} 个字符`
  }
  if (file.size <= 0) {
    return '附件为空'
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return `单个附件不能超过 ${formatBytes(MAX_ATTACHMENT_BYTES)}`
  }
  if (currentTotal + file.size > MAX_TOTAL_ATTACHMENT_BYTES) {
    return `附件总大小不能超过 ${formatBytes(MAX_TOTAL_ATTACHMENT_BYTES)}`
  }
  return ''
}

export function classifyAttachmentRisk(filename: string, contentType: string) {
  const extension = getFileExtension(filename)
  const normalizedContentType = contentType.toLowerCase()

  if (
    HIGH_RISK_ATTACHMENT_EXTENSIONS.has(extension)
    || HIGH_RISK_ATTACHMENT_MIME_PREFIXES.some((prefix) => normalizedContentType.startsWith(prefix))
  ) {
    return {
      riskLevel: 'danger' as const,
      riskReason: '高危可执行程序，将被安全策略拦截',
    }
  }

  if (
    SCRIPT_ATTACHMENT_EXTENSIONS.has(extension)
    || SCRIPT_ATTACHMENT_MIME_PREFIXES.some((prefix) => normalizedContentType.startsWith(prefix))
  ) {
    return {
      riskLevel: 'warning' as const,
      riskReason: '脚本类附件：发送前请确认来源和收件人，部分邮箱可能拒收，建议按需打包压缩',
    }
  }

  if (WATCH_ATTACHMENT_EXTENSIONS.has(extension) || WATCH_ATTACHMENT_CONTENT_TYPES.has(normalizedContentType)) {
    return {
      riskLevel: 'warning' as const,
      riskReason: '压缩包或宏文档可能包含可执行内容',
    }
  }

  return {}
}

export function getFileExtension(filename: string) {
  const lastSegment = filename.toLowerCase().split(/[\\/]/).pop() ?? ''
  const dotIndex = lastSegment.lastIndexOf('.')
  return dotIndex >= 0 ? lastSegment.slice(dotIndex + 1) : ''
}

export function getAttachmentRetryKey(attachment: Pick<ComposeState['attachments'][number], 'clientId' | 'filename' | 'size' | 'contentType'>) {
  if (attachment.clientId) return attachment.clientId
  return `${attachment.filename}:${attachment.size}:${attachment.contentType}`
}

export function createAttachmentClientId() {
  attachmentClientIdSequence += 1
  return `attachment-${Date.now().toString(36)}-${attachmentClientIdSequence.toString(36)}`
}

export async function runLimitedAttachmentUploads(total: number, upload: (index: number) => Promise<void>) {
  let nextIndex = 0
  const workerCount = Math.min(MAX_CONCURRENT_ATTACHMENT_UPLOADS, total)
  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (nextIndex < total) {
      const index = nextIndex
      nextIndex += 1
      await upload(index)
    }
  }))
}

export function textToHtml(value: string) {
  // 与后端 real-mail.ts 的 textToHtmlBlocks 保持同规则（含 CRLF 归一化与首尾修剪）。
  const escaped = escapeHtml(value.replace(/\r\n?/g, '\n').trim())
  if (!escaped) return ''
  return escaped.split(/\n{2,}/).map((block) => `<p>${block.replace(/\n/g, '<br>')}</p>`).join('')
}

export function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

export function formatBytes(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${Math.round(bytes / 1024 / 1024)}MB`
    : `${Math.round(bytes / 1024)}KB`
}

export function formatUploadSpeed(bytesPerSecond: number) {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return ''
  if (bytesPerSecond >= 1024 * 1024) {
    return `${(bytesPerSecond / 1024 / 1024).toFixed(1)}MB/s`
  }
  if (bytesPerSecond >= 1024) {
    return `${Math.round(bytesPerSecond / 1024)}KB/s`
  }
  return `${Math.round(bytesPerSecond)}B/s`
}

export function formatDuration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return ''
  const rounded = Math.ceil(seconds)
  if (rounded < 60) return `${rounded}s`
  const minutes = Math.floor(rounded / 60)
  const remainder = rounded % 60
  return remainder ? `${minutes}m${remainder}s` : `${minutes}m`
}

export function formatTime(value: string) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return date.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function uploadAttachmentFile(accountId: string, file: File, onProgress?: (progress: UploadProgressSnapshot) => void) {
  const form = new FormData()
  form.set('accountId', accountId)
  form.set('file', file, file.name || 'attachment')
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now()

  return new Promise<{
    id?: string
    filename: string
    contentType: string
    size: number | null
    downloadable?: boolean
    downloadUnavailableReason?: string | null
    scanStatus?: string | null
    scanVerdict?: string | null
    scanDetail?: string | null
    pdfPageCount?: number | null
    previewStatus?: string | null
    previewError?: string | null
  }>((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('POST', '/api/attachments')
    request.withCredentials = true
    request.setRequestHeader('x-lumina-action', 'true')

    request.upload.addEventListener('progress', (event) => {
      if (!event.lengthComputable) return
      const elapsedSeconds = Math.max(0.25, ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt) / 1000)
      const speedBytesPerSecond = event.loaded / elapsedSeconds
      const remainingBytes = Math.max(0, event.total - event.loaded)
      onProgress?.({
        progress: Math.max(1, Math.round((event.loaded / event.total) * 100)),
        loaded: event.loaded,
        total: event.total,
        speedBytesPerSecond,
        remainingSeconds: speedBytesPerSecond > 0 ? remainingBytes / speedBytesPerSecond : null,
      })
    })
    request.upload.addEventListener('load', () => {
      onProgress?.({
        progress: 100,
        loaded: file.size,
        total: file.size,
        speedBytesPerSecond: 0,
        remainingSeconds: 0,
      })
    })
    request.addEventListener('load', () => {
      const contentType = request.getResponseHeader('content-type') ?? ''
      const payload = contentType.includes('application/json')
        ? safeJsonParse(request.responseText)
        : { error: { message: request.responseText || '附件上传失败' } }

      if (request.status < 200 || request.status >= 300) {
        reject(createUploadError(payload, request.statusText || '附件上传失败'))
        return
      }

      const attachment = (payload as { attachment?: {
        id?: string
        filename: string
        contentType: string
        size: number | null
        downloadable?: boolean
        downloadUnavailableReason?: string | null
        scanStatus?: string | null
        scanVerdict?: string | null
        scanDetail?: string | null
        pdfPageCount?: number | null
        previewStatus?: string | null
        previewError?: string | null
      } }).attachment
      if (!attachment?.id) {
        reject(new Error('附件上传失败'))
        return
      }
      resolve(attachment)
    })
    request.addEventListener('error', () => reject(new Error('附件上传失败')))
    request.addEventListener('abort', () => reject(new Error('附件上传已取消')))
    request.send(form)
  })
}

export function safeJsonParse(value: string) {
  try {
    return JSON.parse(value || '{}')
  } catch {
    return {}
  }
}

export function createUploadError(payload: unknown, fallback: string) {
  if (payload && typeof payload === 'object') {
    const record = payload as { error?: { message?: string }, message?: string }
    return new Error(record.error?.message || record.message || fallback)
  }
  return new Error(fallback)
}

