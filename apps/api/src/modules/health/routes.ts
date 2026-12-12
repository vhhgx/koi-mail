import type Router from '@koa/router'
import { prisma } from '../../../../../server/utils/prisma.js'

export function registerHealthRoutes(router: Router) {
  router.get('/api/health', async (ctx) => {
    await prisma.$queryRaw`SELECT 1`
    ctx.body = {
      ok: true,
      service: 'koi-mail-api',
      runtime: 'koa',
    }
  })
}
