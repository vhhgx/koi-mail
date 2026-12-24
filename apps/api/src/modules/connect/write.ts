import { prisma } from '../../../../../server/utils/prisma.js'
import { asRecord } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'
import { recordChange } from '../tasks/write.js'

const invalid = () => createHttpError(400, '无效的待办变更')
const forbidden = () => createHttpError(403, '密钥没有此项待办权限')

export async function applyTaskPatch(tokenHash: string, id: string, body: Record<string, unknown>) {
  const patch = asRecord(body.changes)
  const fields = Object.keys(patch)
  if (!fields.length || fields.some(k => !['completed', 'title', 'priority', 'dueAt', 'deleted'].includes(k))
    || typeof body.revision !== 'string' || !/^[1-9]\d{0,9}$/.test(body.revision)) throw invalid()
  const { title, priority, dueAt, completed, deleted } = patch
  if (deleted !== undefined && (deleted !== true || fields.length !== 1)) throw invalid()
  if (completed !== undefined && typeof completed !== 'boolean') throw invalid()
  if (title !== undefined && (typeof title !== 'string' || !title.trim() || title.length > 180 || /[\x00-\x1f]/.test(title))) throw invalid()
  if (priority !== undefined && priority !== 'high' && priority !== 'medium' && priority !== 'low') throw invalid()
  if (dueAt != null && (typeof dueAt !== 'string' || !/^\d{4}-\d\d-\d\dT/.test(dueAt) || !Number.isFinite(Date.parse(dueAt)))) throw invalid()

  return prisma.$transaction(async tx => {
    // Check the bound account, revocation and version in the same transaction as the write.
    const key = await tx.connectKey.findUnique({ where: { tokenHash }, include: { user: { select: { status: true } } } })
    if (!key || key.revokedAt || key.expiresAt <= new Date() || key.user.status !== 'active') {
      throw createHttpError(401, '请重新授权此应用')
    }
    const userId = key.userId
    const instance = await tx.connectInstance.findUnique({ where: { id: 1 } })
    if (!instance || body.instanceId !== instance.instanceId || body.userId !== userId) throw forbidden()
    if ((deleted && !key.allowDelete) || (completed !== undefined && !key.allowStatus)
      || (!key.allowEdit && (title !== undefined || priority !== undefined || dueAt !== undefined))) throw forbidden()

    const where = { userId_taskId: { userId, taskId: id } }
    const row = await tx.connectChange.findUnique({ where })
    if (!row) throw createHttpError(404, '待办不存在')
    const task = await tx.mailTask.findFirst({ where: { id, userId } })
    const data = {
      ...(typeof title === 'string' && { title: title.trim() }),
      ...(priority !== undefined && { priority: priority === 'medium' ? 'normal' : priority }),
      ...(completed !== undefined && { status: completed ? 'done' : 'pending' }),
      ...(dueAt !== undefined && { dueAt: dueAt === null ? null : new Date(dueAt) }),
    }
    // A retry after a lost response must not create another revision.
    if (!task && !deleted) throw createHttpError(404, '待办已删除')
    const changedFields = task && (
      (data.title !== undefined && data.title !== task.title) ||
      (data.priority !== undefined && data.priority !== task.priority) ||
      (data.status !== undefined && data.status !== task.status) ||
      (data.dueAt !== undefined && data.dueAt?.getTime() !== task.dueAt?.getTime())
    )
    if (task && (deleted || changedFields)) {
      if (String(row.revision) !== body.revision) throw createHttpError(409, '待办已有新版本，请先同步')
      const changed = deleted
        ? await tx.mailTask.delete({ where: { id, userId } })
        : await tx.mailTask.update({ where: { id, userId }, data })
      await recordChange(tx, changed)
    }
    const latest = await tx.connectChange.findUniqueOrThrow({ where })
    return { id, revision: String(latest.revision), previousRevision: String(row.revision) }
  })
}
