import { createHttpError } from '../../shared/errors.js'
import { normalizeId } from '../admin/validation.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { syncRemoteEmailState } from '../../../../../server/utils/real-mail.js'

const ALLOWED_BATCH_EMAIL_ACTIONS = new Set(['mark-read', 'mark-unread', 'flag', 'unflag', 'archive', 'delete'])

export function normalizeBatchEmailIds(value: unknown) {
  if (!Array.isArray(value) || !value.length) {
    throw createHttpError(400, '请选择要操作的邮件', 'EMAIL_IDS_REQUIRED')
  }
  if (value.length > 100) {
    throw createHttpError(400, '一次最多操作 100 封邮件', 'EMAIL_BATCH_TOO_LARGE')
  }
  return [...new Set(value.map((item) => normalizeId(item, '邮件 ID')))]
}

export function normalizeBatchEmailAction(value: unknown) {
  if (typeof value !== 'string' || !ALLOWED_BATCH_EMAIL_ACTIONS.has(value)) {
    throw createHttpError(400, '批量操作类型不正确', 'EMAIL_BATCH_ACTION_INVALID')
  }
  return value as 'mark-read' | 'mark-unread' | 'flag' | 'unflag' | 'archive' | 'delete'
}

export async function applyBatchEmailOperationLocal(ids: string[], action: ReturnType<typeof normalizeBatchEmailAction>) {
  const results: Array<{ id: string, ok: boolean, error?: string, remoteSync?: Awaited<ReturnType<typeof syncRemoteEmailState>> }> = []
  for (const id of ids) {
    try {
      const existing = await prisma.email.findUnique({
        where: { id },
        select: { id: true, folder: true },
      })
      if (!existing) throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')
      await prisma.email.update({
        where: { id },
        data: buildBatchEmailUpdate(action),
      })
      const remoteSync = await syncRemoteEmailState(id, buildBatchRemoteEmailUpdate(action, existing.folder))
      results.push({ id, ok: remoteSync.ok, remoteSync, ...('error' in remoteSync ? { error: remoteSync.error } : {}) })
    } catch (error) {
      results.push({ id, ok: false, error: error instanceof Error ? error.message : 'Batch operation failed' })
    }
  }
  return {
    ok: results.every((result) => result.ok),
    successCount: results.filter((result) => result.ok).length,
    failureCount: results.filter((result) => !result.ok).length,
    results,
  }
}

function buildBatchRemoteEmailUpdate(action: ReturnType<typeof normalizeBatchEmailAction>, currentFolder: string) {
  if (action === 'mark-read') return { isRead: true }
  if (action === 'mark-unread') return { isRead: false }
  if (action === 'flag') return { isFlagged: true }
  if (action === 'unflag') return { isFlagged: false }
  if (action === 'archive') return { folder: 'Archive', sourceFolder: currentFolder }
  return { isDeleted: true, sourceFolder: currentFolder }
}

function buildBatchEmailUpdate(action: ReturnType<typeof normalizeBatchEmailAction>) {
  if (action === 'mark-read') return { isRead: true, isNew: false }
  if (action === 'mark-unread') return { isRead: false }
  if (action === 'flag') return { isFlagged: true }
  if (action === 'unflag') return { isFlagged: false }
  if (action === 'archive') {
    return {
      folder: 'Archive',
      isDeleted: false,
      isNew: false,
      labelsJson: JSON.stringify(['Archive']),
    }
  }
  return { isDeleted: true, isNew: false }
}
