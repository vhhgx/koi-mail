import { asRecord } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'
import { normalizeMailHost } from '../../../../../server/utils/mail-host.js'
import { normalizeRequiredString } from '../compose/fields.js'
import { providerDefaults } from '../../../../../server/utils/providers.js'

const ALLOWED_ACCOUNT_PROVIDERS = new Set(['custom', 'gmail', 'outlook'])

const ALLOWED_ACCOUNT_STATUSES = new Set(['demo', 'connected', 'error', 'disabled'])

export function normalizeAccountCreatePayload(input: unknown) {
  const body = asRecord(input)
  const email = normalizeAccountEmail(body.email)
  const provider = normalizeAccountProvider(body.provider)
  const authType = normalizeAccountAuthType(body.authType)
  const defaults = provider === 'gmail' || provider === 'outlook' ? providerDefaults[provider] : null
  const host = normalizeAccountHost(body.host, 'IMAP 主机') || defaults?.imapHost
  const port = normalizeAccountPort(body.port, 'IMAP 端口') || defaults?.imapPort
  const smtpHost = normalizeAccountHost(body.smtpHost, 'SMTP 主机') || defaults?.smtpHost
  const smtpPort = normalizeAccountPort(body.smtpPort, 'SMTP 端口') || defaults?.smtpPort
  const username = normalizeAccountOptionalString(body.username, 'IMAP 用户名') || email
  const smtpUsername = normalizeAccountOptionalString(body.smtpUsername, 'SMTP 用户名') || username
  const password = normalizeAccountOptionalString(body.password, '邮箱密码')

  if (authType === 'oauth') {
    throw createHttpError(400, 'OAuth 邮箱必须通过 OAuth 授权流程连接', 'ACCOUNT_OAUTH_FLOW_REQUIRED')
  }
  if (!password) {
    throw createHttpError(400, '邮箱密码或应用专用密码不能为空', 'ACCOUNT_PASSWORD_REQUIRED')
  }
  validateAccountServerSettings({ host, port, smtpHost, smtpPort })

  return {
    email,
    displayName: normalizeAccountOptionalString(body.displayName, '显示名称') || undefined,
    alias: normalizeAccountOptionalString(body.alias, '邮箱备注名') || undefined,
    color: normalizeAccountColor(body.color) || undefined,
    provider,
    authType,
    host,
    port,
    tls: normalizeAccountBoolean(body.tls, defaults?.tls ?? true),
    username,
    password,
    smtpHost,
    smtpPort,
    smtpTls: normalizeAccountBoolean(body.smtpTls, defaults?.smtpTls ?? true),
    smtpUsername,
    syncEnabled: normalizeAccountBoolean(body.syncEnabled, true),
    idleEnabled: normalizeAccountBoolean(body.idleEnabled, true),
  }
}

export function normalizeAccountPatchPayload(input: unknown) {
  const body = asRecord(input)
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
  } = {}

  if (typeof body.displayName !== 'undefined') data.displayName = normalizeAccountOptionalString(body.displayName, '显示名称')
  if (typeof body.alias !== 'undefined') data.alias = normalizeAccountOptionalString(body.alias, '邮箱备注名')
  if (typeof body.color !== 'undefined') data.color = normalizeAccountColor(body.color)
  if (typeof body.provider !== 'undefined') data.provider = normalizeAccountProvider(body.provider)
  if (typeof body.status !== 'undefined') data.status = normalizeAccountStatus(body.status)
  if (typeof body.host !== 'undefined') data.host = normalizeNullableAccountHost(body.host, 'IMAP 主机')
  if (typeof body.port !== 'undefined') data.port = normalizeNullableAccountPort(body.port, 'IMAP 端口')
  if (typeof body.tls !== 'undefined') data.tls = normalizeAccountBoolean(body.tls, true)
  if (typeof body.username !== 'undefined') data.username = normalizeAccountOptionalString(body.username, 'IMAP 用户名')
  if (typeof body.password === 'string' && body.password.trim()) data.password = body.password.trim()
  if (typeof body.smtpHost !== 'undefined') data.smtpHost = normalizeNullableAccountHost(body.smtpHost, 'SMTP 主机')
  if (typeof body.smtpPort !== 'undefined') data.smtpPort = normalizeNullableAccountPort(body.smtpPort, 'SMTP 端口')
  if (typeof body.smtpTls !== 'undefined') data.smtpTls = normalizeAccountBoolean(body.smtpTls, true)
  if (typeof body.smtpUsername !== 'undefined') data.smtpUsername = normalizeAccountOptionalString(body.smtpUsername, 'SMTP 用户名')
  if (typeof body.syncEnabled !== 'undefined') data.syncEnabled = normalizeAccountBoolean(body.syncEnabled, true)
  if (typeof body.idleEnabled !== 'undefined') data.idleEnabled = normalizeAccountBoolean(body.idleEnabled, true)
  if (typeof body.syncFolders !== 'undefined') data.syncFoldersJson = JSON.stringify(normalizeAccountSyncFolders(body.syncFolders))
  if (typeof body.syncInitialDays !== 'undefined') data.syncInitialDays = normalizeAccountPolicyInteger(body.syncInitialDays, '首次同步天数', 1, 3650)
  if (typeof body.syncSpecialFolders !== 'undefined') data.syncSpecialFolders = normalizeAccountBoolean(body.syncSpecialFolders, false)
  if (typeof body.syncIntervalMs !== 'undefined') data.syncIntervalMs = normalizeNullableAccountPolicyInteger(body.syncIntervalMs, '账号同步间隔', 30_000, 24 * 60 * 60 * 1000)
  if (typeof body.syncMaxMessages !== 'undefined') data.syncMaxMessages = normalizeAccountPolicyInteger(body.syncMaxMessages, '单次同步邮件数', 1, 5000)
  if (typeof body.syncMaxBodyChars !== 'undefined') data.syncMaxBodyChars = normalizeNullableAccountPolicyInteger(body.syncMaxBodyChars, '正文保存上限', 10_000, 5_000_000)

  validatePartialAccountServerSettings(data)
  return data
}

function normalizeAccountColor(value: unknown) {
  const color = normalizeAccountOptionalString(value, '账号颜色')
  if (!color) return null
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) {
    throw createHttpError(400, '账号颜色必须是有效的十六进制色值（如 #2563eb）', 'ACCOUNT_COLOR_INVALID')
  }
  return color.toLowerCase()
}

function normalizeAccountSyncFolders(value: unknown) {
  if (!Array.isArray(value)) {
    throw createHttpError(400, '同步文件夹必须是数组', 'ACCOUNT_SYNC_FOLDERS_INVALID')
  }
  const folders = [...new Set(value.map((item) => normalizeAccountOptionalString(item, '同步文件夹')).filter(Boolean))]
  if (!folders.length) throw createHttpError(400, '至少选择一个同步文件夹', 'ACCOUNT_SYNC_FOLDERS_REQUIRED')
  if (folders.length > 50) throw createHttpError(400, '同步文件夹不能超过 50 个', 'ACCOUNT_SYNC_FOLDERS_LIMIT')
  return folders
}

function normalizeAccountPolicyInteger(value: unknown, field: string, min: number, max: number) {
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isInteger(number) || number < min || number > max) {
    throw createHttpError(400, `${field}必须是 ${min}-${max} 的整数`, 'ACCOUNT_SYNC_POLICY_INVALID')
  }
  return number
}

function normalizeNullableAccountPolicyInteger(value: unknown, field: string, min: number, max: number) {
  if (value === null || value === '') return null
  return normalizeAccountPolicyInteger(value, field, min, max)
}

function validateAccountServerSettings(input: {
  host?: string
  port?: number
  smtpHost?: string
  smtpPort?: number
}) {
  if (!input.host) throw createHttpError(400, 'IMAP 主机不能为空', 'ACCOUNT_IMAP_HOST_REQUIRED')
  if (!input.port) throw createHttpError(400, 'IMAP 端口不能为空', 'ACCOUNT_IMAP_PORT_REQUIRED')
  if (!input.smtpHost) throw createHttpError(400, 'SMTP 主机不能为空', 'ACCOUNT_SMTP_HOST_REQUIRED')
  if (!input.smtpPort) throw createHttpError(400, 'SMTP 端口不能为空', 'ACCOUNT_SMTP_PORT_REQUIRED')
}

function validatePartialAccountServerSettings(input: {
  host?: string | null
  port?: number | null
  smtpHost?: string | null
  smtpPort?: number | null
}) {
  if (input.host === null) throw createHttpError(400, 'IMAP 主机不能为空', 'ACCOUNT_IMAP_HOST_REQUIRED')
  if (input.port === null) throw createHttpError(400, 'IMAP 端口不能为空', 'ACCOUNT_IMAP_PORT_REQUIRED')
  if (input.smtpHost === null) throw createHttpError(400, 'SMTP 主机不能为空', 'ACCOUNT_SMTP_HOST_REQUIRED')
  if (input.smtpPort === null) throw createHttpError(400, 'SMTP 端口不能为空', 'ACCOUNT_SMTP_PORT_REQUIRED')
}

function normalizeAccountEmail(value: unknown) {
  const email = normalizeRequiredString(value, '邮箱地址', 254).toLowerCase()
  if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email)) {
    throw createHttpError(400, '邮箱地址格式不正确', 'ACCOUNT_EMAIL_INVALID')
  }
  return email
}

function normalizeAccountProvider(value: unknown) {
  const provider = normalizeAccountOptionalString(value, '服务商') || 'custom'
  if (!ALLOWED_ACCOUNT_PROVIDERS.has(provider)) {
    throw createHttpError(400, '邮箱服务商必须是 custom、gmail 或 outlook', 'ACCOUNT_PROVIDER_INVALID')
  }
  return provider
}

function normalizeAccountAuthType(value: unknown) {
  const authType = normalizeAccountOptionalString(value, '认证方式') || 'password'
  if (authType !== 'password' && authType !== 'oauth') {
    throw createHttpError(400, '认证方式必须是 password 或 oauth', 'ACCOUNT_AUTH_TYPE_INVALID')
  }
  return authType
}

function normalizeAccountStatus(value: unknown) {
  const status = normalizeRequiredString(value, '账号状态', 40)
  if (!ALLOWED_ACCOUNT_STATUSES.has(status)) {
    throw createHttpError(400, '账号状态必须是 demo、connected、error 或 disabled', 'ACCOUNT_STATUS_INVALID')
  }
  return status
}

function normalizeAccountHost(value: unknown, field: string) {
  const rawHost = normalizeAccountOptionalString(value, field)
  const host = rawHost ? normalizeMailHost(rawHost) : null
  if (!host) return undefined
  assertAccountHostShape(host, field)
  return host
}

function normalizeNullableAccountHost(value: unknown, field: string) {
  const rawHost = normalizeAccountOptionalString(value, field)
  const host = rawHost ? normalizeMailHost(rawHost) : null
  if (!host) return null
  assertAccountHostShape(host, field)
  return host
}

function normalizeAccountPort(value: unknown, field: string) {
  if (value == null || value === '') return undefined
  const port = Number(value)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw createHttpError(400, `${field}必须在 1 到 65535 之间`, 'ACCOUNT_PORT_INVALID', { field, min: 1, max: 65535 })
  }
  return port
}

function normalizeNullableAccountPort(value: unknown, field: string) {
  if (value == null || value === '') return null
  return normalizeAccountPort(value, field) ?? null
}

function normalizeAccountBoolean(value: unknown, fallback: boolean) {
  if (typeof value === 'undefined' || value === null || value === '') return fallback
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  throw createHttpError(400, '布尔值格式不正确', 'BOOLEAN_INVALID')
}

function normalizeAccountOptionalString(value: unknown, field: string) {
  if (value == null) return null
  if (typeof value !== 'string') {
    throw createHttpError(400, `${field}必须是文本`, 'FIELD_INVALID', { field })
  }
  return value.trim() || null
}

function assertAccountHostShape(value: string, field: string) {
  if (value.includes('://') || /\s/.test(value)) {
    throw createHttpError(400, `${field}必须是主机名，不能填写 URL`, 'ACCOUNT_HOST_INVALID', { field })
  }
}
