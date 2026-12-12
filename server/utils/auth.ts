import type { Prisma, User } from '@prisma/client'
import { prisma } from './prisma.js'
import { getSystemSettings } from './system-settings.js'
import { createApiError } from './route-errors.js'

export type AuthUser = Pick<User, 'id' | 'email' | 'displayName' | 'role' | 'status'>
export type MailboxPermission = { canRead: boolean, canWrite: boolean, canSend: boolean }
type Actor = Pick<AuthUser, 'id' | 'role' | 'status'>

// Personal mailboxes never inherit the instance's group or delegated grants.
// A user may share with admins without delegating credentials or ownership.
export function mailboxScope(user: Actor, permission: keyof MailboxPermission = 'canRead'): Prisma.AccountWhereInput {
  if (user.status !== 'active') return { id: { in: [] } }
  if (user.role === 'admin') {
    return { OR: [{ ownerUserId: null }, { ownerUserId: user.id },
      ...(permission === 'canRead' ? [{ adminVisible: true }] : [])] }
  }
  return { OR: [
    { ownerUserId: user.id },
    { ownerUserId: null, OR: [
      { userPermissions: { some: { userId: user.id, [permission]: true } } },
      { groupPermissions: { some: {
        [permission]: true,
        group: { status: 'active', members: { some: { userId: user.id } } },
      } } },
    ] },
  ] }
}

export async function getAuthorizedAccountIds(user: Actor, permission: keyof MailboxPermission = 'canRead') {
  if (permission === 'canSend' && user.role !== 'admin' && !(await getSystemSettings()).allowUserSend) return []
  const accounts = await prisma.account.findMany({ where: mailboxScope(user, permission), select: { id: true } })
  return accounts.map(a => a.id)
}

export async function assertMailboxAccess(user: Actor, accountId: string, permission: keyof MailboxPermission = 'canRead') {
  if (permission === 'canSend' && user.role !== 'admin' && !(await getSystemSettings()).allowUserSend) {
    throw createApiError(403, 'USER_SEND_DISABLED', '管理员已关闭普通用户发信权限')
  }
  const account = await prisma.account.findFirst({
    where: { id: accountId, ...mailboxScope(user, permission) },
    select: { ownerUserId: true, adminVisible: true },
  })
  if (!account) throw createApiError(403, 'ACCOUNT_PERMISSION_REQUIRED', '没有该邮箱的操作权限')
  return account
}

export async function mailboxActorIds(accountId: string, permission: keyof MailboxPermission) {
  const account = await prisma.account.findUnique({
    where: { id: accountId }, select: { ownerUserId: true, adminVisible: true },
  })
  if (!account) return []
  const users = await prisma.user.findMany({
    where: {
      status: 'active',
      OR: account.ownerUserId
        ? [{ id: account.ownerUserId }, ...(permission === 'canRead' && account.adminVisible ? [{ role: 'admin' }] : [])]
        : [
            { role: 'admin' },
            { mailboxPermissions: { some: { accountId, [permission]: true } } },
            { groupMemberships: { some: { group: {
              status: 'active', permissions: { some: { accountId, [permission]: true } },
            } } } },
          ],
    },
    select: { id: true },
  })
  return users.map(u => u.id)
}
