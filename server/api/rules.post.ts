import type { H3Event } from 'h3'
import { auditSuccess } from '../utils/audit'
import { requireAccountPermission, requireUser } from '../utils/auth'
import { serializeRule } from '../utils/mail-rules'
import { prisma } from '../utils/prisma'
import { normalizeRulePayload } from '../utils/rule-validation'
import { createApiError } from '../utils/route-errors'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const payload = normalizeRulePayload(await readBody(event))
  await assertDedicatedAgentAccount(event, payload.assignToAgentAccountId)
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

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'rule.create',
    targetType: 'mailRule',
    targetId: rule.id,
  })

  return { rule: serializeRule(rule) }
})

async function assertDedicatedAgentAccount(event: H3Event, accountId: string | null) {
  if (!accountId) return
  await requireAccountPermission(event, accountId, 'canWrite')
  const account = await prisma.account.findUnique({
    where: { id: accountId },
    select: { isAgentDedicated: true },
  })
  if (!account?.isAgentDedicated) {
    throw createApiError(400, 'AGENT_DEDICATED_ACCOUNT_REQUIRED', '目标邮箱不是 Agent 专属邮箱')
  }
}
