import { assertAgentAccountPermission, auditAgentSuccess, requireAgent } from '../../../utils/agent-auth'
import { createUploadedDraftAttachment, attachmentRecordsToMetadata } from '../../../utils/attachments'
import { auditFailure, errorSummary } from '../../../utils/audit'
import { assertWritableAccount } from '../../../utils/message-list-validation'
import { createApiError } from '../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const agent = await requireAgent(event)
  const body = await readBody(event)
  const accountId = typeof body?.accountId === 'string' ? body.accountId.trim() : ''
  if (!accountId) {
    throw createApiError(400, 'ACCOUNT_ID_REQUIRED', '发件邮箱不能为空')
  }
  await assertAgentAccountPermission(event, agent, accountId, 'canSend')

  try {
    await assertWritableAccount(accountId)
    const contentBase64 = typeof body?.contentBase64 === 'string' ? body.contentBase64 : ''
    const attachment = await createUploadedDraftAttachment(accountId, {
      filename: typeof body?.filename === 'string' ? body.filename : '',
      contentType: typeof body?.contentType === 'string' && body.contentType.trim()
        ? body.contentType
        : 'application/octet-stream',
      size: typeof body?.size === 'number' && Number.isFinite(body.size)
        ? Math.trunc(body.size)
        : Buffer.from(contentBase64, 'base64').length,
      contentBase64,
    })

    await auditAgentSuccess(event, agent, {
      action: 'agent.attachment.upload',
      targetType: 'mailAttachment',
      targetId: attachment.id,
      accountId,
      metadata: {
        filename: attachment.filename,
        contentType: attachment.contentType,
        size: attachment.size,
        scanStatus: attachment.scanStatus,
        previewStatus: attachment.previewStatus,
      },
    })

    return { attachment: attachmentRecordsToMetadata([attachment])[0] }
  } catch (error) {
    await auditFailure(event, {
      actorType: 'agent',
      actorId: agent.id,
      actorEmail: agent.name,
      action: 'agent.attachment.upload',
      accountId,
      errorSummary: errorSummary(error),
      metadata: {
        filename: typeof body?.filename === 'string' ? body.filename : null,
        contentType: typeof body?.contentType === 'string' ? body.contentType : null,
        size: typeof body?.size === 'number' ? body.size : null,
      },
    })
    throw error
  }
})
