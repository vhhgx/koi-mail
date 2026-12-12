import { aiScope } from './scope.js'
import type Router from '@koa/router'
import {
  getAiConfigPublic,
  listSharedAiSummaries,
  saveAiConfig,
  testAiConnection,
} from '../../../../../server/utils/ai-service.js'
import { asOptionalRecord } from '../../shared/request.js'
import { createHttpError, getUnknownErrorMessage } from '../../shared/errors.js'
import { requireUser } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAiConfig(router: Router) {
  router.get('/api/ai/config', async (ctx) => {
    const user = await requireUser(ctx)
    ctx.body = {
      config: await getAiConfigPublic(user.id, aiScope(user)),
      ...(user.role === 'admin' ? { shared: await listSharedAiSummaries() } : {}),
    }
  })

  router.put('/api/admin/ai/config', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asOptionalRecord(ctx.request.body)
    try {
      const config = await saveAiConfig({
        enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
        baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : undefined,
        apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
        clearApiKey: body.clearApiKey === true,
        adminVisible: user.role !== 'admin' && typeof body.adminVisible === 'boolean' ? body.adminVisible : undefined,
        model: typeof body.model === 'string' ? body.model : undefined,
        defaultTranslateLang: typeof body.defaultTranslateLang === 'string' ? body.defaultTranslateLang : undefined,
        defaultReplyTone: typeof body.defaultReplyTone === 'string' ? body.defaultReplyTone : undefined,
        personalContext: typeof body.personalContext === 'string' ? body.personalContext : undefined,
        dailyAutoLimit: typeof body.dailyAutoLimit === 'number' ? body.dailyAutoLimit : undefined,
      }, user.id, aiScope(user))
      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user.id,
        actorEmail: user.email,
        action: 'ai.config.update',
        metadata: { updated: true },
      })
      ctx.body = { config }
    } catch (error) {
      throw createHttpError(400, getUnknownErrorMessage(error), 'AI_CONFIG_INVALID')
    }
  })

  router.post('/api/admin/ai/test', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asOptionalRecord(ctx.request.body)
    try {
      const result = await testAiConnection({
        baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : undefined,
        apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
        model: typeof body.model === 'string' ? body.model : undefined,
      }, user.id, aiScope(user))
      ctx.body = { result }
    } catch (error) {
      throw createHttpError(400, getUnknownErrorMessage(error), 'AI_TEST_FAILED')
    }
  })
}
