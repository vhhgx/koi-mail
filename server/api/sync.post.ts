import { syncAllAccounts } from '../utils/real-mail'
import { requireAdmin } from '../utils/auth'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  return {
    results: await syncAllAccounts('manual'),
  }
})
