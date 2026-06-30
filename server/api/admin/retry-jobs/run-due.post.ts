import { requireAdmin } from '../../../utils/auth'
import { auditSuccess } from '../../../utils/audit'
import { runDueRetryJobs } from '../../../utils/retry-runner'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const body = await readBody(event).catch(() => ({}))
  const limit = typeof body?.limit === 'number' && Number.isFinite(body.limit)
    ? Math.min(Math.max(Math.trunc(body.limit), 1), 50)
    : 10
  const results = await runDueRetryJobs(limit)

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.retryJob.runDue',
    targetType: 'retryJob',
    metadata: {
      limit,
      successCount: results.filter((item) => item.ok).length,
      failureCount: results.filter((item) => !item.ok).length,
    },
  })

  return { results }
})
