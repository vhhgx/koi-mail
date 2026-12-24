import { mutateTask } from './write.js'
import type Router from '@koa/router'
import { asRecord, deserializeStringArray } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireUser } from '../../shared/session.js'

export function registerTasksRoutes(router: Router) {
  router.get('/api/tasks-events', async (ctx) => {
    const user = await requireUser(ctx)
    const [tasks, events] = await Promise.all([
      prisma.mailTask.findMany({
        where: { userId: user.id },
        orderBy: [{ status: 'asc' }, { dueAt: 'asc' }, { createdAt: 'desc' }],
        take: 200,
      }),
      prisma.mailEvent.findMany({
        where: { userId: user.id },
        orderBy: [{ startAt: 'asc' }],
        take: 200,
      }),
    ])
    ctx.body = {
      tasks,
      events: events.map((ev) => ({ ...ev, attendees: deserializeStringArray(ev.attendeesJson) })),
    }
  })

  router.post('/api/tasks', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asRecord(ctx.request.body)
    const title = typeof body.title === 'string' ? body.title.trim() : ''
    if (!title) throw createHttpError(400, '待办内容不能为空', 'TASK_TITLE_REQUIRED')
    const dueAtRaw = typeof body.dueAt === 'string' && body.dueAt.trim() ? new Date(body.dueAt) : null
    const dueAt = dueAtRaw && Number.isFinite(dueAtRaw.getTime()) ? dueAtRaw : null
    const priority = body.priority === 'high' || body.priority === 'low' ? body.priority : 'normal'
    const task = await mutateTask(tasks => tasks.create({
      data: {
        userId: user.id,
        title: title.slice(0, 300),
        dueAt,
        priority,
        sourceEmailId: typeof body.sourceEmailId === 'string' ? body.sourceEmailId : null,
        senderEmail: typeof body.senderEmail === 'string' ? body.senderEmail : null,
        notes: typeof body.notes === 'string' ? body.notes.trim() || null : null,
      },
    }))
    ctx.body = { task }
  })

  router.patch('/api/tasks/:id', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    const existing = await prisma.mailTask.findUnique({ where: { id } })
    if (!existing || existing.userId !== user.id) throw createHttpError(404, '待办不存在', 'TASK_NOT_FOUND')
    const body = asRecord(ctx.request.body)
    const task = await mutateTask(tasks => tasks.update({
      where: { id },
      data: {
        ...(typeof body.title === 'string' && body.title.trim() ? { title: body.title.trim().slice(0, 300) } : {}),
        ...(body.status === 'pending' || body.status === 'done' ? { status: body.status } : {}),
        ...(body.priority === 'high' || body.priority === 'normal' || body.priority === 'low' ? { priority: body.priority } : {}),
        ...(typeof body.dueAt !== 'undefined' ? { dueAt: typeof body.dueAt === 'string' && body.dueAt ? new Date(body.dueAt) : null } : {}),
        ...(typeof body.notes === 'string' ? { notes: body.notes.trim() || null } : {}),
      },
    }))
    ctx.body = { task }
  })

  router.delete('/api/tasks/:id', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    const existing = await prisma.mailTask.findUnique({ where: { id } })
    if (!existing || existing.userId !== user.id) throw createHttpError(404, '待办不存在', 'TASK_NOT_FOUND')
    await mutateTask(tasks => tasks.delete({ where: { id } }))
    ctx.body = { ok: true }
  })

  router.post('/api/events', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asRecord(ctx.request.body)
    const title = typeof body.title === 'string' ? body.title.trim() : ''
    const startAt = typeof body.startAt === 'string' ? new Date(body.startAt) : null
    if (!title || !startAt || !Number.isFinite(startAt.getTime())) {
      throw createHttpError(400, '日程标题与开始时间不能为空', 'EVENT_INVALID')
    }
    const endAtRaw = typeof body.endAt === 'string' && body.endAt.trim() ? new Date(body.endAt) : null
    const endAt = endAtRaw && Number.isFinite(endAtRaw.getTime()) ? endAtRaw : null
    const attendees = Array.isArray(body.attendees) ? body.attendees.filter((a): a is string => typeof a === 'string') : []
    const event = await prisma.mailEvent.create({
      data: {
        userId: user.id,
        title: title.slice(0, 300),
        startAt,
        endAt,
        location: typeof body.location === 'string' ? body.location.trim() || null : null,
        meetingUrl: typeof body.meetingUrl === 'string' ? body.meetingUrl.trim() || null : null,
        attendeesJson: JSON.stringify(attendees),
        sourceEmailId: typeof body.sourceEmailId === 'string' ? body.sourceEmailId : null,
        senderEmail: typeof body.senderEmail === 'string' ? body.senderEmail : null,
        notes: typeof body.notes === 'string' ? body.notes.trim() || null : null,
      },
    })
    ctx.body = { event: { ...event, attendees } }
  })

  router.patch('/api/events/:id', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    const existing = await prisma.mailEvent.findUnique({ where: { id } })
    if (!existing || existing.userId !== user.id) throw createHttpError(404, '日程不存在', 'EVENT_NOT_FOUND')
    const body = asRecord(ctx.request.body)
    const startAtRaw = typeof body.startAt === 'string' && body.startAt.trim() ? new Date(body.startAt) : null
    const endAtRaw = typeof body.endAt === 'string' && body.endAt.trim() ? new Date(body.endAt) : null
    const event = await prisma.mailEvent.update({
      where: { id },
      data: {
        ...(typeof body.title === 'string' && body.title.trim() ? { title: body.title.trim().slice(0, 300) } : {}),
        ...(startAtRaw && Number.isFinite(startAtRaw.getTime()) ? { startAt: startAtRaw } : {}),
        ...(typeof body.endAt !== 'undefined' ? { endAt: endAtRaw && Number.isFinite(endAtRaw.getTime()) ? endAtRaw : null } : {}),
        ...(typeof body.location === 'string' ? { location: body.location.trim() || null } : {}),
        ...(typeof body.meetingUrl === 'string' ? { meetingUrl: body.meetingUrl.trim() || null } : {}),
        ...(typeof body.notes === 'string' ? { notes: body.notes.trim() || null } : {}),
      },
    })
    ctx.body = { event }
  })

  router.delete('/api/events/:id', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    const existing = await prisma.mailEvent.findUnique({ where: { id } })
    if (!existing || existing.userId !== user.id) throw createHttpError(404, '日程不存在', 'EVENT_NOT_FOUND')
    await prisma.mailEvent.delete({ where: { id } })
    ctx.body = { ok: true }
  })

  router.get('/api/events/:id/ics', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    const ev = await prisma.mailEvent.findUnique({ where: { id } })
    if (!ev || ev.userId !== user.id) throw createHttpError(404, '日程不存在', 'EVENT_NOT_FOUND')
    const fmtIcsDate = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
    const endDate = ev.endAt ?? new Date(ev.startAt.getTime() + 60 * 60 * 1000)
    const desc = [ev.notes, ev.meetingUrl ? `会议链接：${ev.meetingUrl}` : ''].filter(Boolean).join('\\n')
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Koi Mail//Calendar//CN',
      'BEGIN:VEVENT',
      `UID:${ev.id}@koi-mail`,
      `DTSTAMP:${fmtIcsDate(new Date())}`,
      `DTSTART:${fmtIcsDate(ev.startAt)}`,
      `DTEND:${fmtIcsDate(endDate)}`,
      `SUMMARY:${ev.title.replace(/\r?\n/g, ' ')}`,
      ...(ev.location ? [`LOCATION:${ev.location.replace(/\r?\n/g, ' ')}`] : []),
      ...(desc ? [`DESCRIPTION:${desc.replace(/\r?\n/g, '\\n')}`] : []),
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')
    ctx.set('Content-Type', 'text/calendar; charset=utf-8')
    ctx.set('Content-Disposition', `attachment; filename="event-${ev.id}.ics"`)
    ctx.body = ics
  })
}
