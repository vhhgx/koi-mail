import { auditAgentSuccess, requireAgent, resolveAgentAccountForAction } from '../../utils/agent-auth'
import { attachDraftAttachmentIds, attachmentRecordsToMetadata, normalizeAttachmentIds, replaceDraftAttachments } from '../../utils/attachments'
import { assertWritableAccount } from '../../utils/message-list-validation'
import { normalizeAgentDraftPayload, normalizeDraftPayload } from '../../utils/message-validation'
import { prisma } from '../../utils/prisma'

export default defineEventHandler(async (event) => {
  const agent = await requireAgent(event)
  const body = await readBody(event)
  const input = normalizeAgentDraftPayload(body)
  const accountResolution = await resolveAgentAccountForAction(event, agent, input.accountId, 'canSend')
  const payload = normalizeDraftPayload({ ...input, accountId: accountResolution.accountId })
  await assertWritableAccount(accountResolution.accountId)

  const { attachments, ...draftData } = payload
  const draft = await prisma.draftMessage.create({
    data: draftData,
    include: { attachments: true },
  })
  await replaceDraftAttachments(draft.id, draft.accountId, attachments)
  const uploadedAttachmentIds = normalizeAttachmentIds(body?.draftAttachmentIds ?? [])
  if (uploadedAttachmentIds.length) {
    await attachDraftAttachmentIds(draft.id, draft.accountId, uploadedAttachmentIds)
  }
  const updatedDraft = await prisma.draftMessage.findUniqueOrThrow({
    where: { id: draft.id },
    include: { attachments: true },
  })

  await auditAgentSuccess(event, agent, {
    action: 'agent.draft.create',
    targetType: 'draftMessage',
    targetId: draft.id,
    accountId: payload.accountId,
    metadata: {
      to: payload.to,
      subject: payload.subject,
      attachmentCount: attachments.length + uploadedAttachmentIds.length,
    },
  })

  return {
    draft: {
      ...updatedDraft,
      attachments: attachmentRecordsToMetadata(updatedDraft.attachments),
    },
    accountResolution,
  }
})
