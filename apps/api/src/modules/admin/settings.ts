import type Router from '@koa/router'
import {
  getSystemSettingsDefaultsLocal,
  getSystemSettingsLocal,
  updateSystemSettingsLocal,
} from '../../shared/settings.js'
import { requireAdmin } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAdminSettings(router: Router) {
  router.get('/api/admin/system-settings', async (ctx) => {
    const admin = await requireAdmin(ctx)
    const settings = await getSystemSettingsLocal()
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'admin.systemSettings.read',
      targetType: 'systemSetting',
    })
    ctx.body = { settings, defaults: getSystemSettingsDefaultsLocal() }
  })

  router.patch('/api/admin/system-settings', async (ctx) => {
    const admin = await requireAdmin(ctx)
    const settings = await updateSystemSettingsLocal(ctx.request.body)
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'admin.systemSettings.update',
      targetType: 'systemSetting',
      metadata: settings,
    })
    ctx.body = { settings }
  })
}
