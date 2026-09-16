import { createApiError } from './route-errors'

const MIN_PASSWORD_LENGTH = 12

export function normalizeLoginPayload(input: unknown) {
  const body = asRecord(input)
  return {
    email: normalizeUsername(body.email),
    password: normalizePassword(body.password, 1),
  }
}

export function normalizeSetupPayload(input: unknown) {
  const body = asRecord(input)
  const email = normalizeUsername(body.email)
  const displayName = normalizeOptionalString(body.displayName, '显示名称')
  return {
    email,
    displayName,
    password: normalizePassword(body.password, { username: email, displayName }),
  }
}

export function normalizeUserCreatePayload(input: unknown) {
  const body = asRecord(input)
  const email = normalizeUsername(body.email)
  const displayName = normalizeOptionalString(body.displayName, '显示名称')
  return {
    email,
    displayName,
    password: normalizePassword(body.password, { username: email, displayName }),
    role: normalizeRole(body.role),
    status: normalizeStatus(body.status),
    permissions: normalizePermissions(body.permissions),
  }
}

export function normalizeUserPatchPayload(input: unknown) {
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
    const usernameForPassword = result.email ?? (typeof body.email === 'string' ? body.email : undefined)
    const displayNameForPassword = result.displayName ?? (typeof body.displayName === 'string' ? body.displayName : undefined)
    result.password = normalizePassword(body.password, {
      username: usernameForPassword,
      displayName: displayNameForPassword,
    })
  }
  if (typeof body.role !== 'undefined') result.role = normalizeRole(body.role)
  if (typeof body.status !== 'undefined') result.status = normalizeStatus(body.status)
  if (typeof body.permissions !== 'undefined') result.permissions = normalizePermissions(body.permissions)

  return result
}

function normalizeUsername(value: unknown) {
  if (typeof value !== 'string') {
    throw createApiError(400, 'USERNAME_REQUIRED', '用户名不能为空')
  }

  const username = value.trim().toLowerCase()
  const maxLength = username.includes('@') ? 254 : 64
  if (!username || username.length > maxLength || /[\s\u0000-\u001f\u007f]/u.test(username)) {
    throw createApiError(400, 'USERNAME_INVALID', '用户名格式不正确，请使用不含空格的普通字符串')
  }

  return username
}

function normalizePassword(
  value: unknown,
  context: { username?: string, displayName?: string | null } | number,
) {
  if (typeof value !== 'string') {
    throw createApiError(400, 'USER_PASSWORD_REQUIRED', '用户密码不能为空')
  }

  const minLength = typeof context === 'number' ? context : MIN_PASSWORD_LENGTH
  if (value.length < minLength) {
    throw createApiError(400, 'USER_PASSWORD_TOO_SHORT', `用户密码至少需要 ${minLength} 位`, { minLength })
  }

  if (value.length > 256) {
    throw createApiError(400, 'USER_PASSWORD_TOO_LONG', '用户密码不能超过 256 位')
  }

  if (typeof context !== 'number') {
    assertStrongPassword(value, context)
  }

  return value
}

function assertStrongPassword(password: string, context: { username?: string, displayName?: string | null }) {
  const checks = [
    /[a-z]/.test(password),
    /[A-Z]/.test(password),
    /\d/.test(password),
    /[^A-Za-z0-9]/.test(password),
  ]
  if (checks.filter(Boolean).length < 3) {
    throw createApiError(400, 'USER_PASSWORD_WEAK', '用户密码必须至少包含大写字母、小写字母、数字、符号中的 3 类')
  }

  const lowerPassword = password.toLowerCase()
  const weakValues = [
    'password',
    'admin',
    'qwerty',
    '123456',
    context.username?.split('@')[0],
    context.displayName,
  ]
    .filter((value): value is string => typeof value === 'string' && value.trim().length >= 4)
    .map((value) => value.trim().toLowerCase())

  if (weakValues.some((value) => lowerPassword.includes(value))) {
    throw createApiError(400, 'USER_PASSWORD_CONTAINS_WEAK_WORD', '用户密码不能包含常见弱口令、用户名或显示名称')
  }
}

function normalizeOptionalString(value: unknown, field: string) {
  if (value === null || value === '') return null
  if (typeof value === 'undefined') return undefined
  if (typeof value !== 'string') {
    throw createApiError(400, 'FIELD_INVALID', `${field}必须是文本`, { field })
  }

  const text = value.trim()
  if (!text) return null
  if (text.length > 120 || /[\u0000-\u001f]/.test(text)) {
    throw createApiError(400, 'FIELD_INVALID', `${field}格式不正确`, { field, maxLength: 120 })
  }

  return text
}

function normalizeRole(value: unknown) {
  const role = typeof value === 'undefined' || value === '' ? 'user' : singleString(value, '角色')
  if (role !== 'admin' && role !== 'user') {
    throw createApiError(400, 'USER_ROLE_INVALID', '用户角色必须是 admin 或 user')
  }

  return role
}

function normalizeStatus(value: unknown) {
  const status = typeof value === 'undefined' || value === '' ? 'active' : singleString(value, '状态')
  if (status !== 'active' && status !== 'disabled') {
    throw createApiError(400, 'USER_STATUS_INVALID', '用户状态必须是 active 或 disabled')
  }

  return status
}

function normalizePermissions(value: unknown) {
  if (typeof value === 'undefined' || value === null) return []
  if (!Array.isArray(value)) {
    throw createApiError(400, 'USER_PERMISSIONS_INVALID', '用户邮箱权限必须是数组')
  }

  return value.map((item) => {
    const permission = asRecord(item)
    const accountId = singleString(permission.accountId, '邮箱账号').trim()
    if (!accountId || accountId.length > 80 || /[\u0000-\u001f]/.test(accountId)) {
      throw createApiError(400, 'ACCOUNT_ID_INVALID', '邮箱账号 ID 格式不正确')
    }

    return {
      accountId,
      canRead: normalizeBoolean(permission.canRead, true),
      canWrite: normalizeBoolean(permission.canWrite, true),
      canSend: normalizeBoolean(permission.canSend, false),
    }
  })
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
