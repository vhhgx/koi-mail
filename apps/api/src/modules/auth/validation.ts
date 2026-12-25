import { MIN_PASSWORD_LENGTH } from './password.js'
import { asRecord, normalizeOptionalString } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'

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
  const displayName = normalizeOptionalString(body.displayName, '显示名称') ?? null
  return {
    email,
    displayName,
    password: normalizePassword(body.password, { username: email, displayName }),
  }
}

export function normalizeUsername(value: unknown) {
  if (typeof value !== 'string') {
    throw createHttpError(400, '用户名不能为空', 'USERNAME_REQUIRED')
  }

  const username = value.trim().toLowerCase()
  const maxLength = username.includes('@') ? 254 : 64
  if (!username || username.length > maxLength || /[\s\u0000-\u001f\u007f]/u.test(username)) {
    throw createHttpError(400, '用户名格式不正确，请使用不含空格的普通字符串', 'USERNAME_INVALID')
  }

  return username
}

export function normalizePassword(value: unknown, context: { username?: string, displayName?: string | null } | number) {
  if (typeof value !== 'string') {
    throw createHttpError(400, '用户密码不能为空', 'USER_PASSWORD_REQUIRED')
  }

  const minLength = typeof context === 'number' ? context : MIN_PASSWORD_LENGTH
  if (value.length < minLength) {
    throw createHttpError(400, `用户密码至少需要 ${minLength} 位`, 'USER_PASSWORD_TOO_SHORT')
  }

  if (value.length > 256) {
    throw createHttpError(400, '用户密码不能超过 256 位', 'USER_PASSWORD_TOO_LONG')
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
    throw createHttpError(400, '用户密码必须至少包含大写字母、小写字母、数字、符号中的 3 类', 'USER_PASSWORD_WEAK')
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
    throw createHttpError(400, '用户密码不能包含常见弱口令、用户名或显示名称', 'USER_PASSWORD_CONTAINS_WEAK_WORD')
  }
}
