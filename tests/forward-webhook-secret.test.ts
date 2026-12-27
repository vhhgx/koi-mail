import { createHmac, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import type { Server } from 'node:http'
import Router from '@koa/router'
import Koa from 'koa'
import bodyParser from 'koa-bodyparser'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { registerAgentsForwarding } from '../apps/api/src/modules/agents/forwarding'
import { getErrorCode, getErrorStatus } from '../apps/api/src/shared/errors'
import { readForwardOptions, submitForwardWebhookBody } from '../scripts/koi-forward-common'

const { ingest, replay } = vi.hoisted(() => ({
  ingest: vi.fn(),
  replay: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }), create: vi.fn() },
}))
vi.mock('../server/utils/prisma', () => ({ prisma: { idempotencyRecord: replay } }))
vi.mock('../server/utils/agent-dedicated-forwarding', () => ({
  normalizeForwardedMessagePayload: (payload: unknown) => payload,
  ingestForwardedMessageToDedicatedMailbox: ingest,
}))
vi.mock('../apps/api/src/shared/audit', () => ({ writeAuditLog: vi.fn() }))
vi.mock('../apps/api/src/shared/session', () => ({ requireUser: vi.fn() }))
vi.mock('../apps/api/src/shared/permissions', () => ({ requireAccountPermission: vi.fn() }))

const example = 'replace-with-a-long-random-forward-webhook-secret'
const payload = { targetAccountId: 'box', fromAddress: 'sender@example.org', subject: 'Test' }
const body = JSON.stringify(payload)
let server: Server
let url: string

beforeAll(async () => {
  const app = new Koa()
  const router = new Router()
  registerAgentsForwarding(router)
  app.use(async (ctx, next) => {
    try {
      await next()
    } catch (error) {
      ctx.status = getErrorStatus(error)
      ctx.body = { code: getErrorCode(error) }
    }
  })
  app.use(bodyParser()).use(router.routes())
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing test port')
  url = `http://127.0.0.1:${address.port}/api/agent-dedicated/forwarded-messages/webhook`
})

afterAll(() => { server?.close() })
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function gatewayEnv(secret?: string) {
  return {
    KOI_FORWARD_WEBHOOK_URL: url,
    KOI_FORWARD_TARGET_ACCOUNT_ID: payload.targetAccountId,
    KOI_FORWARD_WEBHOOK_SECRET: secret,
  }
}

it('leaves the example webhook disabled', () => {
  const env = readFileSync(new URL('../.env.example', import.meta.url), 'utf8')
  expect(env).toMatch(/^KOI_FORWARD_WEBHOOK_SECRET=(?:"")?$/m)
})

it.each([
  { secret: undefined, code: 'FORWARD_WEBHOOK_NOT_CONFIGURED' },
  { secret: '', code: 'FORWARD_WEBHOOK_NOT_CONFIGURED' },
  { secret: '   ', code: 'FORWARD_WEBHOOK_NOT_CONFIGURED' },
  { secret: example, code: 'FORWARD_WEBHOOK_SECRET_WEAK' },
  { secret: `  ${example}  `, code: 'FORWARD_WEBHOOK_SECRET_WEAK' },
  { secret: 'replace-with-a-long-random-secret', code: 'FORWARD_WEBHOOK_SECRET_WEAK' },
  { secret: 'koi-mail-development-secret', code: 'FORWARD_WEBHOOK_SECRET_WEAK' },
  { secret: ` ${'x'.repeat(23)} `, code: 'FORWARD_WEBHOOK_SECRET_WEAK' },
])('rejects invalid configuration on both sides without ingesting mail (case %#)', async ({ secret, code }) => {
  vi.stubEnv('KOI_FORWARD_WEBHOOK_SECRET', secret)
  expect(() => readForwardOptions(new Map(), gatewayEnv(secret))).toThrow('KOI_FORWARD_WEBHOOK_SECRET')

  const timestamp = String(Date.now())
  const signature = createHmac('sha256', secret?.trim() ?? '').update(`${timestamp}.${body}`).digest('hex')
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-koi-forward-timestamp': timestamp,
      'x-koi-forward-signature': `sha256=${signature}`,
    },
    body,
  })
  expect(response.status).toBe(503)
  expect(await response.json()).toEqual({ code })
  expect(replay.create).not.toHaveBeenCalled()
  expect(ingest).not.toHaveBeenCalled()
})

it('rejects a placeholder CLI override and blocks direct submission before fetch', async () => {
  const env = gatewayEnv(randomBytes(32).toString('hex'))
  expect(() => readForwardOptions(new Map([['secret', example]]), env)).toThrow('--secret')
  const options = readForwardOptions(new Map(), env)
  vi.stubGlobal('fetch', vi.fn())
  await expect(submitForwardWebhookBody(body, { ...options, secret: example })).rejects.toThrow('--secret')
  expect(fetch).not.toHaveBeenCalled()
})

it('rejects mismatched valid secrets before recording or ingesting the message', async () => {
  vi.stubEnv('KOI_FORWARD_WEBHOOK_SECRET', randomBytes(32).toString('hex'))
  const options = readForwardOptions(new Map(), gatewayEnv(randomBytes(32).toString('hex')))

  await expect(submitForwardWebhookBody(body, options)).rejects.toThrow(/HTTP 401.*FORWARD_WEBHOOK_SIGNATURE_INVALID/)
  expect(replay.create).not.toHaveBeenCalled()
  expect(ingest).not.toHaveBeenCalled()
})

it('signs and accepts a message with an independent 24-character secret', async () => {
  const secret = randomBytes(18).toString('base64')
  vi.stubEnv('KOI_FORWARD_WEBHOOK_SECRET', secret)
  const options = readForwardOptions(new Map(), gatewayEnv(`  ${secret}  `))
  expect(options.secret).toBe(secret)
  ingest.mockResolvedValueOnce({
    created: true, skipped: false, emailId: 'mail',
    targetAccount: { id: 'box', email: 'box@example.org', defaultAgentAppId: null },
  })
  const response = await submitForwardWebhookBody(body, options)
  expect(response.status).toBe(200)
  expect(ingest).toHaveBeenCalledExactlyOnceWith(payload)
})
