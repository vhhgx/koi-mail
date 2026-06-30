import { destroySession, getCurrentUser } from '../../utils/auth'
import { auditSuccess } from '../../utils/audit'

export default defineEventHandler(async (event) => {
  const user = await getCurrentUser(event)
  await destroySession(event)
  await auditSuccess(event, {
    actorType: 'user',
    actorId: user?.id ?? null,
    actorEmail: user?.email ?? null,
    action: 'auth.logout',
    targetType: 'user',
    targetId: user?.id ?? null,
  })
  return { ok: true }
})
