import { createApiError } from './route-errors'

type GroupPermissionInput = {
  accountId: string
  canRead: boolean
  canWrite: boolean
  canSend: boolean
}

export function normalizeGroupCreatePayload(input: unknown) {
  const body = asRecord(input)
  return {
    name: normalizeName(body.name),
    description: normalizeOptionalText(body.description, '用户组描述', 500),
    roleTemplate: normalizeRoleTemplate(body.roleTemplate),
    status: normalizeStatus(body.status),
    memberUserIds: normalizeIds(body.memberUserIds, '成员用户 ID'),
    permissions: normalizePermissions(body.permissions),
  }
}

export function normalizeGroupPatchPayload(input: unknown) {
  const body = asRecord(input)
  const result: {
    name?: string
    description?: string | null
    roleTemplate?: string | null
    status?: string
    memberUserIds?: string[]
    permissions?: GroupPermissionInput[]
  } = {}

  if (typeof body.name !== 'undefined') result.name = normalizeName(body.name)
  if (typeof body.description !== 'undefined') result.description = normalizeOptionalText(body.description, '用户组描述', 500)
  if (typeof body.roleTemplate !== 'undefined') result.roleTemplate = normalizeRoleTemplate(body.roleTemplate)
  if (typeof body.status !== 'undefined') result.status = normalizeStatus(body.status)
  if (typeof body.memberUserIds !== 'undefined') result.memberUserIds = normalizeIds(body.memberUserIds, '成员用户 ID')
  if (typeof body.permissions !== 'undefined') result.permissions = normalizePermissions(body.permissions)

  return result
}

function normalizeName(value: unknown) {
  if (typeof value !== 'string') {
    throw createApiError(400, 'GROUP_NAME_REQUIRED', '用户组名称不能为空')
  }
  const name = value.trim()
  if (!name || name.length > 80 || /[\u0000-\u001f]/.test(name)) {
    throw createApiError(400, 'GROUP_NAME_INVALID', '用户组名称格式不正确', { maxLength: 80 })
  }
  return name
}

function normalizeRoleTemplate(value: unknown) {
  const text = normalizeOptionalText(value, '角色模板', 80)
  if (!text) return null
  if (!['customer-service', 'finance', 'readonly-audit', 'external-collaborator', 'custom'].includes(text)) {
    throw createApiError(400, 'GROUP_ROLE_TEMPLATE_INVALID', '角色模板不正确')
  }
  return text
}

function normalizeStatus(value: unknown) {
  const status = typeof value === 'undefined' || value === '' ? 'active' : singleString(value, '状态')
  if (status !== 'active' && status !== 'disabled') {
    throw createApiError(400, 'GROUP_STATUS_INVALID', '用户组状态必须是 active 或 disabled')
  }
  return status
}

function normalizePermissions(value: unknown) {
  if (typeof value === 'undefined' || value === null) return []
  if (!Array.isArray(value)) {
    throw createApiError(400, 'GROUP_PERMISSIONS_INVALID', '用户组邮箱权限必须是数组')
  }

  const permissions = value.map((item) => {
    const permission = asRecord(item)
    const accountId = normalizeId(permission.accountId, '邮箱账号')
    return {
      accountId,
      canRead: normalizeBoolean(permission.canRead, true),
      canWrite: normalizeBoolean(permission.canWrite, false),
      canSend: normalizeBoolean(permission.canSend, false),
    }
  })
  return Array.from(new Map(permissions.map((permission) => [permission.accountId, permission])).values())
}

function normalizeIds(value: unknown, field: string) {
  if (typeof value === 'undefined' || value === null) return []
  if (!Array.isArray(value)) {
    throw createApiError(400, 'GROUP_MEMBER_IDS_INVALID', `${field}列表必须是数组`, { field })
  }
  return [...new Set(value.map((item) => normalizeId(item, field)))]
}

function normalizeId(value: unknown, field: string) {
  const id = singleString(value, field).trim()
  if (!id || id.length > 80 || /[\u0000-\u001f]/.test(id)) {
    throw createApiError(400, 'ID_INVALID', `${field}格式不正确`, { field, maxLength: 80 })
  }
  return id
}

function normalizeOptionalText(value: unknown, field: string, max: number) {
  if (value === null || value === '') return null
  if (typeof value === 'undefined') return undefined
  if (typeof value !== 'string') {
    throw createApiError(400, 'FIELD_INVALID', `${field}必须是文本`, { field })
  }
  const text = value.trim()
  if (!text) return null
  if (text.length > max || /[\u0000-\u001f]/.test(text)) {
    throw createApiError(400, 'FIELD_INVALID', `${field}格式不正确`, { field, maxLength: max })
  }
  return text
}

function normalizeBoolean(value: unknown, defaultValue: boolean) {
  if (typeof value === 'undefined' || value === null) return defaultValue
  if (typeof value !== 'boolean') {
    throw createApiError(400, 'PERMISSION_FLAG_INVALID', '权限标记必须是布尔值')
  }
  return value
}

function asRecord(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw createApiError(400, 'REQUEST_BODY_INVALID', '请求体必须是对象')
  }
  return value as Record<string, unknown>
}

function singleString(value: unknown, field: string) {
  if (typeof value !== 'string') {
    throw createApiError(400, 'FIELD_INVALID', `${field}必须是文本`, { field })
  }
  return value
}
