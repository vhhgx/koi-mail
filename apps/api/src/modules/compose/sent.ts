import type Router from '@koa/router'
import {
  buildSentMessageWhere,
  normalizeSentMessageFilters,
  sentMessageInclude,
  serializeSentMessage,
  serializeSentMessages,
} from '../../../../../server/utils/sent-messages.js'
import { createHttpError } from '../../shared/errors.js'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAccountPermission } from '../../shared/permissions.js'
import { requireUser } from '../../shared/session.js'
import { runRetrySentBridge } from '../../bridges/send.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerComposeSent(router: Router) {
  router.get('/api/sent', async (ctx) => {
    const user = await requireUser(ctx)
    const query = normalizeSentMessageFilters(ctx.query)
    const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canSend')

    if (query.accountId) {
      await requireAccountPermission(ctx, query.accountId, 'canSend')
    } else if (authorizedAccountIds && !authorizedAccountIds.length) {
      ctx.body = { messages: [] }
      return
    }

    const messages = await prisma.sentMessage.findMany({
      where: buildSentMessageWhere(query, authorizedAccountIds),
      orderBy: { sentAt: 'desc' },
      take: query.take,
      include: sentMessageInclude,
    })

    ctx.body = {
      messages: await serializeSentMessages(messages),
    }
  })

  router.post('/api/sent/:id/retry', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) {
      throw createHttpError(400, '已发送邮件 ID 不能为空', 'SENT_MESSAGE_ID_REQUIRED')
    }

    const message = await prisma.sentMessage.findUnique({
      where: { id },
      select: { accountId: true },
    })
    if (!message) {
      throw createHttpError(404, '已发送邮件不存在', 'SENT_MESSAGE_NOT_FOUND')
    }
    const user = await requireAccountPermission(ctx, message.accountId, 'canSend')

    try {
      const result = await runRetrySentBridge(id)
      const partial = 'partial' in result && result.partial
      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user.id,
        actorEmail: user.email,
        action: partial ? 'mail.retry.partial' : 'mail.retry.success',
        status: partial ? 'partial' : 'success',
        errorSummary: 'warning' in result ? result.warning : null,
        targetType: 'sentMessage',
        targetId: id,
        accountId: message.accountId,
      })
      const updatedMessage = await prisma.sentMessage.findUniqueOrThrow({
        where: { id },
        include: sentMessageInclude,
      })
      ctx.body = {
        message: await serializeSentMessage(updatedMessage),
        result,
      }
    } catch (error) {
      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user.id,
        actorEmail: user.email,
        action: 'mail.retry.failure',
        targetType: 'sentMessage',
        targetId: id,
        accountId: message.accountId,
        status: 'failure',
        errorSummary: error instanceof Error ? error.message : '重试发送失败',
      })
      throw error
    }
  })
}
