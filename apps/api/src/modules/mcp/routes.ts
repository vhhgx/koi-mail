import type Router from '@koa/router'
import { asRecord } from '../../shared/request.js'
import { handleKoaMcpJsonRpc } from './protocol.js'

export function registerMcpRoutes(router: Router) {
  router.post('/api/mcp', async (ctx) => {
    const request = asRecord(ctx.request.body)
    ctx.body = await handleKoaMcpJsonRpc(ctx, request)
  })
}
