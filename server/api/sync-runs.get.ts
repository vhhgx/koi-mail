import { listSyncRuns } from '../utils/sync-registry'
import { requireAdmin } from '../utils/auth'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const query = getQuery(event)
  if (Array.isArray(query.accountId)) {
    throw createError({ statusCode: 400, statusMessage: 'accountId must be provided once' })
  }

  const accountId = typeof query.accountId === 'string' && query.accountId.trim() ? query.accountId.trim() : undefined

  if (accountId && (accountId.length > 80 || /[\u0000-\u001f]/.test(accountId))) {
    throw createError({ statusCode: 400, statusMessage: 'accountId is invalid' })
  }

  return {
    runs: listSyncRuns(accountId),
  }
})
