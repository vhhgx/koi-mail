import { labelsForFolder } from './email-update-validation'
import { prisma } from './prisma'
import { syncRemoteEmailState } from './real-mail'
import { createApiError } from './route-errors'

export type BatchEmailAction = 'mark-read' | 'mark-unread' | 'flag' | 'unflag' | 'archive' | 'delete'

const ALLOWED_ACTIONS = new Set<BatchEmailAction>(['mark-read', 'mark-unread', 'flag', 'unflag', 'archive', 'delete'])
const MAX_BATCH_SIZE = 100

export function normalizeBatchEmailIds(value: unknown) {
  if (!Array.isArray(value) || !value.length) {
    throw createApiError(400, 'EMAIL_IDS_REQUIRED', '请选择要操作的邮件')
  }
  if (value.length > MAX_BATCH_SIZE) {
    throw createApiError(400, 'EMAIL_BATCH_TOO_LARGE', `一次最多操作 ${MAX_BATCH_SIZE} 封邮件`, { max: MAX_BATCH_SIZE })
  }

  const ids = value.map((item) => {
    if (typeof item !== 'string' || !item.trim() || item.length > 80 || /[\u0000-\u001f]/.test(item)) {
      throw createApiError(400, 'EMAIL_ID_INVALID', '邮件 ID 格式不正确')
    }
    return item.trim()
  })

  return [...new Set(ids)]
}

export function normalizeBatchEmailAction(value: unknown): BatchEmailAction {
  if (typeof value !== 'string' || !ALLOWED_ACTIONS.has(value as BatchEmailAction)) {
    throw createApiError(400, 'EMAIL_BATCH_ACTION_INVALID', '批量操作类型不正确')
  }

  return value as BatchEmailAction
}

export async function applyBatchEmailOperation(ids: string[], action: BatchEmailAction) {
  const results = []

  for (const id of ids) {
    try {
      const existing = await prisma.email.findUnique({
        where: { id },
        select: { id: true, folder: true },
      })
      if (!existing) {
        throw createApiError(404, 'EMAIL_NOT_FOUND', '邮件不存在')
      }

      const { localData, remoteData } = buildBatchUpdate(action, existing.folder)
      await prisma.email.update({
        where: { id },
        data: localData,
      })
      const remoteSync = await syncRemoteEmailState(id, remoteData)
      results.push({
        id,
        ok: true,
        remoteSync,
      })
    } catch (error) {
      results.push({
        id,
        ok: false,
        error: error instanceof Error ? error.message : 'Batch operation failed',
      })
    }
  }

  return {
    ok: results.every((result) => result.ok),
    successCount: results.filter((result) => result.ok).length,
    failureCount: results.filter((result) => !result.ok).length,
    results,
  }
}

function buildBatchUpdate(action: BatchEmailAction, currentFolder: string) {
  if (action === 'mark-read') {
    return {
      localData: { isRead: true, isNew: false },
      remoteData: { isRead: true },
    }
  }
  if (action === 'mark-unread') {
    return {
      localData: { isRead: false },
      remoteData: { isRead: false },
    }
  }
  if (action === 'flag') {
    return {
      localData: { isFlagged: true },
      remoteData: { isFlagged: true },
    }
  }
  if (action === 'unflag') {
    return {
      localData: { isFlagged: false },
      remoteData: { isFlagged: false },
    }
  }
  if (action === 'archive') {
    return {
      localData: {
        folder: 'Archive',
        isDeleted: false,
        isNew: false,
        labelsJson: JSON.stringify(labelsForFolder('Archive')),
      },
      remoteData: {
        folder: 'Archive',
        sourceFolder: currentFolder,
      },
    }
  }

  return {
    localData: { isDeleted: true, isNew: false },
    remoteData: { isDeleted: true },
  }
}
