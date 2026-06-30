import { prisma } from './prisma'
import { createApiError } from './route-errors'

const DEFAULT_MESSAGE_LIST_LIMIT = 100
const MAX_MESSAGE_LIST_LIMIT = 200

type MessageListQuery = {
  accountId?: unknown
  limit?: unknown
}

export function normalizeMessageListQuery(query: MessageListQuery) {
  return {
    accountId: normalizeOptionalId(query.accountId, 'accountId'),
    take: normalizeLimit(query.limit),
  }
}

export async function assertWritableAccount(accountId: string) {
  const account = await prisma.account.findUnique({
    where: { id: accountId },
    select: {
      id: true,
      status: true,
    },
  })

  if (!account) {
    throw createApiError(404, 'ACCOUNT_NOT_FOUND', '邮箱账号不存在')
  }

  if (account.status === 'disabled') {
    throw createApiError(400, 'ACCOUNT_DISABLED', '邮箱账号已停用')
  }
}

function normalizeOptionalId(value: unknown, field: string) {
  if (typeof value === 'undefined' || value === null || value === '') return undefined

  if (Array.isArray(value)) {
    throw createApiError(400, 'FIELD_INVALID', `${field} 只能提供一次`, { field })
  }
  if (typeof value !== 'string') {
    throw createApiError(400, 'FIELD_INVALID', `${field} 必须是字符串`, { field })
  }

  const id = value.trim()
  if (!id) return undefined

  if (id.length > 80 || /[\u0000-\u001f]/.test(id)) {
    throw createApiError(400, 'FIELD_INVALID', `${field} 格式不正确`, { field })
  }

  return id
}

function normalizeLimit(value: unknown) {
  if (typeof value === 'undefined' || value === null || value === '') return DEFAULT_MESSAGE_LIST_LIMIT

  if (Array.isArray(value)) {
    throw createApiError(400, 'LIMIT_INVALID', '列表数量只能提供一次')
  }
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    throw createApiError(400, 'LIMIT_INVALID', '列表数量必须是正整数')
  }

  const limit = Number(value)
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_MESSAGE_LIST_LIMIT) {
    throw createApiError(400, 'LIMIT_INVALID', `列表数量必须在 1 到 ${MAX_MESSAGE_LIST_LIMIT} 之间`, { min: 1, max: MAX_MESSAGE_LIST_LIMIT })
  }

  return limit
}
