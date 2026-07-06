import { prisma } from '../../utils/prisma'
import { assertWritableAccount } from '../../utils/message-list-validation'
import { normalizeDraftPatchPayload } from '../../utils/message-validation'
import { createApiError, throwNotFoundForMissingRecord } from '../../utils/route-errors'
import { requireAccountPermission } from '../../utils/auth'
import { attachDraftAttachmentIds, attachmentRecordsToMetadata, getAttachmentContentHash, inspectAttachmentPreview, replaceDraftAttachments, scanAttachmentContent } from '../../utils/attachments'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  const body = await readBody(event)

  if (!id) {
    throw createApiError(400, 'DRAFT_ID_REQUIRED', '草稿 ID 不能为空')
  }

  const draftPayload = normalizeDraftPatchPayload(body)
  const existing = await prisma.draftMessage.findUnique({
    where: { id },
    select: { accountId: true },
  })
  if (!existing) {
    throw createApiError(404, 'DRAFT_NOT_FOUND', '草稿不存在')
  }
  await requireAccountPermission(event, existing.accountId, 'canSend')
  if (draftPayload.accountId) {
    await requireAccountPermission(event, draftPayload.accountId, 'canSend')
    await assertWritableAccount(draftPayload.accountId)
  }
  const { attachments, ...draftData } = draftPayload
  const nextAccountId = draftPayload.accountId ?? existing.accountId

  const draft = await prisma.draftMessage.update({
    where: { id },
    data: draftData,
  }).catch((error) => throwNotFoundForMissingRecord(error, '草稿不存在', 'DRAFT_NOT_FOUND'))
  const keptAttachmentIds = Array.isArray(body?.draftAttachmentIds)
    ? body.draftAttachmentIds.filter((value: unknown) => typeof value === 'string')
    : null

  if (attachments && keptAttachmentIds) {
    await prisma.mailAttachment.deleteMany({
      where: {
        draftMessageId: draft.id,
        id: { notIn: keptAttachmentIds },
      },
    })
    for (const attachment of attachments) {
      const scan = await scanAttachmentContent(attachment.filename, attachment.contentType, attachment.content)
      const preview = inspectAttachmentPreview(attachment.filename, attachment.contentType, attachment.content)
      await prisma.mailAttachment.create({
        data: {
          accountId: nextAccountId,
          draftMessageId: draft.id,
          source: 'draft',
          filename: attachment.filename,
          contentType: attachment.contentType,
          size: attachment.size,
          content: attachment.content,
          contentHash: getAttachmentContentHash(attachment.content),
          ...scan,
          ...preview,
        },
      })
    }
  } else if (attachments) {
    await replaceDraftAttachments(draft.id, nextAccountId, attachments)
  } else if (keptAttachmentIds) {
    await prisma.mailAttachment.deleteMany({
      where: {
        draftMessageId: draft.id,
        id: { notIn: keptAttachmentIds },
      },
    })
  }
  if (keptAttachmentIds) {
    await attachDraftAttachmentIds(draft.id, nextAccountId, keptAttachmentIds)
  }
  const updatedDraft = await prisma.draftMessage.findUniqueOrThrow({
    where: { id: draft.id },
    include: { attachments: true },
  })

  return { draft: { ...updatedDraft, attachments: attachmentRecordsToMetadata(updatedDraft.attachments) } }
})
