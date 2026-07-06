import { retrySentMessage } from '../../../utils/real-mail'
import { createApiError, throwNotFoundForMissingRecord } from '../../../utils/route-errors'
import { prisma } from '../../../utils/prisma'
import { requireAccountPermission } from '../../../utils/auth'
import { auditFailure, auditSuccess, errorSummary } from '../../../utils/audit'
import { sentMessageInclude, serializeSentMessage } from '../../../utils/sent-messages'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createApiError(400, 'SENT_MESSAGE_ID_REQUIRED', '已发送邮件 ID 不能为空')
  }

  const message = await prisma.sentMessage.findUnique({
    where: { id },
    select: { accountId: true },
  })
  if (!message) {
    throw createApiError(404, 'SENT_MESSAGE_NOT_FOUND', '已发送邮件不存在')
  }
  const user = await requireAccountPermission(event, message.accountId, 'canSend')

  try {
    const result = await retrySentMessage(id)
      .catch((error) => throwNotFoundForMissingRecord(error, '已发送邮件不存在', 'SENT_MESSAGE_NOT_FOUND'))
    await auditSuccess(event, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'mail.retry.success',
      targetType: 'sentMessage',
      targetId: id,
      accountId: message.accountId,
    })
    const updatedMessage = await prisma.sentMessage.findUniqueOrThrow({
      where: { id },
      include: sentMessageInclude,
    })
    return {
      message: await serializeSentMessage(updatedMessage),
      result,
    }
  } catch (error) {
    await auditFailure(event, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'mail.retry.failure',
      targetType: 'sentMessage',
      targetId: id,
      accountId: message.accountId,
      errorSummary: errorSummary(error),
    })
    throw error
  }
})
