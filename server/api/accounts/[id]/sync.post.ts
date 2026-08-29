import { syncAccount, syncConfiguredAccount } from '../../../utils/real-mail'
import { normalizeMailboxFolder } from '../../../utils/email-update-validation'
import { createApiError, throwNotFoundForMissingRecord } from '../../../utils/route-errors'
import { requireAdmin } from '../../../utils/auth'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = getRouterParam(event, 'id')
  const body = await readBody(event).catch(() => ({}))
  const query = getQuery(event)
  const rawFolder = typeof body?.folder !== 'undefined' ? body.folder : query.folder
  const folder = typeof rawFolder === 'undefined' ? undefined : normalizeMailboxFolder(rawFolder)

  if (!id) {
    throw createApiError(400, 'ACCOUNT_ID_REQUIRED', '邮箱账号 ID 不能为空')
  }

  return await (folder ? syncAccount(id, 'manual', { folder }) : syncConfiguredAccount(id, 'manual'))
    .catch((error) => throwNotFoundForMissingRecord(error, '邮箱账号不存在', 'ACCOUNT_NOT_FOUND'))
})
