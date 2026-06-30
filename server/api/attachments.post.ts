import { auditFailure, auditSuccess, errorSummary } from '../utils/audit'
import { requireAccountPermission } from '../utils/auth'
import { createUploadedDraftAttachment, attachmentRecordsToMetadata } from '../utils/attachments'
import { assertWritableAccount } from '../utils/message-list-validation'
import { createApiError } from '../utils/route-errors'

export default defineEventHandler(async (event) => {
  const form = await readMultipartFormData(event)
  if (!form?.length) {
    throw createApiError(400, 'ATTACHMENT_UPLOAD_REQUIRED', '请选择要上传的附件')
  }

  const accountId = getFormValue(form, 'accountId')
  const file = form.find((part) => part.name === 'file' && part.data?.length)
  if (!accountId) {
    throw createApiError(400, 'ACCOUNT_ID_REQUIRED', '发件邮箱不能为空')
  }
  if (!file?.data?.length) {
    throw createApiError(400, 'ATTACHMENT_UPLOAD_REQUIRED', '请选择要上传的附件')
  }

  const user = await requireAccountPermission(event, accountId, 'canSend')
  try {
    await assertWritableAccount(accountId)
    const attachment = await createUploadedDraftAttachment(accountId, {
      filename: file.filename || 'attachment',
      contentType: file.type || 'application/octet-stream',
      size: file.data.length,
      contentBase64: Buffer.from(file.data).toString('base64'),
    })

    await auditSuccess(event, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'attachment.upload',
      targetType: 'mailAttachment',
      targetId: attachment.id,
      accountId,
      metadata: {
        filename: attachment.filename,
        contentType: attachment.contentType,
        size: attachment.size,
      },
    })

    return { attachment: attachmentRecordsToMetadata([attachment])[0] }
  } catch (error) {
    await auditFailure(event, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'attachment.upload',
      accountId,
      errorSummary: errorSummary(error),
      metadata: {
        filename: file.filename || null,
        contentType: file.type || null,
        size: file.data.length,
      },
    })
    throw error
  }
})

function getFormValue(form: Awaited<ReturnType<typeof readMultipartFormData>>, name: string) {
  const part = form?.find((item) => item.name === name)
  return part?.data ? Buffer.from(part.data).toString('utf8').trim() : ''
}
