import type Koa from 'koa'
import { normalizeAttachmentIds } from '../../../../../server/utils/attachments.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { attachDraftAttachmentIdsLocal, replaceDraftAttachmentsLocal } from '../attachments/drafts.js'
import { mapAttachmentRecord } from '../attachments/serializer.js'
import { normalizeOutgoingAttachmentsLocal } from '../attachments/validation.js'
import { assertWritableAccount, normalizeDraftCreatePayload } from '../compose/validation.js'
import { auditAgentSuccessLocal } from './audit.js'
import { normalizeAgentMessageInput } from './message-validation.js'
import { resolveAgentAccountForActionLocal } from './permissions.js'
import type { AgentIdentity } from './types.js'

export async function createAgentDraft(ctx: Koa.Context, agent: AgentIdentity, args: Record<string, unknown>, channel: 'agent' | 'mcp') {
  const input = normalizeAgentMessageInput(args)
  const accountResolution = await resolveAgentAccountForActionLocal(ctx, agent, input.accountId, 'canSend')
  await assertWritableAccount(accountResolution.accountId)
  const payload = normalizeDraftCreatePayload({ ...input, accountId: accountResolution.accountId })
  const attachments = normalizeOutgoingAttachmentsLocal(args.attachments)

  const draft = await prisma.draftMessage.create({
    data: payload,
    include: { attachments: true },
  })
  await replaceDraftAttachmentsLocal(draft.id, draft.accountId, attachments)
  const uploadedAttachmentIds = normalizeAttachmentIds(args.draftAttachmentIds ?? [])
  if (uploadedAttachmentIds.length) {
    await attachDraftAttachmentIdsLocal(draft.id, draft.accountId, uploadedAttachmentIds)
  }
  const updatedDraft = await prisma.draftMessage.findUniqueOrThrow({
    where: { id: draft.id },
    include: { attachments: true },
  })

  await auditAgentSuccessLocal(ctx, agent, {
    action: channel === 'agent' ? 'agent.draft.create' : 'mcp.create_draft',
    targetType: 'draftMessage',
    targetId: draft.id,
    accountId: payload.accountId,
    metadata: {
      ...(channel === 'agent' ? { to: payload.to, subject: payload.subject } : {}),
      attachmentCount: attachments.length + uploadedAttachmentIds.length,
    },
  })

  return {
    draft: {
      ...updatedDraft,
      attachments: updatedDraft.attachments.map((attachment) => mapAttachmentRecord(attachment as unknown as Record<string, unknown>)),
    },
    accountResolution,
  }
}
