import type { MailTask } from '@prisma/client'
import { prisma } from '../../../../../server/utils/prisma.js'

// Allocate a fresh revision on every mutation. Deleting a task leaves a tombstone.
export async function recordChange(tx: Pick<typeof prisma, 'connectChange'>, task: MailTask) {
  const data = { userId: task.userId, taskId: task.id }
  await tx.connectChange.deleteMany({ where: data })
  await tx.connectChange.create({ data })
  return task
}

export function mutateTask(operation: (tasks: (typeof prisma)['mailTask']) => Promise<MailTask>) {
  return prisma.$transaction(async tx => recordChange(tx, await operation(tx.mailTask)))
}

type SuggestedTask = { title?: string; dueAt?: string | null; priority?: string }

export async function saveMailTasks(userId: string, email: { id: string; fromAddress: string }, tasks: SuggestedTask[]) {
  if (!tasks.length) return []
  return prisma.$transaction(async tx => {
    const sourceEmailId = email.id
    const existing = await tx.mailTask.findMany({ where: { userId, sourceEmailId }, select: { title: true } })
    const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase()
    const seen = new Set(existing.map(row => normalize(row.title)))
    const created: MailTask[] = []
    for (const task of tasks.slice(0, 8)) {
      const title = typeof task?.title === 'string' ? task.title.trim().slice(0, 300) : ''
      if (!title || seen.has(normalize(title))) continue
      const due = typeof task.dueAt === 'string' ? new Date(task.dueAt) : null
      const saved = await tx.mailTask.create({ data: {
        userId, sourceEmailId, title, senderEmail: email.fromAddress,
        dueAt: due && Number.isFinite(due.getTime()) ? due : null,
        priority: task.priority === 'high' || task.priority === 'low' ? task.priority : 'normal',
      } })
      created.push(await recordChange(tx, saved))
      seen.add(normalize(title))
    }
    return created
  })
}

export async function captureSummary(userId: string, email: { id: string; fromAddress: string }, tasks: SuggestedTask[]) {
  if (!tasks.length) return 0
  const enabled = await prisma.connectKey.findFirst({
    where: { userId, autoCapture: true, revokedAt: null, expiresAt: { gt: new Date() } }, select: { id: true },
  })
  if (!enabled) return 0
  return (await saveMailTasks(userId, email, tasks)).length
}
