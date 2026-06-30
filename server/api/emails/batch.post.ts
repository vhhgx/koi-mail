import { requireEmailPermission, requireUser } from '../../utils/auth'
import { applyBatchEmailOperation, normalizeBatchEmailAction, normalizeBatchEmailIds } from '../../utils/email-batch'
import { auditSuccess } from '../../utils/audit'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const body = await readBody(event)
  const ids = normalizeBatchEmailIds(body?.ids)
  const action = normalizeBatchEmailAction(body?.action)

  for (const id of ids) {
    await requireEmailPermission(event, id, 'canWrite')
  }

  const response = await applyBatchEmailOperation(ids, action)

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'email.batch',
    targetType: 'email',
    metadata: {
      action,
      requestedCount: ids.length,
      successCount: response.successCount,
      failureCount: response.failureCount,
    },
  })

  return response
})
