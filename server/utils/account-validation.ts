import { providerDefaults } from './providers'
import { createApiError } from './route-errors'
import { normalizeMailHost } from './mail-host'

const SIMPLE_EMAIL_PATTERN = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/
const ALLOWED_PROVIDERS = new Set(['custom', 'gmail', 'outlook'])
const ALLOWED_STATUSES = new Set(['demo', 'connected', 'error', 'disabled'])

type AccountPayload = {
  email?: unknown
  displayName?: unknown
  alias?: unknown
  color?: unknown
  provider?: unknown
  authType?: unknown
  status?: unknown
  host?: unknown
  port?: unknown
  tls?: unknown
  username?: unknown
  password?: unknown
  smtpHost?: unknown
  smtpPort?: unknown
  smtpTls?: unknown
  smtpUsername?: unknown
  syncEnabled?: unknown
  idleEnabled?: unknown
  syncFolders?: unknown
  syncInitialDays?: unknown
  syncSpecialFolders?: unknown
  syncIntervalMs?: unknown
  syncMaxMessages?: unknown
  syncMaxBodyChars?: unknown
  isAgentDedicated?: unknown
  defaultAgentAppId?: unknown
}

export type NormalizedAccountCreatePayload = {
  email: string
  displayName?: string
  alias?: string
  color?: string
  provider: string
  authType: string
  host?: string
  port?: number
  tls: boolean
  username: string
  password?: string
  smtpHost?: string
  smtpPort?: number
  smtpTls: boolean
  smtpUsername: string
}

export function normalizeAccountCreatePayload(input: AccountPayload): NormalizedAccountCreatePayload {
  const email = normalizeEmail(input.email, '邮箱地址')
  const provider = normalizeProvider(input.provider)
  const authType = normalizeAuthType(input.authType)
  const defaults = provider === 'gmail' || provider === 'outlook' ? providerDefaults[provider] : null
  const host = normalizeHost(input.host, 'IMAP 主机') || defaults?.imapHost
  const port = normalizePort(input.port, 'IMAP 端口') || defaults?.imapPort
  const smtpHost = normalizeHost(input.smtpHost, 'SMTP 主机') || defaults?.smtpHost
  const smtpPort = normalizePort(input.smtpPort, 'SMTP 端口') || defaults?.smtpPort
  const username = normalizeOptionalString(input.username, 'IMAP 用户名') || email
  const smtpUsername = normalizeOptionalString(input.smtpUsername, 'SMTP 用户名') || username
  const password = normalizeOptionalString(input.password, '邮箱密码')

  if (authType === 'oauth') {
    throw createApiError(400, 'ACCOUNT_OAUTH_FLOW_REQUIRED', 'OAuth 邮箱必须通过 OAuth 授权流程连接')
  }
  if (authType !== 'oauth' && !password) {
    throw createApiError(400, 'ACCOUNT_PASSWORD_REQUIRED', '邮箱密码或应用专用密码不能为空')
  }
  validateMailServerSettings({ host, port, smtpHost, smtpPort })

  return {
    email,
    displayName: normalizeOptionalString(input.displayName, '显示名称') || undefined,
    alias: normalizeOptionalString(input.alias, '邮箱备注名') || undefined,
    color: normalizeColor(input.color) || undefined,
    provider,
    authType,
    host,
    port,
    tls: normalizeBoolean(input.tls, defaults?.tls ?? true),
    username,
    password: password || undefined,
    smtpHost,
    smtpPort,
    smtpTls: normalizeBoolean(input.smtpTls, defaults?.smtpTls ?? true),
    smtpUsername,
  }
}

export function normalizeAccountPatchPayload(input: AccountPayload) {
  const data: {
    displayName?: string | null
    alias?: string | null
    color?: string | null
    provider?: string
    status?: string
    host?: string | null
    port?: number | null
    tls?: boolean
    username?: string | null
    password?: string
    smtpHost?: string | null
    smtpPort?: number | null
    smtpTls?: boolean
    smtpUsername?: string | null
    syncEnabled?: boolean
    idleEnabled?: boolean
    syncFoldersJson?: string
    syncInitialDays?: number
    syncSpecialFolders?: boolean
    syncIntervalMs?: number | null
    syncMaxMessages?: number
    syncMaxBodyChars?: number | null
    isAgentDedicated?: boolean
    defaultAgentAppId?: string | null
  } = {}

  if (typeof input.displayName !== 'undefined') data.displayName = normalizeOptionalString(input.displayName, '显示名称')
  if (typeof input.alias !== 'undefined') data.alias = normalizeOptionalString(input.alias, '邮箱备注名')
  if (typeof input.color !== 'undefined') data.color = normalizeColor(input.color)
  if (typeof input.provider !== 'undefined') data.provider = normalizeProvider(input.provider)
  if (typeof input.status !== 'undefined') data.status = normalizeStatus(input.status)
  if (typeof input.host !== 'undefined') data.host = normalizeNullableHost(input.host, 'IMAP 主机')
  if (typeof input.port !== 'undefined') data.port = normalizeNullablePort(input.port, 'IMAP 端口')
  if (typeof input.tls !== 'undefined') data.tls = normalizeBoolean(input.tls, true)
  if (typeof input.username !== 'undefined') data.username = normalizeOptionalString(input.username, 'IMAP 用户名')
  if (typeof input.password === 'string' && input.password.trim()) data.password = input.password.trim()
  if (typeof input.smtpHost !== 'undefined') data.smtpHost = normalizeNullableHost(input.smtpHost, 'SMTP 主机')
  if (typeof input.smtpPort !== 'undefined') data.smtpPort = normalizeNullablePort(input.smtpPort, 'SMTP 端口')
  if (typeof input.smtpTls !== 'undefined') data.smtpTls = normalizeBoolean(input.smtpTls, true)
  if (typeof input.smtpUsername !== 'undefined') data.smtpUsername = normalizeOptionalString(input.smtpUsername, 'SMTP 用户名')
  if (typeof input.syncEnabled !== 'undefined') data.syncEnabled = normalizeBoolean(input.syncEnabled, true)
  if (typeof input.idleEnabled !== 'undefined') data.idleEnabled = normalizeBoolean(input.idleEnabled, true)
  if (typeof input.syncFolders !== 'undefined') data.syncFoldersJson = JSON.stringify(normalizeSyncFolders(input.syncFolders))
  if (typeof input.syncInitialDays !== 'undefined') data.syncInitialDays = normalizeBoundedInteger(input.syncInitialDays, '首次同步天数', 1, 3650)
  if (typeof input.syncSpecialFolders !== 'undefined') data.syncSpecialFolders = normalizeBoolean(input.syncSpecialFolders, false)
  if (typeof input.syncIntervalMs !== 'undefined') data.syncIntervalMs = normalizeNullableBoundedInteger(input.syncIntervalMs, '账号同步间隔', 30_000, 24 * 60 * 60 * 1000)
  if (typeof input.syncMaxMessages !== 'undefined') data.syncMaxMessages = normalizeBoundedInteger(input.syncMaxMessages, '单次同步邮件数', 1, 5000)
  if (typeof input.syncMaxBodyChars !== 'undefined') data.syncMaxBodyChars = normalizeNullableBoundedInteger(input.syncMaxBodyChars, '正文保存上限', 10_000, 5_000_000)
  if (typeof input.isAgentDedicated !== 'undefined') data.isAgentDedicated = normalizeBoolean(input.isAgentDedicated, false)
  if (typeof input.defaultAgentAppId !== 'undefined') data.defaultAgentAppId = normalizeNullableId(input.defaultAgentAppId, '默认 Agent')

  validatePartialServerSettings(data)
  return data
}

function normalizeSyncFolders(value: unknown) {
  if (!Array.isArray(value)) {
    throw createApiError(400, 'ACCOUNT_SYNC_FOLDERS_INVALID', '同步文件夹必须是数组')
  }

  const folders = [...new Set(value.map((item) => normalizeOptionalString(item, '同步文件夹')).filter(Boolean))]
  if (!folders.length) {
    throw createApiError(400, 'ACCOUNT_SYNC_FOLDERS_REQUIRED', '至少选择一个同步文件夹')
  }
  if (folders.length > 50) {
    throw createApiError(400, 'ACCOUNT_SYNC_FOLDERS_LIMIT', '同步文件夹不能超过 50 个')
  }
  return folders
}

function normalizeBoundedInteger(value: unknown, field: string, min: number, max: number) {
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isInteger(number) || number < min || number > max) {
    throw createApiError(400, 'ACCOUNT_SYNC_POLICY_INVALID', `${field}必须是 ${min}-${max} 的整数`)
  }
  return number
}

function normalizeNullableBoundedInteger(value: unknown, field: string, min: number, max: number) {
  if (value === null || value === '') return null
  return normalizeBoundedInteger(value, field, min, max)
}

function validateMailServerSettings(input: {
  host?: string
  port?: number
  smtpHost?: string
  smtpPort?: number
}) {
  if (!input.host) throw createApiError(400, 'ACCOUNT_IMAP_HOST_REQUIRED', 'IMAP 主机不能为空')
  if (!input.port) throw createApiError(400, 'ACCOUNT_IMAP_PORT_REQUIRED', 'IMAP 端口不能为空')
  if (!input.smtpHost) throw createApiError(400, 'ACCOUNT_SMTP_HOST_REQUIRED', 'SMTP 主机不能为空')
  if (!input.smtpPort) throw createApiError(400, 'ACCOUNT_SMTP_PORT_REQUIRED', 'SMTP 端口不能为空')
}

function validatePartialServerSettings(input: {
  host?: string | null
  port?: number | null
  smtpHost?: string | null
  smtpPort?: number | null
}) {
  if (input.host === null) throw createApiError(400, 'ACCOUNT_IMAP_HOST_REQUIRED', 'IMAP 主机不能为空')
  if (input.port === null) throw createApiError(400, 'ACCOUNT_IMAP_PORT_REQUIRED', 'IMAP 端口不能为空')
  if (input.smtpHost === null) throw createApiError(400, 'ACCOUNT_SMTP_HOST_REQUIRED', 'SMTP 主机不能为空')
  if (input.smtpPort === null) throw createApiError(400, 'ACCOUNT_SMTP_PORT_REQUIRED', 'SMTP 端口不能为空')
}

function normalizeEmail(value: unknown, field: string) {
  const email = normalizeRequiredString(value, field).toLowerCase()
  if (!SIMPLE_EMAIL_PATTERN.test(email)) {
    throw createApiError(400, 'ACCOUNT_EMAIL_INVALID', `${field}格式不正确`)
  }

  return email
}

function normalizeProvider(value: unknown) {
  const provider = normalizeOptionalString(value, '服务商') || 'custom'
  if (!ALLOWED_PROVIDERS.has(provider)) {
    throw createApiError(400, 'ACCOUNT_PROVIDER_INVALID', '邮箱服务商必须是 custom、gmail 或 outlook')
  }

  return provider
}

function normalizeAuthType(value: unknown) {
  const authType = normalizeOptionalString(value, '认证方式') || 'password'
  if (authType !== 'password' && authType !== 'oauth') {
    throw createApiError(400, 'ACCOUNT_AUTH_TYPE_INVALID', '认证方式必须是 password 或 oauth')
  }

  return authType
}

function normalizeStatus(value: unknown) {
  const status = normalizeRequiredString(value, '账号状态')
  if (!ALLOWED_STATUSES.has(status)) {
    throw createApiError(400, 'ACCOUNT_STATUS_INVALID', '账号状态必须是 demo、connected、error 或 disabled')
  }

  return status
}

function normalizeHost(value: unknown, field: string) {
  const rawHost = normalizeOptionalString(value, field)
  const host = rawHost ? normalizeMailHost(rawHost) : null
  if (!host) return undefined
  assertHostShape(host, field)
  return host
}

function normalizeNullableHost(value: unknown, field: string) {
  const rawHost = normalizeOptionalString(value, field)
  const host = rawHost ? normalizeMailHost(rawHost) : null
  if (!host) return null
  assertHostShape(host, field)
  return host
}

function normalizePort(value: unknown, field: string) {
  if (value == null || value === '') return undefined
  const port = Number(value)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw createApiError(400, 'ACCOUNT_PORT_INVALID', `${field}必须在 1 到 65535 之间`, { field, min: 1, max: 65535 })
  }

  return port
}

function normalizeNullablePort(value: unknown, field: string) {
  if (value == null || value === '') return null
  return normalizePort(value, field) ?? null
}

function normalizeBoolean(value: unknown, fallback: boolean) {
  if (typeof value === 'undefined' || value === null || value === '') return fallback
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  throw createApiError(400, 'BOOLEAN_INVALID', '布尔值格式不正确')
}

function normalizeRequiredString(value: unknown, field: string) {
  if (typeof value !== 'string' || !value.trim()) {
    throw createApiError(400, 'FIELD_REQUIRED', `${field}不能为空`, { field })
  }

  return value.trim()
}

function normalizeOptionalString(value: unknown, field: string) {
  if (value == null) return null
  if (typeof value !== 'string') {
    throw createApiError(400, 'FIELD_INVALID', `${field}必须是文本`, { field })
  }

  return value.trim() || null
}

function normalizeNullableId(value: unknown, field: string) {
  if (value == null || value === '') return null
  if (typeof value !== 'string' || !value.trim() || value.length > 80 || /[\u0000-\u001f]/.test(value)) {
    throw createApiError(400, 'FIELD_INVALID', `${field}格式不正确`, { field })
  }

  return value.trim()
}

function normalizeColor(value: unknown) {
  const color = normalizeOptionalString(value, '标识颜色')
  if (!color) return null
  if (!HEX_COLOR_PATTERN.test(color)) {
    throw createApiError(400, 'ACCOUNT_COLOR_INVALID', '标识颜色必须是 #RRGGBB 格式的十六进制色值')
  }
  return color.toLowerCase()
}

function assertHostShape(value: string, field: string) {
  if (value.includes('://') || /\s/.test(value)) {
    throw createApiError(400, 'ACCOUNT_HOST_INVALID', `${field}必须是主机名，不能填写 URL`, { field })
  }
}
