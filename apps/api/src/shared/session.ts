import type { AuthUser } from '../../../../server/utils/auth.js'
import type Koa from 'koa'
import { createHash, randomBytes } from 'node:crypto'
import { getRequestIp } from './request.js'
import { isSecureRequest } from '../middleware/security.js'
import { prisma } from '../../../../server/utils/prisma.js'
import { SETUP_COMPLETED_KEY } from '../../../../server/utils/system-settings.js'

export const SESSION_COOKIE = 'koi_session'

const SESSION_TTL_DAYS = 7

export type { AuthUser }

export async function getCurrentUser(ctx: Koa.Context): Promise<AuthUser | null> {
  const token = ctx.cookies.get(SESSION_COOKIE)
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
    ctx.cookies.set(SESSION_COOKIE, '', { path: '/', maxAge: 0 })
    return null
  }

  const now = new Date()
  if (!session.lastSeenAt || now.getTime() - session.lastSeenAt.getTime() > 5 * 60 * 1000) {
    await prisma.session.update({
      where: { id: session.id },
      data: { lastSeenAt: now },
    }).catch(() => undefined)
  }

  return session.user
}

export async function requireUser(ctx: Koa.Context) {
  const user = await getCurrentUser(ctx)
  if (!user) {
    ctx.throw(401, '请先登录')
    return null as never
  }

  return user
}

export async function requireAdmin(ctx: Koa.Context) {
  const user = await requireUser(ctx)
  if (user.role !== 'admin') {
    ctx.throw(403, '需要管理员权限')
    return null as never
  }

  return user
}

export async function getCurrentSession(ctx: Koa.Context) {
  const token = ctx.cookies.get(SESSION_COOKIE)
  if (!token) return null
  return await prisma.session.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    select: { id: true, userId: true, revokedAt: true, expiresAt: true },
  })
}

export async function createSession(ctx: Koa.Context, userId: string) {
  const token = randomBytes(32).toString('base64url')
  const tokenHash = hashSessionToken(token)
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000)

  const session = await prisma.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
      ip: getRequestIp(ctx),
      userAgent: ctx.get('user-agent') || null,
      lastSeenAt: new Date(),
    },
  })

  ctx.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(ctx),
    path: '/',
    expires: expiresAt,
  })

  return session
}

export async function destroySession(ctx: Koa.Context) {
  const token = ctx.cookies.get(SESSION_COOKIE)
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: hashSessionToken(token) } })
  }

  ctx.cookies.set(SESSION_COOKIE, '', { path: '/', maxAge: 0 })
}

export async function isSetupComplete() {
  const marker = await prisma.systemSetting.findUnique({
    where: { key: SETUP_COMPLETED_KEY },
    select: { key: true },
  })
  if (marker) return true
  return !!(await prisma.user.findFirst({ where: { role: 'admin' }, select: { id: true } }))
}

// 兼容现有初始化路由的调用名。此状态不能用于判断用户权限。
export { isSetupComplete as hasAdminUser }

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
