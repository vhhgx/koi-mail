import { applyTaskPatch } from './write.js'
import type Router from '@koa/router'
import type Koa from 'koa'
import { createHash, randomBytes } from 'node:crypto'
import { prisma } from '../../../../../server/utils/prisma.js'
import { asRecord, readBearerToken } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'
import { requireUser } from '../../shared/session.js'

const hash = (token: string) => createHash('sha256').update(token).digest('hex')
const publicKeyFields = {
  id: true, label: true, autoCapture: true, allowStatus: true, allowEdit: true, allowDelete: true, createdAt: true,
  expiresAt: true, revokedAt: true, lastUsedAt: true,
}
async function discovery() {
  const instance = await prisma.connectInstance.findUnique({ where: { id: 1 } })
    ?? await prisma.connectInstance.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} })
  return {
    appId: 'koi-mail', name: 'Koi Mail', protocolVersion: '1.0', instanceId: instance.instanceId,
    auth: { type: 'bearer' }, capabilities: ['todos', 'todos:write'],
  }
}

// This credential intentionally has no access to the mail or MCP routes.
async function authorize(ctx: Koa.Context) {
  ctx.set('Cache-Control', 'no-store')
  const token = readBearerToken(ctx)
  const key = token?.startsWith('koi_connect_') && await prisma.connectKey.findUnique({
    where: { tokenHash: hash(token!) },
    include: { user: { select: { id: true, displayName: true, email: true, status: true } } },
  })
  const now = new Date()
  if (!key || key.revokedAt || key.expiresAt <= now || key.user.status !== 'active') {
    throw createHttpError(401, '请重新授权此应用', 'CONNECT_UNAUTHORIZED')
  }
  if (!key.lastUsedAt || now.getTime() - key.lastUsedAt.getTime() > 300_000) {
    await prisma.connectKey.update({ where: { id: key.id }, data: { lastUsedAt: now } })
  }
  const { appId, instanceId } = await discovery()
  return {
    appId, instanceId, user: { id: key.user.id, name: key.user.displayName || key.user.email },
    permissions: [
      'todos:read',
      ...(key.allowStatus ? ['todos:status'] : []),
      ...(key.allowEdit ? ['todos:edit'] : []),
      ...(key.allowDelete ? ['todos:delete'] : []),
    ], expiresAt: key.expiresAt,
  }
}

export function registerConnect(router: Router) {
  router.get('/.well-known/orbit.json', async (ctx) => {
    ctx.set('Cache-Control', 'no-store')
    ctx.body = await discovery()
  })
  router.get('/api/connect/v1/me', async (ctx) => {
    ctx.body = await authorize(ctx)
  })
  router.get('/api/connect/v1/changes', async (ctx) => {
    const identity = await authorize(ctx)
    const userId = identity.user.id
    const raw = ctx.query.cursor ?? '0'
    if (typeof raw !== 'string' || !/^\d{1,10}$/.test(raw) || Number(raw) > 2147483647) {
      throw createHttpError(400, '无效的同步位置')
    }
    const cursor = Number(raw)
    const limit = 100
    ctx.body = await prisma.$transaction(async (tx) => {
      const rows = await tx.connectChange.findMany({
        where: { userId, revision: { gt: cursor } }, orderBy: { revision: 'asc' }, take: limit + 1,
      })
      const page = rows.slice(0, limit)
      const tasks = await tx.mailTask.findMany({
        where: { userId, id: { in: page.map(row => row.taskId) } },
        select: { id: true, title: true, priority: true, dueAt: true, status: true, sourceEmailId: true, createdAt: true },
      })
      const byId = new Map(tasks.map(task => [task.id, task]))
      return {
        ...identity, cursor: String(page.at(-1)?.revision ?? cursor), hasMore: rows.length > limit,
        changes: page.map(({ revision, taskId }) => {
          const task = byId.get(taskId)
          const id = String(revision)
          if (!task) return { id, type: 'todo.deleted', data: { id: taskId } }
          return {
            id, type: task.status === 'done' ? 'todo.completed' : 'todo.upsert',
            data: {
              id: task.id, title: task.title, dueAt: task.dueAt, createdAt: task.createdAt,
              priority: task.priority === 'normal' ? 'medium' : task.priority,
              sourceUrl: task.sourceEmailId ? '/?emailId=' + encodeURIComponent(task.sourceEmailId) : '/',
            },
          }
        }),
      }
    })
  })

  router.patch('/api/connect/v1/tasks/:id', async (ctx) => {
    const identity = await authorize(ctx)
    const result = await applyTaskPatch(hash(readBearerToken(ctx)!), ctx.params.id, asRecord(ctx.request.body))
    ctx.body = { ...identity, ...result }
  })

  router.get('/api/connect/keys', async (ctx) => {
    const { id: userId } = await requireUser(ctx)
    ctx.set('Cache-Control', 'no-store')
    ctx.body = { keys: await prisma.connectKey.findMany({
      where: { userId }, select: publicKeyFields, orderBy: { createdAt: 'desc' },
    }) }
  })
  router.post('/api/connect/keys', async (ctx) => {
    const { id: userId } = await requireUser(ctx)
    const body = asRecord(ctx.request.body)
    const label = typeof body.label === 'string' ? body.label.trim() : ''
    if (!label || label.length > 60) throw createHttpError(400, '请填写连接名称（最多 60 字）')
    const token = 'koi_connect_' + randomBytes(32).toString('base64url')
    const key = await prisma.connectKey.create({
      data: {
        allowStatus: body.allowStatus === true, allowEdit: body.allowEdit === true, allowDelete: body.allowDelete === true,
        label, userId, autoCapture: body.autoCapture === true, tokenHash: hash(token),
        expiresAt: new Date(Date.now() + 90 * 86400_000),
      },
      select: publicKeyFields,
    })
    ctx.set('Cache-Control', 'no-store')
    ctx.body = { key, token }
  })
  router.delete('/api/connect/keys/:id', async (ctx) => {
    const { id: userId } = await requireUser(ctx)
    const result = await prisma.connectKey.updateMany({
      where: { id: ctx.params.id, userId, revokedAt: null }, data: { revokedAt: new Date() },
    })
    if (!result.count) throw createHttpError(404, '授权不存在或已撤销')
    ctx.body = { ok: true }
  })
}
