import { startIdleWatcher } from '../../../../utils/idle-watchers'
import { requireAdmin } from '../../../../utils/auth'
import { createApiError } from '../../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createApiError(400, 'ACCOUNT_ID_REQUIRED', '邮箱账号 ID 不能为空')
  }

  return {
    watcher: await startIdleWatcher(id),
  }
})
