import type Koa from 'koa'
import { createHttpError } from '../../shared/errors.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAccountPermission } from '../../shared/permissions.js'

export async function assertDedicatedAgentAccount(ctx: Koa.Context, accountId: string | null) {
  if (!accountId) return
  await requireAccountPermission(ctx, accountId, 'canWrite')
  const account = await prisma.account.findUnique({
    where: { id: accountId },
    select: { isAgentDedicated: true },
  })
  if (!account?.isAgentDedicated) {
    throw createHttpError(400, '目标邮箱不是 Agent 专属邮箱', 'AGENT_DEDICATED_ACCOUNT_REQUIRED')
  }
}
