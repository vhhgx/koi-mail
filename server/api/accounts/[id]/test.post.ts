import { testAccountConnection } from '../../../utils/real-mail'
import { createApiError, withAccountNotFound } from '../../../utils/route-errors'
import { requireAdmin } from '../../../utils/auth'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createApiError(400, 'ACCOUNT_ID_REQUIRED', '邮箱账号 ID 不能为空')
  }

  return await withAccountNotFound(testAccountConnection(id))
})
