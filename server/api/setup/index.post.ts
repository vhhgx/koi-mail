import { createSession, hashPassword, hasAdminUser, serializeUser } from '../../utils/auth'
import { auditSuccess } from '../../utils/audit'
import { prisma } from '../../utils/prisma'
import { normalizeSetupPayload } from '../../utils/user-validation'

export default defineEventHandler(async (event) => {
  if (await hasAdminUser()) {
    throw createError({ statusCode: 403, statusMessage: 'Setup is already complete' })
  }

  const payload = normalizeSetupPayload(await readBody(event))
  const user = await prisma.user.create({
    data: {
      email: payload.email,
      displayName: payload.displayName,
      passwordHash: await hashPassword(payload.password),
      role: 'admin',
      status: 'active',
    },
  })

  await createSession(event, user.id)
  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'setup.admin_created',
    targetType: 'user',
    targetId: user.id,
  })

  return {
    user: serializeUser(user),
  }
})
