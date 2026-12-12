import Koa from 'koa'
import cors from '@koa/cors'
import { webRoot } from './config.js'
import { createRouter } from './routes.js'
import { serveWeb } from './middleware/serve-web.js'
import { errorHandler } from './middleware/error-handler.js'
import { isSecureRequest } from './middleware/security.js'
import { getAllowedCorsOrigins } from './middleware/cors.js'
import { resolveRequestBodyParser } from './middleware/body-parser.js'
import { csrfWriteProtection } from './middleware/csrf.js'
import { agentIdempotencyMiddleware } from './middleware/idempotency.js'

export function createApp() {
  const app = new Koa()
  const allowedCorsOrigins = getAllowedCorsOrigins()
  app.proxy = process.env.TRUST_PROXY === 'true'

  app.use(async (ctx, next) => {
    ctx.set('X-Content-Type-Options', 'nosniff')
    ctx.set('X-Frame-Options', 'DENY')
    ctx.set('Referrer-Policy', 'no-referrer')
    ctx.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    // 不限制 script/style，避免破坏 SPA 与邮件内联样式；只封死点击劫持、插件与 base/form 劫持。
    ctx.set('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'")
    if (isSecureRequest(ctx)) {
      ctx.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
    }
    await next()
  })
  app.use(errorHandler)
  app.use(cors({
    credentials: true,
    origin: (ctx) => {
      const origin = ctx.get('origin')
      return origin && allowedCorsOrigins.has(origin) ? origin : ''
    },
    allowHeaders: ['Content-Type', 'X-Koi-Action', 'Authorization', 'Idempotency-Key'],
  }))
  app.use(async (ctx, next) => {
    await resolveRequestBodyParser(ctx.path)(ctx, next)
  })
  app.use(csrfWriteProtection)
  app.use(agentIdempotencyMiddleware)

  const router = createRouter()
  app.use(router.routes())
  app.use(router.allowedMethods())
  serveWeb(app, webRoot)
  return app
}
