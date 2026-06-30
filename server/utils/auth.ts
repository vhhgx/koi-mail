import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import type { H3Event } from 'h3'
import type { User } from '@prisma/client'
import { prisma } from './prisma'
import { createApiError } from './route-errors'
import { getCachedSystemSettings } from './system-settings'

const scrypt = promisify(scryptCallback)
const SESSION_COOKIE = 'lumina_session'

export type AuthUser = Pick<User, 'id' | 'email' | 'displayName' | 'role' | 'status'>

export type MailboxPermission = {
  canRead: boolean
  canWrite: boolean
  canSend: boolean
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('base64url')
  const derived = await scrypt(password, salt, 64) as Buffer
  return `scrypt$${salt}$${derived.toString('base64url')}`
}

export async function verifyPassword(password: string, hash: string) {
  const [algorithm, salt, stored] = hash.split('$')
  if (algorithm !== 'scrypt' || !salt || !stored) {
    return false
  }

  const derived = await scrypt(password, salt, 64) as Buffer
  const storedBuffer = Buffer.from(stored, 'base64url')
  return storedBuffer.length === derived.length && timingSafeEqual(storedBuffer, derived)
}

export async function createSession(event: H3Event, userId: string) {
  const token = randomBytes(32).toString('base64url')
  const tokenHash = hashSessionToken(token)
  const sessionTtlMs = getCachedSystemSettings().sessionTtlDays * 24 * 60 * 60 * 1000
  const expiresAt = new Date(Date.now() + sessionTtlMs)

  const session = await prisma.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
      ip: getRequestIp(event),
      userAgent: getHeader(event, 'user-agent') ?? null,
      lastSeenAt: new Date(),
    },
  })

  setCookie(event, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(event),
    path: '/',
    expires: expiresAt,
  })

  return session
}

export async function destroySession(event: H3Event) {
  const token = getCookie(event, SESSION_COOKIE)
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: hashSessionToken(token) } })
  }

  deleteCookie(event, SESSION_COOKIE, { path: '/' })
}

export async function getCurrentUser(event: H3Event): Promise<AuthUser | null> {
  const session = await getCurrentSession(event)
  return session?.user ?? null
}

export async function getCurrentSession(event: H3Event) {
  const token = getCookie(event, SESSION_COOKIE)
  if (!token) {
    return null
  }

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          displayName: true,
          role: true,
          status: true,
        },
      },
    },
  })

  if (!session || session.revokedAt || session.expiresAt <= new Date() || session.user.status !== 'active') {
    await destroySession(event)
    return null
  }

  const now = new Date()
  if (!session.lastSeenAt || now.getTime() - session.lastSeenAt.getTime() > 5 * 60 * 1000) {
    await prisma.session.update({
      where: { id: session.id },
      data: { lastSeenAt: now },
    }).catch(() => undefined)
  }

  return session
}

export async function requireUser(event: H3Event) {
  const user = await getCurrentUser(event)
  if (!user) {
    throw createApiError(401, 'AUTH_REQUIRED', '请先登录')
  }

  return user
}

export async function requireAdmin(event: H3Event) {
  const user = await requireUser(event)
  if (user.role !== 'admin') {
    throw createApiError(403, 'ADMIN_REQUIRED', '需要管理员权限')
  }

  return user
}

export async function hasAdminUser() {
  return await prisma.user.count({ where: { role: 'admin' } }) > 0
}

export async function getAuthorizedAccountIds(user: AuthUser, permission: keyof MailboxPermission = 'canRead') {
  if (user.role === 'admin') {
    return null
  }

  const [directPermissions, groupPermissions] = await Promise.all([
    prisma.userMailboxPermission.findMany({
      where: {
        userId: user.id,
        [permission]: true,
      },
      select: { accountId: true },
    }),
    prisma.userGroupMailboxPermission.findMany({
      where: {
        [permission]: true,
        group: {
          status: 'active',
          members: {
            some: { userId: user.id },
          },
        },
      },
      select: { accountId: true },
    }),
  ])

  return [...new Set([
    ...directPermissions.map((item) => item.accountId),
    ...groupPermissions.map((item) => item.accountId),
  ])]
}

export async function requireAccountPermission(
  event: H3Event,
  accountId: string,
  permission: keyof MailboxPermission = 'canRead',
) {
  const user = await requireUser(event)
  if (permission === 'canSend' && user.role !== 'admin' && !getCachedSystemSettings().allowUserSend) {
    throw createApiError(403, 'USER_SEND_DISABLED', '普通用户发信已被系统设置关闭')
  }
  if (user.role === 'admin') {
    return user
  }

  const authorized = await prisma.userMailboxPermission.findFirst({
    where: {
      userId: user.id,
      accountId,
      [permission]: true,
    },
  }) ?? await prisma.userGroupMailboxPermission.findFirst({
    where: {
      accountId,
      [permission]: true,
      group: {
        status: 'active',
        members: {
          some: { userId: user.id },
        },
      },
    },
  })

  if (!authorized) {
    throw createApiError(403, 'MAILBOX_PERMISSION_REQUIRED', '没有该邮箱的操作权限')
  }

  return user
}

export async function requireEmailPermission(
  event: H3Event,
  emailId: string,
  permission: keyof MailboxPermission = 'canRead',
) {
  const email = await prisma.email.findUnique({
    where: { id: emailId },
    select: { accountId: true },
  })

  if (!email) {
    throw createApiError(404, 'EMAIL_NOT_FOUND', '邮件不存在')
  }

  const user = await requireAccountPermission(event, email.accountId, permission)
  return { user, accountId: email.accountId }
}

export function serializeUser(user: AuthUser) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    status: user.status,
  }
}

function hashSessionToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

function isSecureRequest(event: H3Event) {
  const forwardedProto = getHeader(event, 'x-forwarded-proto')
  return forwardedProto === 'https' || getRequestURL(event).protocol === 'https:'
}

function getRequestIp(event: H3Event) {
  return getHeader(event, 'x-forwarded-for')?.split(',')[0]?.trim()
    ?? getHeader(event, 'x-real-ip')
    ?? event.node.req.socket.remoteAddress
    ?? null
}
