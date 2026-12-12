import type Koa from 'koa'
import { assertMailboxAccess } from '../../../../server/utils/auth.js'
import { createHttpError } from './errors.js'
import { prisma } from '../../../../server/utils/prisma.js'
import { requireUser } from './session.js'

export async function requireAccountPermission(ctx: Koa.Context, accountId: string, permission: 'canRead' | 'canWrite' | 'canSend' = 'canRead') {
  const user = await requireUser(ctx)
  await assertMailboxAccess(user, accountId, permission)
  return user
}

export async function requireEmailPermission(ctx: Koa.Context, emailId: string, permission: 'canRead' | 'canWrite' | 'canSend' = 'canRead') {
  const email = await prisma.email.findUnique({
    where: { id: emailId },
    select: { accountId: true },
  })

  if (!email) {
    throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')
  }

  const user = await requireAccountPermission(ctx, email.accountId, permission)
  return { user, accountId: email.accountId }
}
