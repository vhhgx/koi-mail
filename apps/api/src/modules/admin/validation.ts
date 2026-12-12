import {
  asRecord,
  normalizeOptionalPlainText,
  normalizeOptionalString,
  normalizeRequiredPlainText,
} from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'
import { normalizePassword, normalizeUsername } from '../auth/validation.js'

export function normalizeManagedUserCreatePayload(input: unknown) {
  const body = asRecord(input)
  const email = normalizeUsername(body.email)
  const displayName = normalizeOptionalString(body.displayName, '显示名称')
  return {
    email,
    displayName,
    password: normalizePassword(body.password, { username: email, displayName }),
    role: normalizeManagedUserRole(body.role),
    status: normalizeManagedUserStatus(body.status),
    permissions: normalizeMailboxPermissions(body.permissions, {
      canRead: true,
      canWrite: true,
      canSend: false,
    }),
  }
}

export function normalizeManagedUserPatchPayload(input: unknown) {
  const body = asRecord(input)
  const result: {
    email?: string
    displayName?: string | null
    password?: string
    role?: string
    status?: string
    permissions?: Array<{ accountId: string, canRead: boolean, canWrite: boolean, canSend: boolean }>
  } = {}

  if (typeof body.email !== 'undefined') result.email = normalizeUsername(body.email)
  if (typeof body.displayName !== 'undefined') result.displayName = normalizeOptionalString(body.displayName, '显示名称')
  if (typeof body.password !== 'undefined' && body.password !== '') {
    result.password = normalizePassword(body.password, {
      username: result.email ?? (typeof body.email === 'string' ? body.email : undefined),
      displayName: result.displayName ?? (typeof body.displayName === 'string' ? body.displayName : undefined),
    })
  }
  if (typeof body.role !== 'undefined') result.role = normalizeManagedUserRole(body.role)
  if (typeof body.status !== 'undefined') result.status = normalizeManagedUserStatus(body.status)
  if (typeof body.permissions !== 'undefined') {
    result.permissions = normalizeMailboxPermissions(body.permissions, {
      canRead: true,
      canWrite: true,
      canSend: false,
    })
  }

  return result
}

export function normalizeUserGroupCreatePayload(input: unknown) {
  const body = asRecord(input)
  return {
    name: normalizeGroupName(body.name),
    description: normalizeOptionalPlainText(body.description, '用户组描述', 500),
    roleTemplate: normalizeRoleTemplate(body.roleTemplate),
    status: normalizeGroupStatus(body.status),
    memberUserIds: normalizeIdList(body.memberUserIds, '成员用户 ID'),
    permissions: normalizeMailboxPermissions(body.permissions, {
      canRead: true,
      canWrite: false,
      canSend: false,
    }),
  }
}

export function normalizeUserGroupPatchPayload(input: unknown) {
  const body = asRecord(input)
  const result: {
    name?: string
    description?: string | null
    roleTemplate?: string | null
    status?: string
    memberUserIds?: string[]
    permissions?: Array<{ accountId: string, canRead: boolean, canWrite: boolean, canSend: boolean }>
  } = {}

  if (typeof body.name !== 'undefined') result.name = normalizeGroupName(body.name)
  if (typeof body.description !== 'undefined') result.description = normalizeOptionalPlainText(body.description, '用户组描述', 500)
  if (typeof body.roleTemplate !== 'undefined') result.roleTemplate = normalizeRoleTemplate(body.roleTemplate)
  if (typeof body.status !== 'undefined') result.status = normalizeGroupStatus(body.status)
  if (typeof body.memberUserIds !== 'undefined') result.memberUserIds = normalizeIdList(body.memberUserIds, '成员用户 ID')
  if (typeof body.permissions !== 'undefined') {
    result.permissions = normalizeMailboxPermissions(body.permissions, {
      canRead: true,
      canWrite: false,
      canSend: false,
    })
  }

  return result
}

function normalizeManagedUserRole(value: unknown) {
  const role = typeof value === 'undefined' || value === '' ? 'user' : normalizeRequiredPlainText(value, '角色', 40)
  if (role !== 'admin' && role !== 'user') {
    throw createHttpError(400, '用户角色必须是 admin 或 user', 'USER_ROLE_INVALID')
  }
  return role
}

function normalizeManagedUserStatus(value: unknown) {
  const status = typeof value === 'undefined' || value === '' ? 'active' : normalizeRequiredPlainText(value, '状态', 40)
  if (status !== 'active' && status !== 'disabled') {
    throw createHttpError(400, '用户状态必须是 active 或 disabled', 'USER_STATUS_INVALID')
  }
  return status
}

function normalizeGroupName(value: unknown) {
  return normalizeRequiredPlainText(value, '用户组名称', 80)
}

function normalizeRoleTemplate(value: unknown) {
  const text = normalizeOptionalPlainText(value, '角色模板', 80)
  if (!text) return null
  if (!['customer-service', 'finance', 'readonly-audit', 'external-collaborator', 'custom'].includes(text)) {
    throw createHttpError(400, '角色模板不正确', 'GROUP_ROLE_TEMPLATE_INVALID')
  }
  return text
}

function normalizeGroupStatus(value: unknown) {
  const status = typeof value === 'undefined' || value === '' ? 'active' : normalizeRequiredPlainText(value, '状态', 40)
  if (status !== 'active' && status !== 'disabled') {
    throw createHttpError(400, '用户组状态必须是 active 或 disabled', 'GROUP_STATUS_INVALID')
  }
  return status
}

function normalizeMailboxPermissions(
  value: unknown,
  defaults: { canRead: boolean, canWrite: boolean, canSend: boolean },
) {
  if (typeof value === 'undefined' || value === null) return []
  if (!Array.isArray(value)) {
    throw createHttpError(400, '邮箱权限必须是数组', 'MAILBOX_PERMISSIONS_INVALID')
  }

  const permissions = value.map((item) => {
    const permission = asRecord(item)
    return {
      accountId: normalizeId(permission.accountId, '邮箱账号'),
      canRead: normalizePermissionBoolean(permission.canRead, defaults.canRead),
      canWrite: normalizePermissionBoolean(permission.canWrite, defaults.canWrite),
      canSend: normalizePermissionBoolean(permission.canSend, defaults.canSend),
    }
  })
  return Array.from(new Map(permissions.map((permission) => [permission.accountId, permission])).values())
}

function normalizeIdList(value: unknown, field: string) {
  if (typeof value === 'undefined' || value === null) return []
  if (!Array.isArray(value)) {
    throw createHttpError(400, `${field}列表必须是数组`, 'ID_LIST_INVALID')
  }
  return [...new Set(value.map((item) => normalizeId(item, field)))]
}

export function normalizeId(value: unknown, field: string) {
  if (typeof value !== 'string') {
    throw createHttpError(400, `${field}必须是文本`, 'ID_INVALID')
  }
  const id = value.trim()
  if (!id || id.length > 80 || /[\u0000-\u001f]/.test(id)) {
    throw createHttpError(400, `${field}格式不正确`, 'ID_INVALID')
  }
  return id
}

function normalizePermissionBoolean(value: unknown, defaultValue: boolean) {
  if (typeof value === 'undefined' || value === null) return defaultValue
  if (typeof value !== 'boolean') {
    throw createHttpError(400, '权限标记必须是布尔值', 'PERMISSION_FLAG_INVALID')
  }
  return value
}
