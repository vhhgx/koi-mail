import { aiScope } from './scope.js'
import type Router from '@koa/router'
import {
  consumeAutoAiQuota,
  extractJsonFromAiText,
  runAiChat,
  stripHtmlToText,
  truncateText,
} from '../../../../../server/utils/ai-service.js'
import { UNTRUSTED_CONTENT_GUARD, wrapUntrustedDocument } from './prompts.js'
import { asOptionalRecord } from '../../shared/request.js'
import { createHttpError, getUnknownErrorMessage } from '../../shared/errors.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireEmailPermission } from '../../shared/permissions.js'

export function registerAiExtract(router: Router) {
  router.post('/api/ai/email/:id/extract', async (ctx) => {
    const id = String(ctx.params.id || '')
    const { user } = await requireEmailPermission(ctx, id, 'canRead')
    const email = await prisma.email.findUnique({ where: { id } })
    if (!email) throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')

    const body = asOptionalRecord(ctx.request.body)
    const isAuto = body.auto === true
    if (isAuto) {
      const existingCount = await prisma.mailTask.count({ where: { userId: user.id, sourceEmailId: email.id } })
        + await prisma.mailEvent.count({ where: { userId: user.id, sourceEmailId: email.id } })
      if (existingCount > 0) {
        ctx.body = { tasks: [], events: [], skipped: true, reason: 'already-extracted' }
        return
      }
      const quota = await consumeAutoAiQuota(user.id, aiScope(user))
      if (!quota.allowed) {
        ctx.body = { tasks: [], events: [], skipped: true, reason: 'daily-quota-exceeded' }
        return
      }
    }

    const plainBody = email.bodyText?.trim() || stripHtmlToText(email.bodyHtml) || email.snippet || ''
    try {
      const raw = await runAiChat([
        {
          role: 'system',
          content: `你是邮件待办与日程提取助手。从邮件中提取明确需要用户跟进的待办事项（tasks）和具体会议/日程（events）。当前参考时间：${new Date().toISOString()}。严格返回 JSON：{"tasks":[{"title":"待办内容","dueAt":"ISO时间或null","priority":"high|normal|low"}],"events":[{"title":"会议或日程标题","startAt":"ISO时间","endAt":"ISO时间或null","location":"地点或null","meetingUrl":"会议链接或null","attendees":["参与人"]}]}。若没有明确项则返回空数组。${UNTRUSTED_CONTENT_GUARD}`,
        },
        {
          role: 'user',
          content: `主题：${email.subject}\n发件人：${email.fromName || ''} <${email.fromAddress}>\n发件时间：${email.date.toISOString()}\n${wrapUntrustedDocument('email-body', truncateText(plainBody, 9000))}`,
        },
      ], { jsonMode: true, temperature: 0.2, ...aiScope(user) })

      const parsed = extractJsonFromAiText<{
        tasks?: Array<{ title?: string; dueAt?: string | null; priority?: string }>
        events?: Array<{ title?: string; startAt?: string; endAt?: string | null; location?: string | null; meetingUrl?: string | null; attendees?: string[] }>
      }>(raw)

      const existingTasks = await prisma.mailTask.findMany({ where: { userId: user.id, sourceEmailId: email.id }, select: { title: true } })
      const existingTaskTitles = new Set(existingTasks.map((t) => t.title.trim().toLowerCase()))
      const createdTasks = []
      for (const t of (parsed?.tasks ?? []).slice(0, 8)) {
        const title = t?.title?.trim()
        if (!title || existingTaskTitles.has(title.toLowerCase())) continue
        const dueRaw = t.dueAt ? new Date(t.dueAt) : null
        const dueAt = dueRaw && Number.isFinite(dueRaw.getTime()) ? dueRaw : null
        const priority = t.priority === 'high' || t.priority === 'low' ? t.priority : 'normal'
        createdTasks.push(await prisma.mailTask.create({
          data: { userId: user.id, title: title.slice(0, 300), dueAt, priority, sourceEmailId: email.id, senderEmail: email.fromAddress },
        }))
        existingTaskTitles.add(title.toLowerCase())
      }

      const existingEvents = await prisma.mailEvent.findMany({ where: { userId: user.id, sourceEmailId: email.id }, select: { title: true } })
      const existingEventTitles = new Set(existingEvents.map((e) => e.title.trim().toLowerCase()))
      const createdEvents = []
      for (const ev of (parsed?.events ?? []).slice(0, 5)) {
        const title = ev?.title?.trim()
        const startRaw = ev?.startAt ? new Date(ev.startAt) : null
        if (!title || !startRaw || !Number.isFinite(startRaw.getTime()) || existingEventTitles.has(title.toLowerCase())) continue
        const endRaw = ev.endAt ? new Date(ev.endAt) : null
        const endAt = endRaw && Number.isFinite(endRaw.getTime()) ? endRaw : null
        const attendees = Array.isArray(ev.attendees) ? ev.attendees.filter((a): a is string => typeof a === 'string') : []
        createdEvents.push(await prisma.mailEvent.create({
          data: {
            userId: user.id,
            title: title.slice(0, 300),
            startAt: startRaw,
            endAt,
            location: ev.location?.trim() || null,
            meetingUrl: ev.meetingUrl?.trim() || null,
            attendeesJson: JSON.stringify(attendees),
            sourceEmailId: email.id,
            senderEmail: email.fromAddress,
          },
        }))
        existingEventTitles.add(title.toLowerCase())
      }

      ctx.body = { tasks: createdTasks, events: createdEvents }
    } catch (error) {
      throw createHttpError(400, getUnknownErrorMessage(error), 'AI_EXTRACT_FAILED')
    }
  })
}
