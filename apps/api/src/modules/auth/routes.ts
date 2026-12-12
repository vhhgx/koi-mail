import type Router from '@koa/router'
import {
  assertLoginAllowedForRequest,
  recordLoginAttemptForRequest,
} from '../../../../../server/utils/login-rate-limit.js'
import {
  createSession,
  destroySession,
  getCurrentSession,
  getCurrentUser,
  hasAdminUser,
  requireUser,
  serializeUser,
} from '../../shared/session.js'
import { asRecord, getRequestIp } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'
import { hashPassword, verifyPassword } from './password.js'
import { normalizeLoginPayload, normalizePassword, normalizeSetupPayload } from './validation.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAuthRoutes(router: Router) {
  router.get('/api/auth/me', async (ctx) => {
    const user = await getCurrentUser(ctx)
    ctx.body = {
      user: user ? serializeUser(user) : null,
      setupRequired: !(await hasAdminUser()),
    }
  })

  router.post('/api/auth/login', async (ctx) => {
    const payload = normalizeLoginPayload(ctx.request.body)
    const loginRequest = { email: payload.email, ip: getRequestIp(ctx) }
    try {
      await assertLoginAllowedForRequest(loginRequest)
    } catch (error) {
      await writeAuditLog(ctx, {
        actorType: 'user',
        actorEmail: payload.email,
        action: 'auth.login.locked',
        status: 'failure',
        errorSummary: '登录尝试过多',
      })
      throw error
    }
    const user = await prisma.user.findUnique({ where: { email: payload.email } })

    const isValidLogin = user && user.status === 'active' && await verifyPassword(payload.password, user.passwordHash)
    if (!isValidLogin) {
      await recordLoginAttemptForRequest(loginRequest, 'failure', !user ? 'invalid-credentials' : 'invalid-password-or-status')
      await writeAuditLog(ctx, {
        actorType: 'user',
        actorEmail: payload.email,
        action: 'auth.login.failure',
        targetType: 'user',
        targetId: user?.id ?? null,
        status: 'failure',
        errorSummary: '邮箱或密码不正确',
      })
      ctx.throw(401, 'Email or password is incorrect')
      return
    }

    const session = await createSession(ctx, user.id)
    await recordLoginAttemptForRequest(loginRequest, 'success')
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'auth.login.success',
      targetType: 'user',
      targetId: user.id,
      metadata: { sessionId: session.id },
    })

    ctx.body = {
      user: serializeUser(user),
    }
  })

  router.post('/api/auth/logout', async (ctx) => {
    const user = await getCurrentUser(ctx)
    await destroySession(ctx)
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user?.id ?? null,
      actorEmail: user?.email ?? null,
      action: 'auth.logout',
      targetType: 'user',
      targetId: user?.id ?? null,
    })
    ctx.body = { ok: true }
  })

  router.post('/api/auth/change-password', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asRecord(ctx.request.body)
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : ''
    if (!currentPassword) {
      throw createHttpError(400, '请输入当前密码', 'AUTH_CURRENT_PASSWORD_REQUIRED')
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, email: true, displayName: true, passwordHash: true },
    })
    if (!dbUser) {
      throw createHttpError(404, '用户不存在', 'USER_NOT_FOUND')
    }

    const valid = await verifyPassword(currentPassword, dbUser.passwordHash)
    if (!valid) {
      throw createHttpError(400, '当前密码不正确', 'AUTH_CURRENT_PASSWORD_INVALID')
    }

    const newPassword = normalizePassword(body.newPassword, {
      username: dbUser.email,
      displayName: dbUser.displayName,
    })
    const passwordHash = await hashPassword(newPassword)

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    })

    // 改密必须踢掉其它会话，否则被盗会话在改密后仍能继续用到过期为止。
    const currentSession = await getCurrentSession(ctx)
    await prisma.session.deleteMany({
      where: {
        userId: user.id,
        ...(currentSession ? { id: { not: currentSession.id } } : {}),
      },
    })

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'auth.change_password',
      targetType: 'user',
      targetId: user.id,
    })

    ctx.body = { ok: true }
  })

  router.post('/api/setup', async (ctx) => {
    if (await hasAdminUser()) {
      ctx.throw(403, 'Setup is already complete')
    }

    const payload = normalizeSetupPayload(ctx.request.body)
    const user = await prisma.user.create({
      data: {
        email: payload.email,
        displayName: payload.displayName,
        passwordHash: await hashPassword(payload.password),
        role: 'admin',
        status: 'active',
      },
    })

    await createSession(ctx, user.id)
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'setup.admin_created',
      targetType: 'user',
      targetId: user.id,
    })

    ctx.body = {
      user: serializeUser(user),
    }
  })
}
