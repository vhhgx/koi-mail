import { listFolders } from '../../../utils/real-mail'
import { createApiError, withAccountNotFound } from '../../../utils/route-errors'
import { requireAccountPermission } from '../../../utils/auth'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createApiError(400, 'ACCOUNT_ID_REQUIRED', '邮箱账号 ID 不能为空')
  }

  await requireAccountPermission(event, id, 'canRead')

  return {
    folders: await withAccountNotFound(listFolders(id)),
  }
})
