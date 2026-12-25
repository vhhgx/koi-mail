import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import type { Server } from 'node:http'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import Router from '@koa/router'
import { PrismaClient, type SystemSetting } from '@prisma/client'
import Koa from 'koa'
import bodyParser from 'koa-bodyparser'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const activeAdmin = { role: 'admin', status: 'active' }
const marker = { key: 'auth.setup.completed' }
const password = 'Z7!mL3@tR8#xN5%p'
const users = '/api/admin/users'
let dir: string
let prisma: PrismaClient
let server: Server
let origin: string
let setupToken: string
let completed: SystemSetting
let owner: { id: string, cookie: string }
let afterSessionRead: (() => Promise<void>) | undefined

async function request(method: string, path: string, cookie = '', data?: object) {
  const response = await fetch(origin + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Koi-Action': 'true', Cookie: cookie },
    body: data && JSON.stringify(data),
    signal: AbortSignal.timeout(10000),
  })
  const body = await response.json() as {
    user?: { id: string, role: string, status: string } | null
    error?: { code: string }
    setupRequired?: boolean
    ok?: boolean
  }
  return { status: response.status, body, cookie: response.headers.get('set-cookie')?.split(';')[0] }
}

beforeEach(async () => {
  dir = mkdtempSync(join(process.cwd(), '.admin-invariants-'))
  const file = join(dir, 'users.db')
  const db = new DatabaseSync(file)
  try {
    // 删除用户涉及定时发送人等后续迁移引入的字段。
    const migrations = join(process.cwd(), 'prisma/migrations')
    for (const name of readdirSync(migrations).filter(name => /^\d+_/.test(name)).sort()) {
      db.exec(readFileSync(join(migrations, name, 'migration.sql'), 'utf8'))
    }
    db.exec('PRAGMA journal_mode = WAL')
  } finally {
    db.close()
  }

  const datasourceUrl = `file:${file}?connection_limit=2`
  setupToken = randomBytes(32).toString('base64url')
  vi.stubEnv('DATABASE_URL', datasourceUrl)
  vi.stubEnv('KOI_SETUP_TOKEN', setupToken)
  vi.stubEnv('APP_BASE_URL', 'http://127.0.0.1')
  prisma = new PrismaClient({ datasourceUrl })
  const client = prisma.$extends({
    query: {
      session: {
        async findUnique({ args, query }) {
          const session = await query(args)
          if (session) await afterSessionRead?.()
          return session
        },
      },
    },
  })
  vi.resetModules()
  vi.doMock('../server/utils/prisma', () => ({ prisma: client }))
  const { registerAuthRoutes } = await import('../apps/api/src/modules/auth/routes')
  const { registerAdminUsers } = await import('../apps/api/src/modules/admin/users')
  const { csrfWriteProtection } = await import('../apps/api/src/middleware/csrf')
  const { errorHandler } = await import('../apps/api/src/middleware/error-handler')
  const router = new Router()
  registerAuthRoutes(router)
  registerAdminUsers(router)
  const app = new Koa()
  app.use(errorHandler).use(bodyParser()).use(csrfWriteProtection).use(router.routes())
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing test port')
  origin = `http://127.0.0.1:${address.port}`

  const setup = await request('POST', '/api/setup', '', { email: 'owner@example.test', password, setupToken })
  expect(setup).toMatchObject({ status: 200, body: { user: activeAdmin }, cookie: expect.stringMatching(/^koi_session=.+/) })
  owner = { id: setup.body.user!.id, cookie: setup.cookie! }
  completed = await prisma.systemSetting.findUniqueOrThrow({ where: marker })
  expect(completed.value).toBe('true')
}, 20000)

afterEach(async () => {
  afterSessionRead = undefined
  await server?.[Symbol.asyncDispose]()
  await prisma?.$disconnect()
  vi.doUnmock('../server/utils/prisma')
  vi.resetModules()
  vi.unstubAllEnvs()
  rmSync(dir, { recursive: true, force: true })
})

async function expectSetupClosed() {
  expect(await prisma.systemSetting.findUnique({ where: marker })).toEqual(completed)
  expect(await request('GET', '/api/auth/me')).toMatchObject({
    status: 200, body: { user: null, setupRequired: false },
  })
  const retry = await request('POST', '/api/setup', '', { email: 'new@example.test', password, setupToken })
  expect(retry).toMatchObject({ status: 403, body: { error: { code: 'SETUP_ALREADY_COMPLETE' } } })
  expect(retry.cookie).toBeUndefined()
  expect(await prisma.systemSetting.findUnique({ where: marker })).toEqual(completed)
  expect(await prisma.user.findUnique({ where: { email: 'new@example.test' } })).toBeNull()
}

async function createUser(role: 'user' | 'admin', status = 'active') {
  const result = await request('POST', users, owner.cookie, { email: 'second@example.test', password, role, status })
  expect(result).toMatchObject({ status: 200, body: { user: { role, status } } })
  return result.body.user!.id
}

async function createSecondAdmin() {
  const id = await createUser('admin')
  const login = await request('POST', '/api/auth/login', '', { email: 'second@example.test', password })
  expect(login).toMatchObject({ status: 200, body: { user: { id } }, cookie: expect.stringMatching(/^koi_session=.+/) })
  return { id, cookie: login.cookie! }
}

async function snapshot(id: string) {
  return {
    user: await prisma.user.findUniqueOrThrow({
      where: { id },
      include: { sessions: true, mailboxPermissions: true, agentApps: true, scheduledSentMessages: true },
    }),
    accounts: await prisma.account.findMany({ where: { ownerUserId: id } }),
    settings: await prisma.systemSetting.findMany({ where: { key: { startsWith: 'ai.user.' + id + '.' } } }),
    writes: await prisma.auditLog.count({ where: { targetId: id, action: { in: ['admin.user.update', 'admin.user.delete'] } } }),
  }
}

it.each([false, true])('rolls back the last active admin demotion (disabled peer: %s)', async (disabledPeer) => {
  if (disabledPeer) await createUser('admin', 'disabled')
  const account = await prisma.account.create({ data: { email: 'shared@example.test', provider: 'imap' } })
  await prisma.userMailboxPermission.create({ data: { userId: owner.id, accountId: account.id } })
  const before = await snapshot(owner.id)
  const result = await request('PATCH', users + '/' + owner.id, owner.cookie, {
    role: 'user', displayName: 'Changed', password: 'G8!xF5@rT4#sL9%k', permissions: [],
  })
  expect(result).toMatchObject({ status: 409, body: { error: { code: 'LAST_ACTIVE_ADMIN_REQUIRED' } } })
  expect(await snapshot(owner.id)).toEqual(before)
  await expectSetupClosed()
})

it('preserves the current account and session on self-disable and self-delete', async () => {
  const before = await snapshot(owner.id)
  const path = users + '/' + owner.id
  expect(await request('PATCH', path, owner.cookie, { status: 'disabled' })).toMatchObject({
    status: 400, body: { error: { code: 'SELF_DISABLE_FORBIDDEN' } },
  })
  expect(await request('DELETE', path, owner.cookie)).toMatchObject({
    status: 400, body: { error: { code: 'SELF_DELETE_FORBIDDEN' } },
  })
  expect(await snapshot(owner.id)).toEqual(before)
  await expectSetupClosed()
})

it('allows editing, disabling and deleting ordinary users', async () => {
  const id = await createUser('user')
  const path = users + '/' + id
  expect(await request('PATCH', path, owner.cookie, { displayName: 'Member', status: 'disabled' })).toMatchObject({
    status: 200, body: { user: { id, role: 'user', displayName: 'Member', status: 'disabled' } },
  })
  expect(await request('DELETE', path, owner.cookie)).toMatchObject({ status: 200, body: { ok: true } })
  expect(await prisma.user.findUnique({ where: { id } })).toBeNull()
  await expectSetupClosed()
})

it('allows demoting, disabling or deleting a redundant admin', async () => {
  const id = await createUser('admin')
  const path = users + '/' + id
  for (const change of [{ role: 'user' }, { role: 'admin' }, { status: 'disabled' }, { status: 'active' }]) {
    expect(await request('PATCH', path, owner.cookie, change)).toMatchObject({
      status: 200, body: { user: { id, ...change } },
    })
  }
  expect(await request('DELETE', path, owner.cookie)).toMatchObject({ status: 200, body: { ok: true } })
  expect(await prisma.user.findUnique({ where: { id } })).toBeNull()
  expect(await prisma.user.count({ where: activeAdmin })).toBe(1)
  await expectSetupClosed()
})

// 只暂停已读取的会话，不在 SQLite 写事务内等待另一个写者。
function pauseSessionReads(count: number) {
  const gate = Promise.withResolvers<void>()
  let reads = 0
  afterSessionRead = async () => {
    if (++reads === count) afterSessionRead = undefined
    await gate.promise
  }
  return {
    ready: () => vi.waitFor(() => expect(reads).toBe(count), { timeout: 3000 }),
    release: gate.resolve,
  }
}

it('commits exactly one of two concurrent self-demotions', async () => {
  const admins = [owner, await createSecondAdmin()]
  const gate = pauseSessionReads(2)
  const pending = Promise.all(admins.map(({ id, cookie }) =>
    request('PATCH', users + '/' + id, cookie, { role: 'user' })))
  try {
    await gate.ready()
  } finally {
    gate.release()
  }
  const results = await pending
  expect(results.map(result => result.status).sort()).toEqual([200, 409])
  const survivor = admins[results.findIndex(result => result.status === 409)]!
  expect(results.find(result => result.status === 409)?.body.error?.code).toBe('LAST_ACTIVE_ADMIN_REQUIRED')
  expect(await prisma.user.findMany({ where: activeAdmin, select: { id: true } })).toEqual([{ id: survivor.id }])
  expect(await prisma.user.count({ where: { role: 'user', status: 'active' } })).toBe(1)
  expect(await prisma.auditLog.count({ where: { action: 'admin.user.update' } })).toBe(1)
  await expectSetupClosed()
}, 20000)

it.each(['PATCH', 'DELETE'])('rolls back %s when the other admin is demoted in flight', async (method) => {
  const { id } = await createSecondAdmin()
  const account = await prisma.account.create({ data: { email: 'private@example.test', provider: 'imap', ownerUserId: id } })
  await prisma.sentMessage.create({
    data: { accountId: account.id, scheduledByUserId: id, to: 'to@example.test', subject: 'Later', status: 'scheduled' },
  })
  await prisma.agentApp.create({ data: { name: 'Test', createdByUserId: id } })
  await prisma.systemSetting.create({ data: { key: 'ai.user.' + id + '.model', value: 'test' } })
  const before = await snapshot(id)
  const gate = pauseSessionReads(1)
  const pending = request(method, users + '/' + id, owner.cookie, method === 'PATCH' ? { status: 'disabled' } : undefined)
  try {
    await gate.ready()
    expect(await request('PATCH', users + '/' + owner.id, owner.cookie, { role: 'user' })).toMatchObject({
      status: 200, body: { user: { role: 'user' } },
    })
  } finally {
    gate.release()
  }
  expect(await pending).toMatchObject({ status: 409, body: { error: { code: 'LAST_ACTIVE_ADMIN_REQUIRED' } } })
  expect(await snapshot(id)).toEqual(before)
  await expectSetupClosed()
}, 20000)

it('keeps anonymous setup closed even if no admin remains after an out-of-band change', async () => {
  await prisma.user.update({ where: { id: owner.id }, data: { role: 'user' } })
  expect(await prisma.user.count({ where: { role: 'admin' } })).toBe(0)
  await expectSetupClosed()
})
