import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import type { Server } from 'node:http'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import Router from '@koa/router'
import { PrismaClient } from '@prisma/client'
import Koa from 'koa'
import bodyParser from 'koa-bodyparser'
import { expect, it, vi } from 'vitest'

it('allows exactly one initial admin across two Koa instances sharing SQLite', async () => {
  const dir = mkdtempSync(join(process.cwd(), '.setup-race-'))
  const file = join(dir, 'setup.db')
  const datasourceUrl = `file:${file}?connection_limit=1`
  const clients: PrismaClient[] = []
  const servers: Server[] = []
  const token = randomBytes(32).toString('base64url')
  const password = randomBytes(16).toString('hex').replaceAll('123456', 'X') + 'Qz9!'
  const emails = ['first@example.test', 'second@example.test']
  const ready = new Set<PrismaClient>()
  const gate = Promise.withResolvers<void>()

  async function startInstance() {
    const client = new PrismaClient({ datasourceUrl })
    clients.push(client)
    // 两个独立连接都读到尚无管理员后才放行，避免串行请求也能通过测试。
    const prisma = client.$extends({
      query: {
        user: {
          async findFirst({ args, query }) {
            const result = await query(args)
            if (!result && !ready.has(client)) {
              ready.add(client)
              if (ready.size === 2) gate.resolve()
              await gate.promise
            }
            return result
          },
        },
      },
    })
    vi.resetModules()
    vi.doMock('../server/utils/prisma', () => ({ prisma }))

    const { registerAuthRoutes } = await import('../apps/api/src/modules/auth/routes')
    const { csrfWriteProtection } = await import('../apps/api/src/middleware/csrf')
    const { errorHandler } = await import('../apps/api/src/middleware/error-handler')
    const router = new Router()
    registerAuthRoutes(router)
    const app = new Koa()
    app.use(errorHandler).use(bodyParser()).use(csrfWriteProtection).use(router.routes())
    const server = app.listen(0, '127.0.0.1')
    servers.push(server)
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Missing test port')
    return `http://127.0.0.1:${address.port}`
  }

  try {
    vi.stubEnv('DATABASE_URL', datasourceUrl)
    vi.stubEnv('KOI_SETUP_TOKEN', token)
    vi.stubEnv('APP_BASE_URL', 'http://127.0.0.1')
    const db = new DatabaseSync(file)
    try {
      db.exec(readFileSync(new URL('../prisma/migrations/20260830000000_baseline/migration.sql', import.meta.url), 'utf8'))
      db.exec('PRAGMA journal_mode = WAL')
    } finally {
      db.close()
    }

    const origins = [await startInstance(), await startInstance()]
    const results = await Promise.all(origins.map(async (origin, index) => {
      const response = await fetch(origin + '/api/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Koi-Action': 'true' },
        body: JSON.stringify({ email: emails[index], password, setupToken: token }),
        signal: AbortSignal.timeout(10000),
      })
      const body = await response.json() as {
        error?: { code: string }
        user?: { id: string, email: string, displayName: string | null, role: string, status: string }
      }
      const cookie = response.headers.get('set-cookie')
      return {
        status: response.status,
        code: body.error?.code,
        email: emails[index],
        user: body.user,
        hasCookie: cookie !== null,
        session: /^koi_session=[^;]+;.*HttpOnly/i.test(cookie ?? ''),
      }
    }))

    expect(ready.size).toBe(2)
    expect(results.map(result => result.status).sort()).toEqual([200, 403])
    const winner = results.find(result => result.status === 200)!
    const loser = results.find(result => result.status === 403)!
    expect(loser.code).toBe('SETUP_ALREADY_COMPLETE')
    expect(loser.hasCookie).toBe(false)
    expect(winner.session).toBe(true)
    expect(Object.keys(winner.user ?? {}).sort()).toEqual(['displayName', 'email', 'id', 'role', 'status'])
    const id = winner.user!.id
    expect(winner.user).toEqual({ id, email: winner.email, displayName: null, role: 'admin', status: 'active' })

    for (const client of clients) {
      expect(await client.user.findMany({ select: { id: true, email: true, role: true } }))
        .toEqual([{ id, email: winner.email, role: 'admin' }])
      expect(await client.systemSetting.count({ where: { key: 'auth.setup.completed', value: 'true' } })).toBe(1)
      expect(await client.session.findMany({ select: { userId: true } })).toEqual([{ userId: id }])
      expect(await client.auditLog.findMany({
        where: { action: 'setup.admin_created' },
        select: { actorId: true, targetId: true, status: true },
      })).toEqual([{ actorId: id, targetId: id, status: 'success' }])
    }
  } finally {
    gate.resolve()
    await Promise.all(servers.map(server => server[Symbol.asyncDispose]()))
    await Promise.all(clients.map(client => client.$disconnect()))
    vi.doUnmock('../server/utils/prisma')
    vi.resetModules()
    vi.unstubAllEnvs()
    rmSync(dir, { recursive: true, force: true })
  }
}, 20000)
