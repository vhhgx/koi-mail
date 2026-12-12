import type Router from '@koa/router'
import { assertDedicatedAgentAccount } from '../accounts/dedicated.js'
import { createHttpError } from '../../shared/errors.js'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { normalizeRulePayload } from './validation.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireUser } from '../../shared/session.js'
import { runRulesBridge } from '../../bridges/rules.js'
import { serializeRule, serializeRuleExecution } from './serializer.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerRulesRoutes(router: Router) {
  router.get('/api/rules', async (ctx) => {
    const user = await requireUser(ctx)
    const rules = await prisma.mailRule.findMany({
      where: { userId: user.id },
      include: { executions: { select: { id: true } } },
      orderBy: { createdAt: 'asc' },
    })

    ctx.body = { rules: rules.map(serializeRule) }
  })

  router.post('/api/rules', async (ctx) => {
    const user = await requireUser(ctx)
    const payload = normalizeRulePayload(ctx.request.body)
    await assertDedicatedAgentAccount(ctx, payload.assignToAgentAccountId)

    const rule = await prisma.mailRule.create({
      data: {
        userId: user.id,
        name: payload.name,
        status: payload.status,
        fromContains: payload.fromContains,
        toContains: payload.toContains,
        subjectContains: payload.subjectContains,
        hasAttachment: payload.hasAttachment,
        addLabelsJson: JSON.stringify(payload.addLabels),
        archive: payload.archive,
        markRead: payload.markRead,
        flag: payload.flag,
        assignToAgentAccountId: payload.assignToAgentAccountId,
      },
      include: { executions: { select: { id: true } } },
    })

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'rule.create',
      targetType: 'mailRule',
      targetId: rule.id,
    })

    ctx.body = { rule: serializeRule(rule) }
  })

  router.patch('/api/rules/:id', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '规则 ID 不能为空', 'RULE_ID_REQUIRED')

    const existing = await prisma.mailRule.findUnique({ where: { id } })
    if (!existing) throw createHttpError(404, '规则不存在', 'RULE_NOT_FOUND')
    if (existing.userId !== user.id) throw createHttpError(403, '没有该规则的操作权限', 'RULE_PERMISSION_REQUIRED')

    const payload = normalizeRulePayload(ctx.request.body)
    await assertDedicatedAgentAccount(ctx, payload.assignToAgentAccountId)
    const rule = await prisma.mailRule.update({
      where: { id },
      data: {
        name: payload.name,
        status: payload.status,
        fromContains: payload.fromContains,
        toContains: payload.toContains,
        subjectContains: payload.subjectContains,
        hasAttachment: payload.hasAttachment,
        addLabelsJson: JSON.stringify(payload.addLabels),
        archive: payload.archive,
        markRead: payload.markRead,
        flag: payload.flag,
        assignToAgentAccountId: payload.assignToAgentAccountId,
      },
      include: { executions: { select: { id: true } } },
    })

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'rule.update',
      targetType: 'mailRule',
      targetId: rule.id,
    })

    ctx.body = { rule: serializeRule(rule) }
  })

  router.delete('/api/rules/:id', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '规则 ID 不能为空', 'RULE_ID_REQUIRED')

    const existing = await prisma.mailRule.findUnique({ where: { id } })
    if (!existing) throw createHttpError(404, '规则不存在', 'RULE_NOT_FOUND')
    if (existing.userId !== user.id) throw createHttpError(403, '没有该规则的操作权限', 'RULE_PERMISSION_REQUIRED')

    await prisma.mailRule.delete({ where: { id } })
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'rule.delete',
      targetType: 'mailRule',
      targetId: id,
    })

    ctx.body = { ok: true }
  })

  router.post('/api/rules/run', async (ctx) => {
    const user = await requireUser(ctx)
    const result = await runRulesBridge(user.id)

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'rule.run',
      targetType: 'mailRule',
      metadata: result,
    })

    ctx.body = result
  })

  router.get('/api/rule-executions', async (ctx) => {
    const user = await requireUser(ctx)
    const rules = await prisma.mailRule.findMany({
      where: { userId: user.id },
      select: { id: true },
    })
    const ruleIds = rules.map((rule) => rule.id)
    if (!ruleIds.length) {
      ctx.body = { executions: [] }
      return
    }

    const executions = await prisma.mailRuleExecution.findMany({
      where: { ruleId: { in: ruleIds }, accountId: { in: await getAuthorizedAccountIds(user) } },
      orderBy: { matchedAt: 'desc' },
      take: 100,
      include: {
        rule: { select: { name: true } },
        email: { select: { subject: true, fromAddress: true } },
      },
    })

    ctx.body = { executions: executions.map(serializeRuleExecution) }
  })
}
