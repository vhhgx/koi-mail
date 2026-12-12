import {
  assertOutgoingAttachmentLimits,
  getAttachmentContentHash,
  normalizeAttachmentIds,
  type OutgoingAttachment,
  type OutgoingAttachmentInput,
} from '../../../../../server/utils/attachments.js'
import { assertAttachmentDownloadAllowed } from './serializer.js'
import { createHttpError } from '../../shared/errors.js'
import { inspectAttachmentPreviewLocal } from './preview.js'
import { normalizeOutgoingAttachmentsLocal } from './validation.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { scanAttachmentContentLocal } from './scanner.js'

export async function replaceDraftAttachmentsLocal(draftMessageId: string, accountId: string, attachments: OutgoingAttachment[]) {
  await prisma.mailAttachment.deleteMany({ where: { draftMessageId } })
  for (const attachment of attachments) {
    const scan = await scanAttachmentContentLocal(attachment.filename, attachment.contentType, attachment.content)
    const preview = inspectAttachmentPreviewLocal(attachment.filename, attachment.contentType, attachment.content)
    await prisma.mailAttachment.create({
      data: {
        accountId,
        draftMessageId,
        source: 'draft',
        filename: attachment.filename,
        contentType: attachment.contentType,
        size: attachment.size,
        content: new Uint8Array(attachment.content),
        contentHash: getAttachmentContentHash(attachment.content),
        ...scan,
        ...preview,
      },
    })
  }
}

export async function syncDraftAttachmentsLocal(draftMessageId: string, accountId: string, body: Record<string, unknown>) {
  const hasAttachmentPayload = typeof body.attachments !== 'undefined' || typeof body.draftAttachmentIds !== 'undefined'
  if (!hasAttachmentPayload) return

  const uploadedAttachmentIds = normalizeAttachmentIds(body.draftAttachmentIds ?? [])
  const inlineAttachments = normalizeOutgoingAttachmentsLocal(body.attachments)
  const uploadedAttachments = await getOutgoingAttachmentsByIdsLocal(accountId, uploadedAttachmentIds)
  assertOutgoingAttachmentLimits([...uploadedAttachments, ...inlineAttachments])

  await prisma.mailAttachment.deleteMany({
    where: {
      draftMessageId,
      ...(uploadedAttachmentIds.length ? { id: { notIn: uploadedAttachmentIds } } : {}),
    },
  })

  if (uploadedAttachmentIds.length) {
    await attachDraftAttachmentIdsLocal(draftMessageId, accountId, uploadedAttachmentIds)
  }

  for (const attachment of inlineAttachments) {
    const scan = await scanAttachmentContentLocal(attachment.filename, attachment.contentType, attachment.content)
    const preview = inspectAttachmentPreviewLocal(attachment.filename, attachment.contentType, attachment.content)
    await prisma.mailAttachment.create({
      data: {
        accountId,
        draftMessageId,
        source: 'draft',
        filename: attachment.filename,
        contentType: attachment.contentType,
        size: attachment.size,
        content: new Uint8Array(attachment.content),
        contentHash: getAttachmentContentHash(attachment.content),
        ...scan,
        ...preview,
      },
    })
  }
}

export async function attachDraftAttachmentIdsLocal(draftMessageId: string, accountId: string, ids: string[]) {
  const normalizedIds = normalizeAttachmentIds(ids)
  if (!normalizedIds.length) return []
  const records = await prisma.mailAttachment.findMany({
    where: {
      id: { in: normalizedIds },
      accountId,
      source: 'draft',
      OR: [{ draftMessageId }, { draftMessageId: null }],
    },
  })
  const found = new Set(records.map((record) => record.id))
  const missing = normalizedIds.filter((id) => !found.has(id))
  if (missing.length) {
    throw createHttpError(400, '附件不存在、无权使用或不属于当前发件邮箱', 'ATTACHMENT_REFERENCE_INVALID', { ids: missing })
  }
  await prisma.mailAttachment.updateMany({
    where: { id: { in: normalizedIds }, accountId, source: 'draft' },
    data: { draftMessageId },
  })
  return records
}

export async function getOutgoingAttachmentsByIdsLocal(accountId: string, ids: string[]) {
  const normalizedIds = normalizeAttachmentIds(ids)
  if (!normalizedIds.length) return []
  const records = await prisma.mailAttachment.findMany({
    where: { id: { in: normalizedIds }, accountId, source: 'draft' },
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
  const found = new Set(records.map((record) => record.id))
  const missing = normalizedIds.filter((id) => !found.has(id))
  if (missing.length) {
    throw createHttpError(400, '附件不存在、无权使用或不属于当前发件邮箱', 'ATTACHMENT_REFERENCE_INVALID', { ids: missing })
  }
  const attachments = records.map((record) => {
    assertAttachmentDownloadAllowed({
      filename: record.filename,
      scanStatus: record.scanStatus,
      scanVerdict: record.scanVerdict,
      scanDetail: record.scanDetail,
    })
    if (!record.content) {
      throw createHttpError(400, '部分附件内容不可用', 'ATTACHMENT_CONTENT_UNAVAILABLE')
    }
    const content = Buffer.from(record.content)
    return {
      filename: record.filename,
      contentType: record.contentType,
      size: record.size,
      contentBase64: content.toString('base64'),
      content,
    }
  })
  assertOutgoingAttachmentLimits(attachments)
  return attachments
}

export async function createUploadedDraftAttachmentLocal(accountId: string, input: OutgoingAttachmentInput) {
  const [attachment] = normalizeOutgoingAttachmentsLocal([input])
  const contentHash = getAttachmentContentHash(attachment.content)
  const scan = await scanAttachmentContentLocal(attachment.filename, attachment.contentType, attachment.content)
  const preview = inspectAttachmentPreviewLocal(attachment.filename, attachment.contentType, attachment.content)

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
      content: new Uint8Array(attachment.content),
      contentHash,
      ...scan,
      ...preview,
    },
  })
}
