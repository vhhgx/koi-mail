import { auditFailure, auditSuccess, errorSummary } from '../../utils/audit'
import { requireAccountPermission, requireUser } from '../../utils/auth'
import {
  ingestForwardedMessageToDedicatedMailbox,
  normalizeForwardedMessagePayload,
} from '../../utils/agent-dedicated-forwarding'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const payload = normalizeForwardedMessagePayload(await readBody(event))
  await requireAccountPermission(event, payload.targetAccountId, 'canWrite')

  try {
    const result = await ingestForwardedMessageToDedicatedMailbox(payload)

    await auditSuccess(event, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: result.created ? 'email.agent_dedicated.forward_ingest' : 'email.agent_dedicated.forward_ingest.skipped',
      targetType: 'email',
      targetId: result.emailId,
      accountId: payload.targetAccountId,
      metadata: {
        targetAccountEmail: result.targetAccount.email,
        defaultAgentAppId: result.targetAccount.defaultAgentAppId,
        created: result.created,
        skipped: result.skipped,
        externalId: payload.externalId,
        sourceProvider: payload.sourceProvider,
        sourceMailbox: payload.sourceMailbox,
        originalRecipient: payload.originalRecipient,
        messageId: payload.messageId,
      },
    })

    return {
      ok: true,
      created: result.created,
      skipped: result.skipped,
      emailId: result.emailId,
      targetAccount: {
        id: result.targetAccount.id,
        email: result.targetAccount.email,
        defaultAgentAppId: result.targetAccount.defaultAgentAppId,
      },
    }
  } catch (error) {
    await auditFailure(event, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'email.agent_dedicated.forward_ingest',
      targetType: 'account',
      targetId: payload.targetAccountId,
      accountId: payload.targetAccountId,
      errorSummary: errorSummary(error),
      metadata: {
        externalId: payload.externalId,
        sourceProvider: payload.sourceProvider,
        sourceMailbox: payload.sourceMailbox,
        originalRecipient: payload.originalRecipient,
        messageId: payload.messageId,
      },
    })
    throw error
  }
})
