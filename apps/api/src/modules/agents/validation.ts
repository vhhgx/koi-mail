import { asRecord, normalizeOptionalPlainText, normalizeRequiredPlainText } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'

export function normalizeAgentCreatePayload(input: unknown) {
  const body = asRecord(input)
  return {
    name: normalizeRequiredPlainText(body.name, 'Agent 名称', 120),
    description: normalizeOptionalPlainText(body.description, 'Agent 描述', 1000),
    status: normalizeAgentStatus(body.status),
    callbackUrl: normalizeAgentCallbackUrl(body.callbackUrl),
    credentialName: normalizeOptionalPlainText(body.credentialName, '密钥名称', 120),
    expiresAt: normalizeAgentExpiresAt(body.expiresAt),
    requireWriteConfirmation: body.requireWriteConfirmation !== false,
    allowWriteWithoutConfirmation: body.allowWriteWithoutConfirmation === true,
    permissions: normalizeAgentDefaultSenderLocal(normalizeAgentPermissions(body.permissions)),
  }
}

export function normalizeAgentPatchPayload(body: Record<string, unknown>) {
  return {
    ...(typeof body.name !== 'undefined' ? { name: normalizeRequiredPlainText(body.name, 'Agent 名称', 120) } : {}),
    ...(typeof body.description !== 'undefined' ? { description: normalizeOptionalPlainText(body.description, 'Agent 描述', 1000) } : {}),
    ...(typeof body.status !== 'undefined' ? { status: normalizeAgentStatus(body.status) } : {}),
    ...(typeof body.callbackUrl !== 'undefined' ? { callbackUrl: normalizeAgentCallbackUrl(body.callbackUrl) } : {}),
    ...(typeof body.requireWriteConfirmation === 'boolean' ? { requireWriteConfirmation: body.requireWriteConfirmation } : {}),
    ...(typeof body.allowWriteWithoutConfirmation === 'boolean' ? { allowWriteWithoutConfirmation: body.allowWriteWithoutConfirmation } : {}),
  }
}

export function normalizeAgentPermissions(value: unknown) {
  if (!Array.isArray(value)) return []
  return value.map((item) => {
    if (!item || typeof item !== 'object') {
      throw createHttpError(400, 'Agent 权限格式不正确', 'AGENT_PERMISSION_INVALID')
    }
    const permission = item as Record<string, unknown>
    return {
      accountId: normalizeRequiredPlainText(permission.accountId, '邮箱账号', 80),
      canRead: permission.canRead !== false,
      canWrite: permission.canWrite === true,
      canSend: permission.canSend === true,
      canDelete: permission.canDelete === true,
      canDownloadAttachments: permission.canDownloadAttachments === true,
      isDefaultSender: permission.isDefaultSender === true,
    }
  })
}

export function normalizeAgentDefaultSenderLocal<T extends { accountId: string, canSend: boolean, isDefaultSender?: boolean }>(permissions: T[]) {
  const sendable = permissions.filter((permission) => permission.canSend)
  const requestedDefault = permissions.filter((permission) => permission.isDefaultSender && permission.canSend)

  return permissions.map((permission) => ({
    ...permission,
    isDefaultSender: requestedDefault.length === 1
      ? requestedDefault[0].accountId === permission.accountId
      : sendable.length === 1 && sendable[0].accountId === permission.accountId,
  }))
}

function normalizeAgentStatus(value: unknown) {
  return value === 'disabled' ? 'disabled' : 'active'
}

function normalizeAgentCallbackUrl(value: unknown) {
  const url = normalizeOptionalPlainText(value, '回调地址', 500)
  if (!url) return null
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('invalid protocol')
    }
    return parsed.toString()
  } catch {
    throw createHttpError(400, '回调地址格式不正确', 'AGENT_CALLBACK_URL_INVALID')
  }
}

export function normalizeAgentExpiresAt(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    throw createHttpError(400, '过期时间格式不正确', 'AGENT_CREDENTIAL_EXPIRES_AT_INVALID')
  }
  return date
}

export function normalizeAgentTake(value: unknown) {
  const item = Array.isArray(value) ? value[0] : value
  const parsed = Number(item)
  if (!Number.isFinite(parsed)) return 30
  return Math.min(Math.max(Math.trunc(parsed), 1), 100)
}
