import type Router from '@koa/router'
import { createHttpError } from '../../shared/errors.js'
import { asRecord } from '../../shared/request.js'
import { requireAgent } from './auth.js'
import { executeConfirmedMessage, loadReplySource, replyAgentMessage, sendAgentMessage } from './delivery.js'
import { createAgentDraft } from './drafts.js'
import { requireAgentEmailPermission } from './permissions.js'

function optionalString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

export function registerAgentsCompose(router: Router) {
  router.post('/api/agent/drafts', async (ctx) => {
    const agent = await requireAgent(ctx)
    ctx.body = await createAgentDraft(ctx, agent, asRecord(ctx.request.body), 'agent')
  })

  router.post('/api/agent/send', async (ctx) => {
    const agent = await requireAgent(ctx)
    const body = asRecord(ctx.request.body)
    const operationId = optionalString(body.operationId)
    const delivery = { ctx, agent, channel: 'agent' as const }
    ctx.body = operationId
      ? await executeConfirmedMessage(delivery, operationId)
      : await sendAgentMessage(delivery, body)
  })

  router.post('/api/agent/messages/:id/reply', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '邮件 ID 不能为空', 'EMAIL_ID_REQUIRED')
    const { agent } = await requireAgentEmailPermission(ctx, id, 'canRead')
    const body = asRecord(ctx.request.body)
    const operationId = optionalString(body.operationId)
    const source = await loadReplySource(id)
    const delivery = { ctx, agent, channel: 'agent' as const, source }
    ctx.body = operationId
      ? await executeConfirmedMessage(delivery, operationId)
      : await replyAgentMessage(delivery, body, optionalString(body.accountId), () => ({
          to: optionalString(body.to),
          subject: optionalString(body.subject),
        }))
  })
}
