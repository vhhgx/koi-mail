import { requireAdmin } from '../../utils/auth'
import { auditSuccess } from '../../utils/audit'
import { getSystemSettings, getSystemSettingsDefaults } from '../../utils/system-settings'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const settings = await getSystemSettings()

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.systemSettings.read',
    targetType: 'systemSetting',
  })

  return {
    settings,
    defaults: getSystemSettingsDefaults(),
  }
})
