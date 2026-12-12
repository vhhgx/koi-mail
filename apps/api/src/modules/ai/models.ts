import { aiScope } from './scope.js'
import type Router from '@koa/router'
import { asOptionalRecord } from '../../shared/request.js'
import { createHttpError, getUnknownErrorMessage } from '../../shared/errors.js'
import { fetchAvailableAiModels } from '../../../../../server/utils/ai-service.js'
import { requireUser } from '../../shared/session.js'

export function registerAiModels(router: Router) {
  router.post('/api/admin/ai/models', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asOptionalRecord(ctx.request.body)
    try {
      const models = await fetchAvailableAiModels({
        baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : undefined,
        apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
      }, user.id, aiScope(user))
      ctx.body = { models }
    } catch (error) {
      throw createHttpError(400, getUnknownErrorMessage(error), 'AI_MODELS_FETCH_FAILED')
    }
  })
}
