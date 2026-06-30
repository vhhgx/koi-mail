import { prisma } from '../utils/prisma'
import { assertWritableAccount } from '../utils/message-list-validation'
import { normalizeDraftPayload } from '../utils/message-validation'
import { requireAccountPermission } from '../utils/auth'
import { attachDraftAttachmentIds, attachmentRecordsToMetadata, replaceDraftAttachments } from '../utils/attachments'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const draftPayload = normalizeDraftPayload(body)
  await requireAccountPermission(event, draftPayload.accountId, 'canSend')
  await assertWritableAccount(draftPayload.accountId)
  const { attachments, ...draftData } = draftPayload

  const draft = await prisma.draftMessage.create({
    data: draftData,
    include: { attachments: true },
  })
  await replaceDraftAttachments(draft.id, draft.accountId, attachments)
  if (Array.isArray(body?.draftAttachmentIds)) {
    await attachDraftAttachmentIds(
      draft.id,
      draft.accountId,
      body.draftAttachmentIds.filter((value: unknown) => typeof value === 'string'),
    )
  }
  const updatedDraft = await prisma.draftMessage.findUniqueOrThrow({
    where: { id: draft.id },
    include: { attachments: true },
  })

  return { draft: { ...updatedDraft, attachments: attachmentRecordsToMetadata(updatedDraft.attachments) } }
})
