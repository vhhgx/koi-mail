import { requireAdmin } from '../../../../utils/auth'
import { errorSummary } from '../../../../utils/audit'
import { runRetryJob } from '../../../../utils/retry-runner'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Retry job id is required' })
  }

  try {
    return {
      ok: true,
      ...(await runRetryJob(id, {
        actorType: 'user',
        actorId: admin.id,
        actorEmail: admin.email,
      })),
    }
  } catch (error) {
    return {
      ok: false,
      error: errorSummary(error),
      retryJob: error && typeof error === 'object' && 'retryJob' in error ? error.retryJob : undefined,
    }
  }
})
