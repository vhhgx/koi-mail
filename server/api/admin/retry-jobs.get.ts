import { requireAdmin } from '../../utils/auth'
import { auditSuccess } from '../../utils/audit'
import { listRetryJobs } from '../../utils/retry-queue'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const query = getQuery(event)
  const status = normalizeString(query.status) ?? 'pending'
  const type = normalizeString(query.type)
  const accountId = normalizeString(query.accountId)
  const limit = normalizeLimit(query.limit)

  const jobs = await listRetryJobs({ status, type, accountId, limit })
  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.retryJob.list',
    targetType: 'retryJob',
    metadata: { status, type, accountId, limit, count: jobs.length },
  })

  return { jobs }
})

function normalizeString(value: unknown) {
  const item = Array.isArray(value) ? value[0] : value
  return typeof item === 'string' && item.trim() ? item.trim() : null
}

function normalizeLimit(value: unknown) {
  const parsed = Number(Array.isArray(value) ? value[0] : value)
  if (!Number.isFinite(parsed)) return 100
  return Math.min(Math.max(Math.trunc(parsed), 1), 200)
}
