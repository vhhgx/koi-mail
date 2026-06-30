import { auditSuccess } from '../../utils/audit'
import { requireUser } from '../../utils/auth'
import { importContactsFromHistory } from '../../utils/contacts'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const result = await importContactsFromHistory(user)

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'contacts.importHistory',
    targetType: 'contact',
    metadata: result,
  })

  return result
})
