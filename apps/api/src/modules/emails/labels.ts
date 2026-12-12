import type Router from '@koa/router'
import { Prisma } from '@prisma/client'
import { asOptionalRecord, deserializeStringArray } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { isUserVisibleLabel, readUserLabels, writeUserLabels } from './user-labels.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireUser } from '../../shared/session.js'

export function registerEmailsLabels(router: Router) {
  router.get('/api/labels', async (ctx) => {
    const user = await requireUser(ctx)
    const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canRead')
    const storedLabels = await readUserLabels(user.id)
    const labelMap = new Map<string, { name: string; color?: string; count: number; unreadCount: number }>()

    for (const item of storedLabels) {
      if (isUserVisibleLabel(item.name)) {
        labelMap.set(item.name, { name: item.name, color: item.color, count: 0, unreadCount: 0 })
      }
    }

    if (!authorizedAccountIds || authorizedAccountIds.length > 0) {
      // 标签存在 labelsJson 里，用 json_each 在 SQL 侧聚合，避免把整张邮件表读进内存计数。
      const accountFilter = authorizedAccountIds
        ? Prisma.sql`AND e.accountId IN (${Prisma.join(authorizedAccountIds)})`
        : Prisma.empty
      const rows = await prisma.$queryRaw<Array<{ name: string, count: number | bigint, unreadCount: number | bigint }>>(Prisma.sql`
      SELECT je.value AS name,
             COUNT(*) AS count,
             SUM(CASE WHEN e.isRead = 0 THEN 1 ELSE 0 END) AS unreadCount
      FROM "Email" e, json_each(e.labelsJson) je
      WHERE e.isDeleted = 0
        AND e.labelsJson != '[]'
        AND json_valid(e.labelsJson)
        ${accountFilter}
      GROUP BY je.value
    `)
      for (const row of rows) {
        const name = String(row.name ?? '').trim()
        if (!isUserVisibleLabel(name)) continue
        const existing = labelMap.get(name) ?? { name, count: 0, unreadCount: 0 }
        existing.count += Number(row.count)
        existing.unreadCount += Number(row.unreadCount)
        labelMap.set(name, existing)
      }
    }

    const labels = [...labelMap.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'))
    ctx.body = { labels }
  })

  router.post('/api/labels', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asOptionalRecord(ctx.request.body)
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const color = typeof body.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.color.trim()) ? body.color.trim().toLowerCase() : undefined
    if (!name) throw createHttpError(400, '标签名称不能为空', 'LABEL_NAME_REQUIRED')
    if (name.length > 32) throw createHttpError(400, '标签名称不能超过 32 个字符', 'LABEL_NAME_TOO_LONG')
    if (!isUserVisibleLabel(name)) throw createHttpError(400, '不能使用系统保留标签名', 'LABEL_NAME_RESERVED')

    const stored = await readUserLabels(user.id)
    const existingIdx = stored.findIndex((item) => item.name === name)
    if (existingIdx >= 0) {
      stored[existingIdx] = { name, ...(color ? { color } : stored[existingIdx].color ? { color: stored[existingIdx].color } : {}) }
    } else {
      stored.push({ name, ...(color ? { color } : {}) })
    }
    await writeUserLabels(user.id, stored)
    ctx.body = { label: stored.find((item) => item.name === name) }
  })

  router.delete('/api/labels/:name', async (ctx) => {
    const user = await requireUser(ctx)
    const name = decodeURIComponent(String(ctx.params.name || '')).trim()
    if (!name) throw createHttpError(400, '标签名称不能为空', 'LABEL_NAME_REQUIRED')

    const stored = await readUserLabels(user.id)
    await writeUserLabels(user.id, stored.filter((item) => item.name !== name))

    const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canWrite')
    if (!authorizedAccountIds || authorizedAccountIds.length > 0) {
      const taggedEmails = await prisma.email.findMany({
        where: {
          isDeleted: false,
          labelsJson: { contains: JSON.stringify(name) },
          ...(authorizedAccountIds ? { accountId: { in: authorizedAccountIds } } : {}),
        },
        select: { id: true, labelsJson: true },
      })
      for (const email of taggedEmails) {
        const nextLabels = deserializeStringArray(email.labelsJson).filter((item) => item !== name)
        await prisma.email.update({
          where: { id: email.id },
          data: { labelsJson: JSON.stringify(nextLabels) },
        })
      }
    }

    ctx.body = { ok: true }
  })
}
