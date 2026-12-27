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
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const email = 'owner@example.test'
const remoteIp = '192.0.2.17'
const marker = { key: 'auth.setup.completed' }
const newToken = () => randomBytes(32).toString('base64url')
let dir: string
let token: string
let prisma: PrismaClient
let server: Server
let origin: string

async function start() {
  vi.resetModules()
  const datasourceUrl = `file:${join(dir, 'setup.db')}?connection_limit=1`
  vi.stubEnv('DATABASE_URL', datasourceUrl)
  prisma = new PrismaClient({ datasourceUrl })
  vi.doMock('../server/utils/prisma', () => ({ prisma }))
  const { registerAuthRoutes } = await import('../apps/api/src/modules/auth/routes')
  const { csrfWriteProtection } = await import('../apps/api/src/middleware/csrf')
  const { errorHandler } = await import('../apps/api/src/middleware/error-handler')
  const { backfillSetupCompletion } = await import('../apps/api/src/modules/auth/setup')
  await backfillSetupCompletion()

  const router = new Router()
  registerAuthRoutes(router)
  const app = new Koa()
  // TCP 只监听回环，在 Koa 读取来源地址前模拟远端连接，独立于客户端转发头。
  app.use(async (ctx, next) => {
    Object.defineProperty(ctx.req.socket, 'remoteAddress', { configurable: true, value: remoteIp })
    await next()
  })
  app.use(errorHandler).use(bodyParser()).use(csrfWriteProtection).use(router.routes())
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing test port')
  origin = `http://127.0.0.1:${address.port}`
}

async function stop() {
  await server?.[Symbol.asyncDispose]()
  await prisma?.$disconnect()
}

beforeEach(async () => {
  token = newToken()
  vi.stubEnv('KOI_SETUP_TOKEN', token)
  vi.stubEnv('APP_BASE_URL', 'http://127.0.0.1')
  dir = mkdtempSync(join(process.cwd(), '.setup-security-'))
  const db = new DatabaseSync(join(dir, 'setup.db'))
  try {
    db.exec(readFileSync(new URL('../prisma/migrations/20260830000000_baseline/migration.sql', import.meta.url), 'utf8'))
  } finally {
    db.close()
  }
  await start()
})

afterEach(async () => {
  await stop()
  vi.doUnmock('../server/utils/prisma')
  vi.resetModules()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  rmSync(dir, { recursive: true, force: true })
})

async function setup(setupToken?: string, options: {
  email?: string
  path?: string
  omitAction?: boolean
  headers?: Record<string, string>
} = {}) {
  const response = await fetch(origin + (options.path ?? '/api/setup'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(!options.omitAction && { 'X-Koi-Action': 'true' }),
      ...options.headers,
    },
    body: JSON.stringify({
      email: options.email ?? email,
      password: randomBytes(16).toString('hex').replaceAll('123456', 'X') + 'Qz9!',
      setupToken,
    }),
  })
  const body = await response.json() as { error?: { code: string } }
  return { status: response.status, code: body.error?.code, cookie: response.headers.has('set-cookie') }
}

function denied(code: string, status = 403) {
  return { status, code, cookie: false }
}

async function expectSetupRequired(required: boolean) {
  const response = await fetch(origin + '/api/auth/me')
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ user: null, setupRequired: required })
}

async function expectNoSetupWrites() {
  expect(await prisma.user.count({ where: { role: 'admin' } })).toBe(0)
  expect(await prisma.systemSetting.count({ where: marker })).toBe(0)
  expect(await prisma.session.count()).toBe(0)
  expect(await prisma.auditLog.count({ where: { action: 'setup.admin_created' } })).toBe(0)
  await expectSetupRequired(true)
}

it('rejects missing and incorrect credentials even with spoofed loopback headers', async () => {
  const invalid = denied('SETUP_TOKEN_INVALID')
  expect(await setup()).toEqual(invalid)
  expect(await setup(newToken())).toEqual(invalid)
  expect(await setup(undefined, {
    headers: { Forwarded: 'for=127.0.0.1', 'X-Forwarded-For': '127.0.0.1', 'X-Real-IP': '127.0.0.1' },
  })).toEqual(invalid)
  await expectNoSetupWrites()
  expect(await prisma.user.count()).toBe(0)
})

it('fails closed when the server has no setup credential', async () => {
  vi.stubEnv('KOI_SETUP_TOKEN', undefined)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  expect(await setup(token)).toEqual(denied('SETUP_TOKEN_NOT_CONFIGURED', 503))
  await expectNoSetupWrites()
})

it('requires the write header for anonymous and Bearer requests with a valid credential', async () => {
  const missing = denied('WRITE_ACTION_HEADER_REQUIRED')
  expect(await setup(token, { omitAction: true })).toEqual(missing)
  expect(await setup(token, {
    path: '/Api/Setup/', omitAction: true, headers: { Authorization: 'Bearer ' + newToken() },
  })).toEqual(missing)
  expect(await prisma.auditLog.count({
    where: { action: 'security.write_header.missing', ip: remoteIp, status: 'failure' },
  })).toBe(2)
  await expectNoSetupWrites()
})

it('rolls back the claim on a duplicate email and permits a valid retry', async () => {
  await prisma.user.create({ data: { email, role: 'user', passwordHash: 'unused' } })
  expect(await setup(token)).toEqual(denied('SETUP_USERNAME_CONFLICT', 409))
  await expectNoSetupWrites()
  expect(await prisma.user.count({ where: { email, role: 'user' } })).toBe(1)
  const other = 'retry@example.test'
  expect((await setup(token, { email: other })).status).toBe(200)
  expect(await prisma.user.count({ where: { email: other, role: 'admin' } })).toBe(1)
  await expectSetupRequired(false)
})

it('backfills a legacy admin on startup and keeps setup closed after demotion', async () => {
  const admin = await prisma.user.create({ data: { email, role: 'admin', passwordHash: 'unused' } })
  expect(await prisma.systemSetting.count({ where: marker })).toBe(0)
  await expectSetupRequired(false)
  const blocked = denied('SETUP_ALREADY_COMPLETE')
  expect(await setup(token, { email: 'other@example.test' })).toEqual(blocked)
  await stop()
  await start()
  expect(await prisma.systemSetting.count({ where: marker })).toBe(1)
  await prisma.user.update({ where: { id: admin.id }, data: { role: 'user' } })
  await expectSetupRequired(false)
  expect(await setup(token, { email: 'other@example.test' })).toEqual(blocked)
  expect(await prisma.user.count()).toBe(1)
  expect(await prisma.session.count()).toBe(0)
  expect(await prisma.auditLog.count({ where: { action: 'setup.admin_created' } })).toBe(0)
})

it('persists completion across restart even after the initial admin is deleted', async () => {
  expect((await setup(token)).status).toBe(200)
  await prisma.user.delete({ where: { email } })
  await stop()
  const rotated = newToken()
  vi.stubEnv('KOI_SETUP_TOKEN', rotated)
  await start()
  await expectSetupRequired(false)
  expect(await setup(rotated)).toEqual(denied('SETUP_ALREADY_COMPLETE'))
  expect(await prisma.user.count()).toBe(0)
  expect(await prisma.systemSetting.count({ where: marker })).toBe(1)
  expect(await prisma.session.count()).toBe(0)
  expect(await prisma.auditLog.count({ where: { action: 'setup.admin_created' } })).toBe(1)
})

// 模拟本机交互终端。只在内存中提取一次性凭证，断言和日志均不包含其内容。
async function prepareLocalToken() {
  const { preparePortableSetup } = await import('../apps/api/src/modules/auth/setup')
  let captured = ''
  const terminal = Object.create(process, {
    stdin: { value: { isTTY: true } },
    stdout: { value: {
      isTTY: true,
      write(line: string) {
        captured = line.trim().match(/[A-Za-z0-9_-]{43}$/)?.[0] ?? ''
        return true
      },
    } },
  })
  vi.stubGlobal('process', terminal)
  try {
    await preparePortableSetup()
  } finally {
    vi.unstubAllGlobals()
  }
  expect(Boolean(captured)).toBe(true)
  return captured
}

it('rotates the portable terminal credential on restart before setup', async () => {
  for (const key of ['KOI_SETUP_TOKEN', 'SSH_TTY', 'SSH_CONNECTION', 'SSH_CLIENT']) {
    vi.stubEnv(key, undefined)
  }
  const previous = await prepareLocalToken()
  await stop()
  await start()
  const current = await prepareLocalToken()
  expect(await setup(previous)).toEqual(denied('SETUP_TOKEN_INVALID'))
  await expectNoSetupWrites()
  expect((await setup(current)).status).toBe(200)
  expect(await setup(current)).toEqual(denied('SETUP_ALREADY_COMPLETE'))
  await expectSetupRequired(false)
})
