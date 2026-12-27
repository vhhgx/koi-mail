import type { MailAttachment, Prisma } from '@prisma/client'
import type { Attachment } from 'mailparser'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, stat, unlink, writeFile } from 'node:fs/promises'
import { createConnection } from 'node:net'
import { dirname, resolve, sep } from 'node:path'
import { prisma } from './prisma.js'
import { createApiError } from './route-errors.js'
import { getCachedSystemSettings } from './system-settings.js'

export const MAX_ATTACHMENT_COUNT = 20
export const MAX_ATTACHMENT_BYTES = 100 * 1024 * 1024
export const MAX_TOTAL_ATTACHMENT_BYTES = 200 * 1024 * 1024
// 超过此体积的收件附件落盘而非塞进 SQLite BLOB；必须显著小于 MAX_ATTACHMENT_BYTES，
// 否则该分支永远走不到，大附件会全部进数据库。
export const MAX_INCOMING_STORED_ATTACHMENT_BYTES = 8 * 1024 * 1024
export const MAX_INCOMING_ATTACHMENT_COUNT = 50
export const MAX_INCOMING_TOTAL_BYTES = 200 * 1024 * 1024
// 原始邮件按 RFC822 传输，附件经 base64 膨胀约 4/3：单个 100MB 附件 ≈ 137MB，
// 上限必须留出膨胀余量，否则会误拒 76–100MB 的合法附件。
export const MAX_INCOMING_MESSAGE_BYTES = 150 * 1024 * 1024
export const MAX_ATTACHMENT_FILENAME_LENGTH = 255
export const MAX_ATTACHMENT_CONTENT_TYPE_LENGTH = 120
const MAX_PDF_SCAN_BYTES = 16 * 1024 * 1024

export type AttachmentMetadata = {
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
}

export type StoredAttachmentInput = {
  filename: string
  contentType: string
  size: number
  content: Buffer | null
  contentId?: string | null
  disposition?: string | null
}

export type OutgoingAttachmentInput = {
  filename: string
  contentType: string
  size: number
  contentBase64: string
}

export type OutgoingAttachment = OutgoingAttachmentInput & {
  content: Buffer
}

export type AttachmentSummary = {
  attachmentCount: number
  attachmentTotalBytes: number
  attachments: Array<{
    filename: string
    contentType: string
    size: number
  }>
}

export type ScanResult = {
  scanStatus: 'clean' | 'infected' | 'skipped'
  scanVerdict: string
  scanDetail: string | null
  scannedAt: Date
}

type PreviewMetadata = {
  pdfPageCount: number | null
  previewStatus: 'ready' | 'error' | 'unavailable' | null
  previewError: string | null
}

export type ClamAvConfig = {
  host: string
  port: number
  timeoutMs: number
  failClosed: boolean
}

export function normalizeOutgoingAttachments(value: unknown): OutgoingAttachment[] {
  if (value == null) {
    return []
  }
  if (!Array.isArray(value)) {
    throw createApiError(400, 'ATTACHMENTS_INVALID', '附件必须是数组')
  }
  if (value.length > MAX_ATTACHMENT_COUNT) {
    throw createApiError(400, 'ATTACHMENTS_TOO_MANY', `附件数量不能超过 ${MAX_ATTACHMENT_COUNT} 个`, { max: MAX_ATTACHMENT_COUNT })
  }

  let total = 0
  return value.map((item, index) => {
    if (!item || typeof item !== 'object') {
      throw createApiError(400, 'ATTACHMENT_INVALID', `附件 ${index + 1} 格式不正确`, { index })
    }

    const record = item as Record<string, unknown>
    const filename = normalizeFilename(record.filename)
    const contentType = normalizeContentType(record.contentType)
    const contentBase64 = normalizeBase64(record.contentBase64)
    const content = Buffer.from(contentBase64, 'base64')
    const declaredSize = typeof record.size === 'number' && Number.isFinite(record.size)
      ? Math.trunc(record.size)
      : content.length

    if (content.length <= 0) {
      throw createApiError(400, 'ATTACHMENT_EMPTY', `附件 ${filename} 为空`, { filename })
    }
    if (declaredSize !== content.length) {
      throw createApiError(400, 'ATTACHMENT_SIZE_MISMATCH', `附件 ${filename} 大小不一致`, { filename })
    }
    if (content.length > MAX_ATTACHMENT_BYTES) {
      throw createApiError(400, 'ATTACHMENT_TOO_LARGE', `附件 ${filename} 超过 ${formatBytes(MAX_ATTACHMENT_BYTES)} 限制`, { filename, maxBytes: MAX_ATTACHMENT_BYTES })
    }

    total += content.length
    if (total > MAX_TOTAL_ATTACHMENT_BYTES) {
      throw createApiError(400, 'ATTACHMENTS_TOTAL_TOO_LARGE', `附件总大小不能超过 ${formatBytes(MAX_TOTAL_ATTACHMENT_BYTES)}`, { maxBytes: MAX_TOTAL_ATTACHMENT_BYTES })
    }

    return {
      filename,
      contentType,
      size: content.length,
      contentBase64,
      content,
    }
  })
}

export async function createUploadedDraftAttachment(accountId: string, input: OutgoingAttachmentInput) {
  const [attachment] = normalizeOutgoingAttachments([input])
  const contentHash = getAttachmentContentHash(attachment.content)
  const scan = await scanAttachmentContent(attachment.filename, attachment.contentType, attachment.content)
  const preview = inspectAttachmentPreview(attachment.filename, attachment.contentType, attachment.content)

  const existing = await prisma.mailAttachment.findFirst({
    where: {
      accountId,
      source: 'draft',
      draftMessageId: null,
      contentHash,
      size: attachment.size,
      content: { not: null },
    },
    orderBy: { createdAt: 'desc' },
  })

  if (existing) {
    return await prisma.mailAttachment.update({
      where: { id: existing.id },
      data: {
        filename: attachment.filename,
        contentType: attachment.contentType,
        ...scan,
        ...preview,
      },
    })
  }

  return await prisma.mailAttachment.create({
    data: {
      accountId,
      source: 'draft',
      filename: attachment.filename,
      contentType: attachment.contentType,
      size: attachment.size,
      content: toPrismaBytes(attachment.content),
      contentHash,
      ...scan,
      ...preview,
    },
  })
}

export async function attachDraftAttachmentIds(draftMessageId: string, accountId: string, ids: string[]) {
  const normalizedIds = normalizeAttachmentIds(ids)
  if (!normalizedIds.length) return []

  const records = await prisma.mailAttachment.findMany({
    where: {
      id: { in: normalizedIds },
      accountId,
      source: 'draft',
      OR: [
        { draftMessageId },
        { draftMessageId: null },
      ],
    },
  })
  assertAttachmentIdsFound(normalizedIds, records.map((record) => record.id))

  await prisma.mailAttachment.updateMany({
    where: {
      id: { in: normalizedIds },
      accountId,
      source: 'draft',
    },
    data: { draftMessageId },
  })

  return records
}

export async function getOutgoingAttachmentsByIds(accountId: string, ids: string[]) {
  const normalizedIds = normalizeAttachmentIds(ids)
  if (!normalizedIds.length) return []

  const records = await prisma.mailAttachment.findMany({
    where: {
      id: { in: normalizedIds },
      accountId,
      source: 'draft',
    },
    select: {
      id: true,
      filename: true,
      contentType: true,
      size: true,
      content: true,
      scanStatus: true,
      scanVerdict: true,
      scanDetail: true,
    },
  })
  assertAttachmentIdsFound(normalizedIds, records.map((record) => record.id))

  const attachments = attachmentRecordsToOutgoing(records)
  if (attachments.length !== normalizedIds.length) {
    throw createApiError(400, 'ATTACHMENT_CONTENT_UNAVAILABLE', '部分附件内容不可用')
  }
  assertOutgoingAttachmentLimits(attachments)
  return attachments
}

/**
 * 收件附件来自完全不可信的外部发件人：超出单个/总量上限的附件只保留元数据、
 * 丢弃内容，避免把数 GB 数据写进 SQLite 或撑爆内存。size 一律取实际字节数，
 * 不信任邮件里声明的大小。
 */
export function prepareIncomingAttachments(attachments: Attachment[]): StoredAttachmentInput[] {
  let total = 0
  return attachments.slice(0, MAX_INCOMING_ATTACHMENT_COUNT).map((attachment, index) => {
    const content = Buffer.isBuffer(attachment.content) ? attachment.content : Buffer.from(attachment.content || '')
    const size = content.length
    const withinTotal = total + size <= MAX_INCOMING_TOTAL_BYTES
    const keepContent = size > 0 && size <= MAX_ATTACHMENT_BYTES && withinTotal
    if (keepContent) total += size
    return {
      filename: normalizeFilename(attachment.filename || `attachment-${index + 1}`),
      contentType: normalizeContentType(attachment.contentType),
      size,
      content: keepContent ? content : null,
      contentId: attachment.cid || null,
      disposition: attachment.contentDisposition || null,
    }
  })
}

export async function replaceEmailAttachments(emailId: string, accountId: string, attachments: StoredAttachmentInput[]) {
  const previous = await prisma.mailAttachment.findMany({
    where: { emailId },
    select: { contentPath: true },
  })
  const storedPaths: string[] = []
  const records: Prisma.MailAttachmentCreateManyInput[] = []
  const metadata: AttachmentMetadata[] = []

  try {
    for (const attachment of attachments) {
      if (!attachment.content) {
        metadata.push(toMetadata(attachment, null))
        continue
      }

      const id = randomUUID()
      const scan = await scanAttachmentContent(attachment.filename, attachment.contentType, attachment.content)
      const preview = inspectAttachmentPreview(attachment.filename, attachment.contentType, attachment.content)
      const contentPath = attachment.size > MAX_INCOMING_STORED_ATTACHMENT_BYTES
        ? await storeAttachmentContent(accountId, attachment.content)
        : null
      if (contentPath) storedPaths.push(contentPath)
      records.push({
        id,
        accountId,
        emailId,
        source: 'incoming',
        filename: attachment.filename,
        contentType: attachment.contentType,
        size: attachment.size,
        content: contentPath ? null : toPrismaBytes(attachment.content),
        contentPath,
        contentHash: getAttachmentContentHash(attachment.content),
        ...scan,
        ...preview,
        contentId: attachment.contentId,
        disposition: attachment.disposition,
      })
      metadata.push({
        ...toMetadata(attachment, id),
        scanStatus: scan.scanStatus,
        scanVerdict: scan.scanVerdict,
        scanDetail: scan.scanDetail,
      })
    }

    await prisma.$transaction(async (transaction) => {
      await transaction.mailAttachment.deleteMany({ where: { emailId } })
      if (records.length) {
        await transaction.mailAttachment.createMany({ data: records })
      }
      // attachmentsJson 必须与附件行同事务写入，否则中途崩溃会留下两者不一致的邮件。
      await transaction.email.update({
        where: { id: emailId },
        data: { attachmentsJson: JSON.stringify(metadata) },
      })
    })
  } catch (error) {
    await removeStoredAttachmentContents(storedPaths)
    throw error
  }

  await removeStoredAttachmentContents(previous.map((attachment) => attachment.contentPath))
  return metadata
}

export async function replaceDraftAttachments(draftMessageId: string, accountId: string, attachments: OutgoingAttachment[]) {
  await prisma.mailAttachment.deleteMany({ where: { draftMessageId } })

  for (const attachment of attachments) {
    const scan = await scanAttachmentContent(attachment.filename, attachment.contentType, attachment.content)
    const preview = inspectAttachmentPreview(attachment.filename, attachment.contentType, attachment.content)
    await prisma.mailAttachment.create({
      data: {
        accountId,
        draftMessageId,
        source: 'draft',
        filename: attachment.filename,
        contentType: attachment.contentType,
        size: attachment.size,
        content: toPrismaBytes(attachment.content),
        contentHash: getAttachmentContentHash(attachment.content),
        ...scan,
        ...preview,
      },
    })
  }
}

export async function prepareSentAttachmentRecords(accountId: string, attachments: OutgoingAttachment[]): Promise<Prisma.MailAttachmentCreateManyInput[]> {
  const records: Prisma.MailAttachmentCreateManyInput[] = []
  for (const attachment of attachments) {
    const scan = await scanAttachmentContent(attachment.filename, attachment.contentType, attachment.content)
    assertAttachmentScanAllowsUse({ filename: attachment.filename, ...scan })
    const preview = inspectAttachmentPreview(attachment.filename, attachment.contentType, attachment.content)
    records.push({
      accountId,
      source: 'outgoing',
      filename: attachment.filename,
      contentType: attachment.contentType,
      size: attachment.size,
      content: toPrismaBytes(attachment.content),
      contentHash: getAttachmentContentHash(attachment.content),
      ...scan,
      ...preview,
    })
  }
  return records
}

export async function replaceSentAttachments(sentMessageId: string, accountId: string, attachments: OutgoingAttachment[]) {
  const records = await prepareSentAttachmentRecords(accountId, attachments)
  await prisma.$transaction(async (transaction) => {
    await transaction.mailAttachment.deleteMany({ where: { sentMessageId } })
    if (records.length) {
      await transaction.mailAttachment.createMany({
        data: records.map((record) => ({ ...record, sentMessageId })),
      })
    }
  })
}

export function attachmentRecordsToMetadata(records: Pick<MailAttachment, 'id' | 'filename' | 'contentType' | 'size' | 'content' | 'contentPath' | 'scanStatus' | 'scanVerdict' | 'scanDetail' | 'pdfPageCount' | 'previewStatus' | 'previewError'>[]): AttachmentMetadata[] {
  const maxBytes = getCachedSystemSettings().maxAttachmentDownloadBytes
  return records.map((record) => ({
    id: record.id,
    filename: record.filename,
    contentType: record.contentType,
    size: record.size,
    downloadable: Boolean(record.content || record.contentPath) && record.size <= maxBytes && record.scanStatus === 'clean',
    downloadUnavailableReason: getDownloadUnavailableReason(Boolean(record.content || record.contentPath), record.size, maxBytes, record.scanStatus),
    scanStatus: record.scanStatus,
    scanVerdict: record.scanVerdict,
    scanDetail: record.scanDetail,
    pdfPageCount: record.pdfPageCount,
    previewStatus: record.previewStatus,
    previewError: record.previewError,
  }))
}

export function attachmentRecordsToOutgoing(records: Pick<MailAttachment, 'filename' | 'contentType' | 'size' | 'content' | 'scanStatus' | 'scanVerdict' | 'scanDetail'>[]): OutgoingAttachment[] {
  return records
    .filter((record) => record.content)
    .map((record) => {
      assertAttachmentScanAllowsUse(record)
      const content = Buffer.from(record.content as Buffer)
      return {
        filename: record.filename,
        contentType: record.contentType,
        size: record.size,
        contentBase64: content.toString('base64'),
        content,
      }
    })
}

export function outgoingAttachmentsToMetadata(attachments: OutgoingAttachment[]): AttachmentMetadata[] {
  return attachments.map((attachment) => ({
    filename: attachment.filename,
    contentType: attachment.contentType,
    size: attachment.size,
    downloadable: true,
    downloadUnavailableReason: null,
    ...inspectAttachmentPreview(attachment.filename, attachment.contentType, attachment.content),
  }))
}

export function assertAttachmentScanAllowsUse(record: Pick<MailAttachment, 'filename' | 'scanStatus' | 'scanVerdict' | 'scanDetail'>) {
  if (record.scanStatus !== 'clean') {
    throw createApiError(400, record.scanStatus === 'infected' ? 'ATTACHMENT_SECURITY_BLOCKED' : 'ATTACHMENT_SCAN_INCOMPLETE', `附件 ${record.filename} 未通过安全扫描`, {
      filename: record.filename,
      scanVerdict: record.scanVerdict,
      scanDetail: record.scanDetail,
    })
  }
}

export async function readStoredAttachmentContent(record: Pick<MailAttachment, 'content' | 'contentPath'>) {
  if (record.content) return Buffer.from(record.content)
  if (!record.contentPath) return null
  const path = resolveAttachmentStoragePath(record.contentPath)
  return await readFile(path).catch(() => null)
}

/** 按需只取单条附件内容，避免列表查询把整批 SQLite BLOB 先读进内存。 */
export async function readAttachmentContentById(id: string) {
  const record = await prisma.mailAttachment.findUnique({
    where: { id },
    select: { content: true, contentPath: true },
  })
  if (!record) return null
  return await readStoredAttachmentContent(record)
}

export async function removeStoredAttachmentContents(contentPaths: Array<string | null | undefined>) {
  await Promise.all(contentPaths.map((contentPath) => removeStoredAttachmentContent(contentPath)))
}

export async function cleanupOrphanedAttachmentFiles(options: { now?: Date; gracePeriodMs?: number } = {}) {
  const root = getAttachmentStorageRoot()
  const gracePeriodMs = options.gracePeriodMs ?? 24 * 60 * 60 * 1000
  const cutoff = (options.now ?? new Date()).getTime() - gracePeriodMs
  const referenced = new Set((await prisma.mailAttachment.findMany({
    where: { contentPath: { not: null } },
    select: { contentPath: true },
  })).flatMap((record) => record.contentPath ? [record.contentPath] : []))

  const entries = await readdir(root, { recursive: true, withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  let removedFiles = 0
  let removedBytes = 0
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const absolutePath = resolve(entry.parentPath, entry.name)
    const relativePath = absolutePath.slice(root.length + 1).split(sep).join('/')
    if (referenced.has(relativePath)) continue
    const fileStat = await stat(absolutePath).catch(() => null)
    if (!fileStat || fileStat.mtimeMs > cutoff) continue
    await unlink(absolutePath).catch(() => undefined)
    removedFiles += 1
    removedBytes += fileStat.size
  }
  return { removedFiles, removedBytes }
}

export function summarizeOutgoingAttachments(attachments: OutgoingAttachment[]): AttachmentSummary {
  return {
    attachmentCount: attachments.length,
    attachmentTotalBytes: attachments.reduce((total, attachment) => total + attachment.size, 0),
    attachments: attachments.map((attachment) => ({
      filename: attachment.filename,
      contentType: attachment.contentType,
      size: attachment.size,
    })),
  }
}

export function normalizeAttachmentIds(ids: unknown) {
  if (!Array.isArray(ids)) {
    throw createApiError(400, 'ATTACHMENT_IDS_INVALID', '附件 ID 必须是数组')
  }
  if (ids.length > MAX_ATTACHMENT_COUNT) {
    throw createApiError(400, 'ATTACHMENTS_TOO_MANY', `附件数量不能超过 ${MAX_ATTACHMENT_COUNT} 个`, { max: MAX_ATTACHMENT_COUNT })
  }

  return [...new Set(ids.map((id: unknown) => typeof id === 'string' ? id.trim() : '').filter(Boolean))]
}

function assertAttachmentIdsFound(requestedIds: string[], foundIds: string[]) {
  const found = new Set(foundIds)
  const missing = requestedIds.filter((id) => !found.has(id))
  if (missing.length) {
    throw createApiError(400, 'ATTACHMENT_REFERENCE_INVALID', '附件不存在、无权使用或不属于当前发件邮箱', { ids: missing })
  }
}

export function assertOutgoingAttachmentLimits(attachments: OutgoingAttachment[]) {
  if (attachments.length > MAX_ATTACHMENT_COUNT) {
    throw createApiError(400, 'ATTACHMENTS_TOO_MANY', `附件数量不能超过 ${MAX_ATTACHMENT_COUNT} 个`, { max: MAX_ATTACHMENT_COUNT })
  }
  let total = 0
  for (const attachment of attachments) {
    if (attachment.size > MAX_ATTACHMENT_BYTES) {
      throw createApiError(400, 'ATTACHMENT_TOO_LARGE', `附件 ${attachment.filename} 超过 ${formatBytes(MAX_ATTACHMENT_BYTES)} 限制`, { filename: attachment.filename, maxBytes: MAX_ATTACHMENT_BYTES })
    }
    total += attachment.size
  }
  if (total > MAX_TOTAL_ATTACHMENT_BYTES) {
    throw createApiError(400, 'ATTACHMENTS_TOTAL_TOO_LARGE', `附件总大小不能超过 ${formatBytes(MAX_TOTAL_ATTACHMENT_BYTES)}`, { maxBytes: MAX_TOTAL_ATTACHMENT_BYTES })
  }
}

function toMetadata(attachment: StoredAttachmentInput, id: string | null): AttachmentMetadata {
  const preview = inspectAttachmentPreview(attachment.filename, attachment.contentType, attachment.content)
  return {
    ...(id ? { id } : {}),
    filename: attachment.filename,
    contentType: attachment.contentType,
    size: Number.isFinite(attachment.size) ? attachment.size : null,
    downloadable: Boolean(id),
    downloadUnavailableReason: id ? null : '内容不可用',
    ...preview,
  }
}

export function inspectAttachmentPreview(filename: string, contentType: string, content: Buffer | null): PreviewMetadata {
  if (!isPdfAttachment(filename, contentType)) {
    return { pdfPageCount: null, previewStatus: null, previewError: null }
  }
  if (!content) {
    return { pdfPageCount: null, previewStatus: 'unavailable', previewError: 'PDF 内容未保存，无法预览' }
  }
  if (content.length > MAX_PDF_SCAN_BYTES) {
    return { pdfPageCount: null, previewStatus: 'unavailable', previewError: `PDF 超过 ${formatBytes(MAX_PDF_SCAN_BYTES)}，未解析页数，仍可下载原文件` }
  }
  const pageCount = extractPdfPageCount(content)
  if (pageCount > 0) {
    return { pdfPageCount: pageCount, previewStatus: 'ready', previewError: null }
  }
  return { pdfPageCount: null, previewStatus: 'error', previewError: '无法解析 PDF 页数，仍可下载原文件' }
}

export function isPdfAttachment(filename: string, contentType: string) {
  return contentType.toLowerCase().split(';')[0].trim() === 'application/pdf'
    || filename.toLowerCase().endsWith('.pdf')
}

export function extractPdfPageCount(content: Buffer) {
  const head = content.subarray(0, Math.min(content.length, 1024)).toString('latin1')
  if (!head.includes('%PDF-')) return 0

  const text = content.toString('latin1')
  const pageRefs = new Set<string>()
  const objectPattern = /(\d+)\s+\d+\s+obj\b([\s\S]*?)endobj/g
  let match: RegExpExecArray | null
  while ((match = objectPattern.exec(text))) {
    const objectBody = match[2]
    if (/\/Type\s*\/Page\b/.test(objectBody) && !/\/Type\s*\/Pages\b/.test(objectBody)) {
      pageRefs.add(match[1])
    }
  }
  if (pageRefs.size) return pageRefs.size

  const directMatches = text.match(/\/Type\s*\/Page\b(?!s)/g)
  return directMatches?.length ?? 0
}

function getDownloadUnavailableReason(hasContent: boolean, size: number | null, maxBytes: number, scanStatus?: string | null) {
  if (!hasContent) return '内容不可用'
  if (scanStatus === 'infected') return '安全扫描发现风险'
  if (scanStatus !== 'clean') return '安全扫描尚未完成'
  if (typeof size === 'number' && size > maxBytes) return `超过系统下载上限 ${formatBytes(maxBytes)}`
  return null
}

async function storeAttachmentContent(accountId: string, content: Buffer) {
  const accountDirectory = createHash('sha256').update(accountId).digest('hex').slice(0, 24)
  const relativePath = `${accountDirectory}/${randomUUID()}.bin`
  const path = resolveAttachmentStoragePath(relativePath)
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  await writeFile(path, content, { flag: 'wx', mode: 0o600 })
  return relativePath
}

export async function deleteAttachmentFile(contentPath: string) {
  try {
    await unlink(resolveAttachmentStoragePath(contentPath))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}

async function removeStoredAttachmentContent(contentPath: string | null | undefined) {
  if (!contentPath) return
  await unlink(resolveAttachmentStoragePath(contentPath)).catch(() => undefined)
}

function resolveAttachmentStoragePath(relativePath: string) {
  const root = getAttachmentStorageRoot()
  const path = resolve(root, relativePath)
  if (!path.startsWith(`${root}${sep}`)) {
    throw new Error('Attachment storage path escapes configured root')
  }
  return path
}

export function getAttachmentStorageRoot() {
  return resolve(process.env.ATTACHMENT_STORAGE_DIR?.trim() || defaultAttachmentStorageDirectory())
}

function defaultAttachmentStorageDirectory() {
  return process.env.NODE_ENV === 'production' ? '/data/attachments' : 'prisma/attachments'
}

export async function scanAttachmentContent(filename: string, contentType: string, content: Buffer | null): Promise<ScanResult> {
  const localScan = scanAttachmentWithLocalPolicy(filename, contentType, content)
  if (localScan.scanStatus !== 'clean') return localScan

  const clamAvConfig = getClamAvConfig(process.env)
  if (!clamAvConfig || !content) return localScan

  try {
    return await scanAttachmentWithClamAv(content, clamAvConfig)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return {
      scanStatus: clamAvConfig.failClosed ? 'infected' : 'skipped',
      scanVerdict: 'external_scan_failed',
      scanDetail: `ClamAV 扫描失败：${detail}`,
      scannedAt: new Date(),
    }
  }
}

const BLOCKED_EXECUTABLE_EXTENSIONS = new Set([
  'com', 'cpl', 'dll', 'exe', 'hta', 'jse', 'lnk', 'msi', 'pif', 'scr', 'vbs', 'wsf',
  'bat', 'cmd', 'ps1', 'psm1', 'psd1', 'vbe', 'js', 'wsh', 'msc', 'reg', 'jar',
  'iso', 'img', 'vhd', 'vhdx', 'udf', 'docm', 'xlsm', 'pptm', 'xlam', 'ppam',
  'appref-ms', 'application', 'gadget', 'msh', 'msh1', 'msh2', 'mshxml',
])

const BLOCKED_CONTENT_TYPE_PREFIXES = [
  'application/x-msdownload',
  'application/x-msdos-program',
  'application/x-sh',
  'application/x-bat',
  'application/x-powershell',
  'application/java-archive',
  'application/x-iso9660-image',
]

export function isBlockedAttachmentType(filename: string, contentType: string) {
  const normalizedContentType = contentType.toLowerCase()
  return BLOCKED_EXECUTABLE_EXTENSIONS.has(getFileExtension(filename))
    || BLOCKED_CONTENT_TYPE_PREFIXES.some((prefix) => normalizedContentType.startsWith(prefix))
    || normalizedContentType.includes('macroenabled')
}

function scanAttachmentWithLocalPolicy(filename: string, contentType: string, content: Buffer | null): ScanResult {
  const scannedAt = new Date()
  if (!content) {
    return {
      scanStatus: 'skipped',
      scanVerdict: 'content_unavailable',
      scanDetail: '附件内容未保存，无法扫描',
      scannedAt,
    }
  }

  if (isBlockedAttachmentType(filename, contentType)) {
    return {
      scanStatus: 'infected',
      scanVerdict: 'blocked_file_type',
      scanDetail: '附件属于高危可执行程序，已被安全策略拦截',
      scannedAt,
    }
  }

  if (content.includes(Buffer.from('EICAR-STANDARD-ANTIVIRUS-TEST-FILE'))) {
    return {
      scanStatus: 'infected',
      scanVerdict: 'eicar_test_signature',
      scanDetail: '检测到 EICAR 测试病毒签名',
      scannedAt,
    }
  }

  return {
    scanStatus: 'clean',
    scanVerdict: 'local_policy_clean',
    scanDetail: null,
    scannedAt,
  }
}

function getClamAvConfig(env: NodeJS.ProcessEnv): ClamAvConfig | null {
  const scanner = env.KOI_ATTACHMENT_SCANNER?.trim().toLowerCase()
  if (scanner && scanner !== 'clamav') return null

  const host = env.KOI_CLAMAV_HOST?.trim() || (scanner === 'clamav' ? '127.0.0.1' : '')
  if (!host) return null

  const port = Number(env.KOI_CLAMAV_PORT ?? 3310)
  const timeoutMs = Number(env.KOI_CLAMAV_TIMEOUT_MS ?? 10_000)
  if (!Number.isFinite(port) || port <= 0 || port > 65_535) {
    throw new Error('KOI_CLAMAV_PORT 必须是 1 到 65535 之间的数字')
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120_000) {
    throw new Error('KOI_CLAMAV_TIMEOUT_MS 必须在 1000 到 120000 之间')
  }

  return {
    host,
    port,
    timeoutMs,
    failClosed: env.KOI_CLAMAV_FAIL_CLOSED !== 'false',
  }
}

export function scanAttachmentWithClamAv(content: Buffer, config: ClamAvConfig): Promise<ScanResult> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host: config.host, port: config.port })
    const timer = setTimeout(() => {
      socket.destroy()
      reject(new Error('ClamAV 扫描超时'))
    }, config.timeoutMs)
    const chunks: Buffer[] = []

    socket.on('connect', () => {
      socket.write('zINSTREAM\0')
      socket.write(uint32be(content.length))
      socket.write(content)
      socket.write(uint32be(0))
    })
    socket.on('data', (chunk) => {
      chunks.push(Buffer.from(chunk))
    })
    socket.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    socket.on('end', () => {
      clearTimeout(timer)
      const response = Buffer.concat(chunks).toString('utf8').replace(/\0+$/, '').trim()
      if (!response) {
        reject(new Error('ClamAV 返回空响应'))
        return
      }
      if (/\bOK$/i.test(response)) {
        resolve({
          scanStatus: 'clean',
          scanVerdict: 'clamav_clean',
          scanDetail: response,
          scannedAt: new Date(),
        })
        return
      }

      const foundMatch = /:\s*(.+)\s+FOUND$/i.exec(response)
      if (foundMatch) {
        resolve({
          scanStatus: 'infected',
          scanVerdict: 'clamav_infected',
          scanDetail: foundMatch[1] || response,
          scannedAt: new Date(),
        })
        return
      }

      reject(new Error(`ClamAV 返回无法识别：${response}`))
    })
  })
}

function uint32be(value: number) {
  const buffer = Buffer.alloc(4)
  buffer.writeUInt32BE(value)
  return buffer
}

function getFileExtension(filename: string) {
  const lastSegment = filename.toLowerCase().split(/[\\/]/).pop() ?? ''
  const dotIndex = lastSegment.lastIndexOf('.')
  return dotIndex >= 0 ? lastSegment.slice(dotIndex + 1) : ''
}

function normalizeFilename(value: unknown) {
  const normalized = typeof value === 'string' && value.trim()
    ? value.trim().replace(/[\\/\u0000-\u001f\u007f]/g, '_')
    : 'attachment'

  return normalized.slice(0, MAX_ATTACHMENT_FILENAME_LENGTH)
}

function normalizeContentType(value: unknown) {
  const normalized = typeof value === 'string' && value.trim()
    ? value.trim().toLowerCase()
    : 'application/octet-stream'

  if (!/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i.test(normalized)) {
    return 'application/octet-stream'
  }

  return normalized.slice(0, MAX_ATTACHMENT_CONTENT_TYPE_LENGTH)
}

function normalizeBase64(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) {
    throw createApiError(400, 'ATTACHMENT_CONTENT_REQUIRED', '附件内容不能为空')
  }

  const normalized = value.trim()
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(normalized) || normalized.length % 4 !== 0) {
    throw createApiError(400, 'ATTACHMENT_CONTENT_INVALID', '附件内容不是有效的 base64')
  }

  return normalized
}

export function getAttachmentContentHash(content: Buffer) {
  return createHash('sha256').update(content).digest('hex')
}

function toPrismaBytes(content: Buffer): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(content)
}

function formatBytes(bytes: number) {
  return `${Math.round(bytes / 1024 / 1024)}MB`
}
