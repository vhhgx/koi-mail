import { createHash, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import type { Server } from 'node:http'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import Router from '@koa/router'
import { PrismaClient } from '@prisma/client'
import Koa from 'koa'
import bodyParser from 'koa-bodyparser'
import { expect, it, vi } from 'vitest'

function prepareDatabase(file: string) {
  const migrations = fileURLToPath(new URL('../prisma/migrations/', import.meta.url))
  const db = new DatabaseSync(file)
  try {
    // 删除用户还会更新个人邮箱及定时发信，需要基线之后的迁移。
    for (const name of readdirSync(migrations).filter(name => /^\d+_/.test(name)).sort()) {
      db.exec(readFileSync(join(migrations, name, 'migration.sql'), 'utf8'))
    }
    db.exec('PRAGMA journal_mode = WAL')
  } finally {
    db.close()
  }
}

const ids = ['alice', 'bob']
type Operation = 'demote' | 'disable' | 'delete'

async function sendMutation(origin: string, token: string, target: string, operation: Operation) {
  const response = await fetch(origin + '/api/admin/users/' + target, {
    method: operation === 'delete' ? 'DELETE' : 'PATCH',
    headers: {
      Cookie: 'koi_session=' + token,
      'Content-Type': 'application/json',
      'X-Koi-Action': 'true',
    },
    body: operation === 'delete' ? undefined : JSON.stringify({
      displayName: 'changed',
      ...(operation === 'demote' ? { role: 'user' } : { status: 'disabled' }),
    }),
    signal: AbortSignal.timeout(10000),
  })
  const body = await response.json() as { error?: { code: string } }
  return { target, operation, status: response.status, code: body.error?.code }
}

it.each([
  { name: '两人自行降级', first: 'demote', second: 'demote', self: true },
  { name: '互相禁用', first: 'disable', second: 'disable', self: false },
  { name: '互相删除', first: 'delete', second: 'delete', self: false },
  { name: '一人降级对方、另一人删除对方', first: 'demote', second: 'delete', self: false },
] as const)('两名管理员并发操作只允许一次提交：$name', async ({ first, second, self }) => {
  const dir = mkdtempSync(join(process.cwd(), '.admin-race-'))
  const file = join(dir, 'admin.db')
  const datasourceUrl = `file:${file}?connection_limit=1`
  const clients: PrismaClient[] = []
  const servers: Server[] = []
  const tokens = ids.map(() => randomBytes(32).toString('base64url'))
  const setupToken = randomBytes(32).toString('base64url')
  const stopIdleWatcher = vi.fn(async (_id: string) => {})
  const authenticated = new Map<PrismaClient, string>()
  const gate = Promise.withResolvers<void>()

  async function startInstance() {
    const prisma = new PrismaClient({ datasourceUrl })
    clients.push(prisma)
    vi.resetModules()
    vi.doMock('../server/utils/prisma', () => ({ prisma }))
    vi.doMock('../server/utils/idle-watchers', () => ({ stopIdleWatcher }))

    // 两边都通过真实鉴权后才开始写入，否则先提交的请求可能让另一边直接返回 401。
    const session = await import('../apps/api/src/shared/session')
    const requireAdmin = session.requireAdmin
    vi.spyOn(session, 'requireAdmin').mockImplementation(async (ctx) => {
      const admin = await requireAdmin(ctx)
      authenticated.set(prisma, admin.id)
      if (authenticated.size === 2) gate.resolve()
      await gate.promise
      return admin
    })

    const { registerAdminUsers } = await import('../apps/api/src/modules/admin/users')
    const { registerAuthRoutes } = await import('../apps/api/src/modules/auth/routes')
    const { csrfWriteProtection } = await import('../apps/api/src/middleware/csrf')
    const { errorHandler } = await import('../apps/api/src/middleware/error-handler')
    const router = new Router()
    registerAdminUsers(router)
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
    vi.stubEnv('KOI_SETUP_TOKEN', setupToken)
    vi.stubEnv('APP_BASE_URL', 'http://127.0.0.1')
    prepareDatabase(file)
    const origins = [await startInstance(), await startInstance()]
    const db = clients[0]
    await db.systemSetting.create({ data: { key: 'auth.setup.completed', value: 'true' } })
    await db.user.createMany({ data: ids.map(id => ({
      id, email: id + '@example.test', passwordHash: 'unused', role: 'admin', status: 'active',
    })) })
    await db.session.createMany({ data: ids.map((userId, index) => ({
      userId, tokenHash: createHash('sha256').update(tokens[index]).digest('hex'),
      expiresAt: new Date(Date.now() + 60000), lastSeenAt: new Date(),
    })) })
    await db.account.createMany({ data: ids.map(id => ({
      id: 'mail-' + id, ownerUserId: id, email: id + '@example.test', provider: 'imap',
      status: 'connected', adminVisible: true, syncEnabled: true, idleEnabled: true,
    })) })

    const results = await Promise.all([
      sendMutation(origins[0], tokens[0], self ? ids[0] : ids[1], first),
      sendMutation(origins[1], tokens[1], self ? ids[1] : ids[0], second),
    ])
    expect(clients.map(client => authenticated.get(client))).toEqual(ids)
    expect(results.map(result => result.status).sort()).toEqual([200, 409])
    const winner = results.find(result => result.status === 200)!
    const loser = results.find(result => result.status === 409)!
    expect(loser.code).toBe('LAST_ACTIVE_ADMIN_REQUIRED')

    // 两个请求的目标不同，失败方的目标必须完整保留，包括会话和个人邮箱。
    const deleted = winner.operation === 'delete'
    const survivingIds = deleted ? [loser.target] : ids
    expect(await db.user.findMany({
      orderBy: { id: 'asc' },
      select: { id: true, role: true, status: true, displayName: true },
    })).toEqual(survivingIds.map(id => ({
      id,
      role: id === winner.target && winner.operation === 'demote' ? 'user' : 'admin',
      status: id === winner.target && winner.operation === 'disable' ? 'disabled' : 'active',
      displayName: id === winner.target ? 'changed' : null,
    })))
    expect(await db.session.findMany({ orderBy: { userId: 'asc' }, select: { userId: true } }))
      .toEqual((winner.operation === 'demote' ? ids : [loser.target]).map(userId => ({ userId })))
    expect(await db.account.findUnique({
      where: { id: 'mail-' + loser.target },
      select: { ownerUserId: true, status: true, adminVisible: true, syncEnabled: true, idleEnabled: true },
    })).toEqual({
      ownerUserId: loser.target, status: 'connected', adminVisible: true, syncEnabled: true, idleEnabled: true,
    })
    expect(stopIdleWatcher.mock.calls).toEqual(deleted ? [['mail-' + winner.target]] : [])
    expect(await db.auditLog.findMany({ select: { action: true, targetId: true, status: true } }))
      .toEqual([{ action: deleted ? 'admin.user.delete' : 'admin.user.update', targetId: winner.target, status: 'success' }])

    expect(await clients[1].systemSetting.findUnique({ where: { key: 'auth.setup.completed' } }))
      .toMatchObject({ value: 'true' })
    const me = await fetch(origins[0] + '/api/auth/me', { signal: AbortSignal.timeout(10000) })
    expect(me.status).toBe(200)
    expect(await me.json()).toEqual({ user: null, setupRequired: false })
    const setup = await fetch(origins[1] + '/api/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Koi-Action': 'true' },
      body: JSON.stringify({ setupToken, email: 'new@example.test', password: 'Random-Test-42!' }),
      signal: AbortSignal.timeout(10000),
    })
    expect(setup.status).toBe(403)
    expect(await setup.json()).toMatchObject({ error: { code: 'SETUP_ALREADY_COMPLETE' } })
    expect(setup.headers.has('set-cookie')).toBe(false)
    expect(await db.user.count({ where: { role: 'admin', status: 'active' } })).toBe(1)
  } finally {
    gate.resolve()
    await Promise.all(servers.map(server => server[Symbol.asyncDispose]()))
    await Promise.all(clients.map(client => client.$disconnect()))
    vi.restoreAllMocks()
    vi.doUnmock('../server/utils/idle-watchers')
    vi.doUnmock('../server/utils/prisma')
    vi.resetModules()
    vi.unstubAllEnvs()
    rmSync(dir, { recursive: true, force: true })
  }
}, 20000)
