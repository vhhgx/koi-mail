import { createPasswordAccount } from '../utils/real-mail'
import { normalizeAccountCreatePayload } from '../utils/account-validation'
import { requireAdmin } from '../utils/auth'
import { auditSuccess } from '../utils/audit'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const body = await readBody(event)
  const accountPayload = normalizeAccountCreatePayload(body)
  const account = await createPasswordAccount(accountPayload)

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'account.create',
    targetType: 'account',
    targetId: account.id,
    accountId: account.id,
    metadata: {
      provider: account.provider,
      authType: account.authType,
      email: account.email,
    },
  })

  return {
    account,
  }
})
