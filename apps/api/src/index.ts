import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import Koa from 'koa'
import Router from '@koa/router'
import bodyParser from 'koa-bodyparser'
import cors from '@koa/cors'
import serve from 'koa-static'
import send from 'koa-send'
import { prisma } from '../../../server/utils/prisma.js'

const SESSION_COOKIE = 'lumina_session'
const port = Number(process.env.PORT ?? process.env.API_PORT ?? 3000)
const host = process.env.HOST ?? '0.0.0.0'
const webRoot = resolve(process.cwd(), process.env.WEB_DIST_DIR ?? 'apps/web/dist')

const app = new Koa()
const router = new Router()

app.proxy = true

app.use(async (ctx, next) => {
  try {
    await next()
  } catch (error) {
    const status = typeof error === 'object' && error && 'status' in error && typeof error.status === 'number'
      ? error.status
      : 500
    const message = error instanceof Error ? error.message : 'Internal Server Error'
    ctx.status = status
    ctx.body = {
      error: {
        message: status >= 500 ? 'Internal Server Error' : message,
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

app.use(router.routes())
app.use(router.allowedMethods())

if (existsSync(webRoot)) {
  app.use(serve(webRoot))
  app.use(async (ctx, next) => {
    if (ctx.method !== 'GET' || ctx.path.startsWith('/api/')) {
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

async function hasAdminUser() {
  return await prisma.user.count({ where: { role: 'admin' } }) > 0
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
