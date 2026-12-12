import type Router from '@koa/router'
import { assertMailboxAccess } from '../../../../../server/utils/auth.js'
import { getCurrentUser, requireUser } from '../../shared/session.js'
import { subscribeMailEvents } from '../../../../../server/utils/mail-events.js'

export function registerSyncEvents(router: Router) {
  router.get('/api/events', async (ctx) => {
    const user = await requireUser(ctx)
    ctx.respond = false
    ctx.res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    })
    ctx.res.write(': connected\n\n')

    const unsubscribe = subscribeMailEvents(async (event) => {
      try {
        const current = await getCurrentUser(ctx)
        if (!current || current.id !== user.id) return
        await assertMailboxAccess(current, event.accountId)
        ctx.res.write(`event: mail\ndata: ${JSON.stringify(event)}\n\n`)
      } catch {
        // Client disconnected.
      }
    })

    const keepalive = setInterval(() => {
      try {
        ctx.res.write(': keepalive\n\n')
      } catch {
        // Client disconnected.
      }
    }, 25_000)
    keepalive.unref?.()

    const cleanup = () => {
      clearInterval(keepalive)
      unsubscribe()
    }
    ctx.req.once('close', cleanup)
    ctx.res.once('close', cleanup)
  })
}
