import { prisma } from '../../utils/prisma'
import { stopIdleWatcher } from '../../utils/idle-watchers'
import { createApiError, throwNotFoundForMissingRecord } from '../../utils/route-errors'
import { clearAccountSyncRuns } from '../../utils/sync-registry'
import { requireAdmin } from '../../utils/auth'
import { auditSuccess } from '../../utils/audit'
import { startMailScheduler } from '../../utils/mail-scheduler'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createApiError(400, 'ACCOUNT_ID_REQUIRED', '邮箱账号 ID 不能为空')
  }

  const watcher = await stopIdleWatcher(id)
  const clearedSyncRuns = clearAccountSyncRuns(id)
  await prisma.account.delete({ where: { id } })
    .catch((error) => throwNotFoundForMissingRecord(error, '邮箱账号不存在', 'ACCOUNT_NOT_FOUND'))
  startMailScheduler()

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'account.delete',
    targetType: 'account',
    targetId: id,
    accountId: id,
    metadata: { clearedSyncRuns },
  })

  return { ok: true, watcher, clearedSyncRuns }
})
