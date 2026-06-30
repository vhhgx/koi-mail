import { createSession, serializeUser, verifyPassword } from '../../utils/auth'
import { auditFailure, auditSuccess } from '../../utils/audit'
import { assertLoginAllowed, recordLoginAttempt } from '../../utils/login-rate-limit'
import { prisma } from '../../utils/prisma'
import { normalizeLoginPayload } from '../../utils/user-validation'

export default defineEventHandler(async (event) => {
  const payload = normalizeLoginPayload(await readBody(event))
  try {
    await assertLoginAllowed(event, payload.email)
  } catch (error) {
    await auditFailure(event, {
      actorType: 'user',
      actorEmail: payload.email,
      action: 'auth.login.locked',
      errorSummary: '登录尝试过多',
    })
    throw error
  }
  const user = await prisma.user.findUnique({ where: { email: payload.email } })

  if (!user || user.status !== 'active' || !(await verifyPassword(payload.password, user.passwordHash))) {
    await recordLoginAttempt(event, payload.email, 'failure', !user ? 'invalid-credentials' : 'invalid-password-or-status')
    await auditFailure(event, {
      actorType: 'user',
      actorEmail: payload.email,
      action: 'auth.login.failure',
      targetType: 'user',
      targetId: user?.id ?? null,
      errorSummary: '邮箱或密码不正确',
    })
    throw createError({ statusCode: 401, statusMessage: 'Email or password is incorrect' })
  }

  const session = await createSession(event, user.id)
  await recordLoginAttempt(event, payload.email, 'success')
  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'auth.login.success',
    targetType: 'user',
    targetId: user.id,
    metadata: { sessionId: session.id },
  })

  return {
    user: serializeUser(user),
  }
})
