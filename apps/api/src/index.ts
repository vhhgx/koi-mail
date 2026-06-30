import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import Koa from 'koa'
import Router from '@koa/router'
import bodyParser from 'koa-bodyparser'
import cors from '@koa/cors'
import serve from 'koa-static'
import send from 'koa-send'
import { prisma } from '../../../server/utils/prisma.js'

const SESSION_COOKIE = 'lumina_session'
const SESSION_TTL_DAYS = 7
const MIN_PASSWORD_LENGTH = 12
const port = Number(process.env.PORT ?? process.env.API_PORT ?? 3000)
const host = process.env.HOST ?? '0.0.0.0'
const webRoot = resolve(process.cwd(), process.env.WEB_DIST_DIR ?? 'apps/web/dist')
const scrypt = promisify(scryptCallback)

const app = new Koa()
const router = new Router()

app.proxy = true

app.use(async (ctx, next) => {
  try {
    await next()
  } catch (error) {
    const status = getErrorStatus(error)
    const message = error instanceof Error ? error.message : 'Internal Server Error'
    ctx.status = status
    ctx.body = {
      error: {
        code: getErrorCode(error),
        message: status >= 500 ? 'Internal Server Error' : message,
        details: getErrorDetails(error),
      },
    }
    if (status >= 500) {
      console.error(error)
    }
  }
})

app.use(cors({
  credentials: true,
  origin: (ctx) => ctx.get('origin') || '*',
}))
app.use(bodyParser())

router.get('/api/health', async (ctx) => {
  await prisma.$queryRaw`SELECT 1`
  ctx.body = {
    ok: true,
    service: 'lumina-mail-api',
    runtime: 'koa',
  }
})

router.get('/api/auth/me', async (ctx) => {
  const user = await getCurrentUser(ctx)
  ctx.body = {
    user: user ? serializeUser(user) : null,
    setupRequired: !(await hasAdminUser()),
  }
})

router.post('/api/auth/login', async (ctx) => {
  const payload = normalizeLoginPayload(ctx.request.body)
  const user = await prisma.user.findUnique({ where: { email: payload.email } })

  const isValidLogin = user && user.status === 'active' && await verifyPassword(payload.password, user.passwordHash)
  if (!isValidLogin) {
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorEmail: payload.email,
      action: 'auth.login.failure',
      targetType: 'user',
      targetId: user?.id ?? null,
      status: 'failure',
      errorSummary: '邮箱或密码不正确',
    })
    ctx.throw(401, 'Email or password is incorrect')
    return
  }

  const session = await createSession(ctx, user.id)
  await writeAuditLog(ctx, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'auth.login.success',
    targetType: 'user',
    targetId: user.id,
    metadata: { sessionId: session.id },
  })

  ctx.body = {
    user: serializeUser(user),
  }
})

router.post('/api/auth/logout', async (ctx) => {
  const user = await getCurrentUser(ctx)
  await destroySession(ctx)
  await writeAuditLog(ctx, {
    actorType: 'user',
    actorId: user?.id ?? null,
    actorEmail: user?.email ?? null,
    action: 'auth.logout',
    targetType: 'user',
    targetId: user?.id ?? null,
  })
  ctx.body = { ok: true }
})

router.post('/api/setup', async (ctx) => {
  if (await hasAdminUser()) {
    ctx.throw(403, 'Setup is already complete')
  }

  const payload = normalizeSetupPayload(ctx.request.body)
  const user = await prisma.user.create({
    data: {
      email: payload.email,
      displayName: payload.displayName,
      passwordHash: await hashPassword(payload.password),
      role: 'admin',
      status: 'active',
    },
  })

  await createSession(ctx, user.id)
  await writeAuditLog(ctx, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'setup.admin_created',
    targetType: 'user',
    targetId: user.id,
  })

  ctx.body = {
    user: serializeUser(user),
  }
})

app.use(router.routes())
app.use(router.allowedMethods())

if (existsSync(webRoot)) {
  app.use(serve(webRoot))
  app.use(async (ctx, next) => {
    if ((ctx.method !== 'GET' && ctx.method !== 'HEAD') || ctx.path.startsWith('/api/')) {
      await next()
      return
    }

    await send(ctx, 'index.html', { root: webRoot })
  })
}

app.listen(port, host, () => {
  console.log(`Lumina Mail Koa API listening on http://${host}:${port}`)
})

type AuthUser = {
  id: string
  email: string
  displayName: string | null
  role: string
  status: string
}

async function getCurrentUser(ctx: Koa.Context): Promise<AuthUser | null> {
  const token = ctx.cookies.get(SESSION_COOKIE)
  if (!token) {
    return null
  }

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          displayName: true,
          role: true,
          status: true,
        },
      },
    },
  })

  if (!session || session.revokedAt || session.expiresAt <= new Date() || session.user.status !== 'active') {
    ctx.cookies.set(SESSION_COOKIE, '', { path: '/', maxAge: 0 })
    return null
  }

  const now = new Date()
  if (!session.lastSeenAt || now.getTime() - session.lastSeenAt.getTime() > 5 * 60 * 1000) {
    await prisma.session.update({
      where: { id: session.id },
      data: { lastSeenAt: now },
    }).catch(() => undefined)
  }

  return session.user
}

async function createSession(ctx: Koa.Context, userId: string) {
  const token = randomBytes(32).toString('base64url')
  const tokenHash = hashSessionToken(token)
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000)

  const session = await prisma.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
      ip: getRequestIp(ctx),
      userAgent: ctx.get('user-agent') || null,
      lastSeenAt: new Date(),
    },
  })

  ctx.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(ctx),
    path: '/',
    expires: expiresAt,
  })

  return session
}

async function destroySession(ctx: Koa.Context) {
  const token = ctx.cookies.get(SESSION_COOKIE)
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: hashSessionToken(token) } })
  }

  ctx.cookies.set(SESSION_COOKIE, '', { path: '/', maxAge: 0 })
}

async function hasAdminUser() {
  return await prisma.user.count({ where: { role: 'admin' } }) > 0
}

async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('base64url')
  const derived = await scrypt(password, salt, 64) as Buffer
  return `scrypt$${salt}$${derived.toString('base64url')}`
}

async function verifyPassword(password: string, hash: string) {
  const [algorithm, salt, stored] = hash.split('$')
  if (algorithm !== 'scrypt' || !salt || !stored) {
    return false
  }

  const derived = await scrypt(password, salt, 64) as Buffer
  const storedBuffer = Buffer.from(stored, 'base64url')
  return storedBuffer.length === derived.length && timingSafeEqual(storedBuffer, derived)
}

function serializeUser(user: AuthUser) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    status: user.status,
  }
}

function hashSessionToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

function normalizeLoginPayload(input: unknown) {
  const body = asRecord(input)
  return {
    email: normalizeEmail(body.email),
    password: normalizePassword(body.password, 1),
  }
}

function normalizeSetupPayload(input: unknown) {
  const body = asRecord(input)
  const email = normalizeEmail(body.email)
  const displayName = normalizeOptionalString(body.displayName, '显示名称')
  return {
    email,
    displayName,
    password: normalizePassword(body.password, { email, displayName }),
  }
}

function normalizeEmail(value: unknown) {
  if (typeof value !== 'string') {
    throw createHttpError(400, '用户邮箱不能为空', 'USER_EMAIL_REQUIRED')
  }

  const email = value.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw createHttpError(400, '用户邮箱格式不正确', 'USER_EMAIL_INVALID')
  }

  return email
}

function normalizePassword(value: unknown, context: { email?: string, displayName?: string | null } | number) {
  if (typeof value !== 'string') {
    throw createHttpError(400, '用户密码不能为空', 'USER_PASSWORD_REQUIRED')
  }

  const minLength = typeof context === 'number' ? context : MIN_PASSWORD_LENGTH
  if (value.length < minLength) {
    throw createHttpError(400, `用户密码至少需要 ${minLength} 位`, 'USER_PASSWORD_TOO_SHORT')
  }

  if (value.length > 256) {
    throw createHttpError(400, '用户密码不能超过 256 位', 'USER_PASSWORD_TOO_LONG')
  }

  if (typeof context !== 'number') {
    assertStrongPassword(value, context)
  }

  return value
}

function assertStrongPassword(password: string, context: { email?: string, displayName?: string | null }) {
  const checks = [
    /[a-z]/.test(password),
    /[A-Z]/.test(password),
    /\d/.test(password),
    /[^A-Za-z0-9]/.test(password),
  ]
  if (checks.filter(Boolean).length < 3) {
    throw createHttpError(400, '用户密码必须至少包含大写字母、小写字母、数字、符号中的 3 类', 'USER_PASSWORD_WEAK')
  }

  const lowerPassword = password.toLowerCase()
  const weakValues = [
    'password',
    'admin',
    'qwerty',
    '123456',
    context.email?.split('@')[0],
    context.displayName,
  ]
    .filter((value): value is string => typeof value === 'string' && value.trim().length >= 4)
    .map((value) => value.trim().toLowerCase())

  if (weakValues.some((value) => lowerPassword.includes(value))) {
    throw createHttpError(400, '用户密码不能包含常见弱口令、邮箱名称或显示名称', 'USER_PASSWORD_CONTAINS_WEAK_WORD')
  }
}

function normalizeOptionalString(value: unknown, field: string) {
  if (value === null || value === '') return null
  if (typeof value === 'undefined') return undefined
  if (typeof value !== 'string') {
    throw createHttpError(400, `${field}必须是文本`, 'FIELD_INVALID')
  }

  const text = value.trim()
  if (!text) return null
  if (text.length > 120 || /[\u0000-\u001f]/.test(text)) {
    throw createHttpError(400, `${field}格式不正确`, 'FIELD_INVALID')
  }

  return text
}

function asRecord(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw createHttpError(400, '请求体必须是对象', 'REQUEST_BODY_INVALID')
  }

  return value as Record<string, unknown>
}

function createHttpError(status: number, message: string, code?: string, details?: unknown) {
  const error = new Error(message) as Error & { status?: number, data?: unknown }
  error.status = status
  error.data = { code, details }
  return error
}

async function writeAuditLog(ctx: Koa.Context, input: {
  actorType: string
  actorId?: string | null
  actorEmail?: string | null
  action: string
  targetType?: string | null
  targetId?: string | null
  status?: string
  errorSummary?: string | null
  metadata?: unknown
}) {
  await prisma.auditLog.create({
    data: {
      actorType: input.actorType,
      actorId: input.actorId ?? null,
      actorEmail: input.actorEmail ?? null,
      action: input.action,
      targetType: input.targetType ?? null,
      targetId: input.targetId ?? null,
      ip: getRequestIp(ctx),
      userAgent: ctx.get('user-agent') || null,
      status: input.status ?? 'success',
      errorSummary: input.errorSummary ?? null,
      metadataJson: JSON.stringify(input.metadata ?? {}),
    },
  }).catch(() => undefined)
}

function isSecureRequest(ctx: Koa.Context) {
  return ctx.secure || ctx.get('x-forwarded-proto') === 'https'
}

function getRequestIp(ctx: Koa.Context) {
  return ctx.get('x-forwarded-for')?.split(',')[0]?.trim()
    || ctx.get('x-real-ip')
    || ctx.ip
    || null
}

function getErrorStatus(error: unknown) {
  if (typeof error === 'object' && error) {
    if ('status' in error && typeof error.status === 'number') return error.status
    if ('statusCode' in error && typeof error.statusCode === 'number') return error.statusCode
  }
  return 500
}

function getErrorCode(error: unknown) {
  if (typeof error === 'object' && error && 'data' in error) {
    const data = error.data
    if (typeof data === 'object' && data && 'code' in data && typeof data.code === 'string') {
      return data.code
    }
  }
  return undefined
}

function getErrorDetails(error: unknown) {
  if (typeof error === 'object' && error && 'data' in error) {
    const data = error.data
    if (typeof data === 'object' && data && 'details' in data) {
      return data.details
    }
  }
  return undefined
}
