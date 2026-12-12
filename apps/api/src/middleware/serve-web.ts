import { existsSync } from 'node:fs'
import type Koa from 'koa'
import serve from 'koa-static'
import send from 'koa-send'

export function serveWeb(app: Koa, webRoot: string) {
  if (!existsSync(webRoot)) return
  app.use(serve(webRoot, {
    setHeaders(res, filePath) {
      const normalized = filePath.replace(/\\/g, '/')
      if (normalized.includes('/fonts/') || normalized.includes('/assets/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      } else if (normalized.endsWith('/index.html')) {
        res.setHeader('Cache-Control', 'no-cache')
      }
    },
  }))
  app.use(async (ctx, next) => {
    if ((ctx.method !== 'GET' && ctx.method !== 'HEAD') || ctx.path.startsWith('/api/')) {
      await next()
      return
    }

    ctx.set('Cache-Control', 'no-cache')
    await send(ctx, 'index.html', { root: webRoot })
  })
}
