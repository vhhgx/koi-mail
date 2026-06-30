import { requireAdmin } from '../../utils/auth'
import { auditSuccess } from '../../utils/audit'
import { startMailScheduler, stopMailScheduler } from '../../utils/mail-scheduler'
import { updateSystemSettings } from '../../utils/system-settings'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const settings = await updateSystemSettings(await readBody(event))
  if (process.env.DISABLE_MAIL_SCHEDULER !== 'true') {
    stopMailScheduler()
    startMailScheduler()
  }

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.systemSettings.update',
    targetType: 'systemSetting',
    metadata: settings,
  })

  return { settings }
})
