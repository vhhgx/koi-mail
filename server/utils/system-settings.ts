import { prisma } from './prisma.js'
import { createApiError } from './route-errors.js'

export type RemoteImageDefaultPolicy = 'block' | 'allow'

export type SystemSettings = {
  syncIntervalMs: number
  sessionTtlDays: number
  remoteImageDefaultPolicy: RemoteImageDefaultPolicy
  allowUserSend: boolean
  allowAgentAutoExecute: boolean
  maxBodyTextChars: number
  maxBodyHtmlChars: number
  largeAttachmentConfirmBytes: number
  maxAttachmentDownloadBytes: number
  orphanDraftAttachmentTtlDays: number
  oversizedAttachmentContentTtlDays: number
  agentRateLimitPerMinute: number
}

type SerializedSystemSettings = {
  [K in keyof SystemSettings]: string
}

const DEFAULT_SETTINGS: SystemSettings = {
  syncIntervalMs: readEnvInt('MAIL_SYNC_INTERVAL_MS', 5 * 60 * 1000, 30_000, 24 * 60 * 60 * 1000),
  sessionTtlDays: 7,
  remoteImageDefaultPolicy: 'block',
  allowUserSend: true,
  allowAgentAutoExecute: false,
  maxBodyTextChars: 200_000,
  maxBodyHtmlChars: 500_000,
  largeAttachmentConfirmBytes: 10 * 1024 * 1024,
  maxAttachmentDownloadBytes: 100 * 1024 * 1024,
  orphanDraftAttachmentTtlDays: 7,
  oversizedAttachmentContentTtlDays: 30,
  agentRateLimitPerMinute: 60,
}

const globalForSettings = globalThis as unknown as {
  systemSettingsCache?: SystemSettings
}

globalForSettings.systemSettingsCache = globalForSettings.systemSettingsCache ?? DEFAULT_SETTINGS

// 初始化标记只由认证模块写入，不属于可读写的系统设置。
export const SETUP_COMPLETED_KEY = 'auth.setup.completed'
const settingsKeys = Object.keys(DEFAULT_SETTINGS) as (keyof SystemSettings)[]

export function getCachedSystemSettings() {
  return globalForSettings.systemSettingsCache ?? DEFAULT_SETTINGS
}

export async function refreshSystemSettingsCache() {
  globalForSettings.systemSettingsCache = await getSystemSettings()
  return globalForSettings.systemSettingsCache
}

export async function getSystemSettings() {
  const rows = await prisma.systemSetting.findMany({ where: { key: { in: settingsKeys } } })
  const values = new Map(rows.map((row) => [row.key, row.value]))
  return normalizeSettings(Object.fromEntries(values))
}

export async function updateSystemSettings(input: Record<string, unknown>, fallback = getCachedSystemSettings()) {
  const settings = normalizeSettings(input, fallback)
  const serialized = serializeSettings(settings)

  await prisma.$transaction(
    settingsKeys.map((key) => prisma.systemSetting.upsert({
      where: { key },
      create: { key, value: serialized[key] },
      update: { value: serialized[key] },
    })),
  )

  globalForSettings.systemSettingsCache = settings
  return settings
}

export function normalizeSettings(input: Record<string, unknown>, fallback: SystemSettings = DEFAULT_SETTINGS): SystemSettings {
  return {
    syncIntervalMs: normalizeInt(input.syncIntervalMs, fallback.syncIntervalMs, 30_000, 24 * 60 * 60 * 1000, '同步间隔'),
    sessionTtlDays: normalizeInt(input.sessionTtlDays, fallback.sessionTtlDays, 1, 90, '会话有效期'),
    remoteImageDefaultPolicy: normalizeRemoteImagePolicy(input.remoteImageDefaultPolicy, fallback.remoteImageDefaultPolicy),
    allowUserSend: normalizeBoolean(input.allowUserSend, fallback.allowUserSend),
    allowAgentAutoExecute: normalizeBoolean(input.allowAgentAutoExecute, fallback.allowAgentAutoExecute),
    maxBodyTextChars: normalizeInt(input.maxBodyTextChars, fallback.maxBodyTextChars, 10_000, 2_000_000, '纯文本正文保存上限'),
    maxBodyHtmlChars: normalizeInt(input.maxBodyHtmlChars, fallback.maxBodyHtmlChars, 10_000, 5_000_000, 'HTML 正文保存上限'),
    largeAttachmentConfirmBytes: normalizeInt(input.largeAttachmentConfirmBytes, fallback.largeAttachmentConfirmBytes, 1_000_000, 100 * 1024 * 1024, '大附件确认阈值'),
    maxAttachmentDownloadBytes: normalizeInt(input.maxAttachmentDownloadBytes, fallback.maxAttachmentDownloadBytes, 1_000_000, 100 * 1024 * 1024, '附件下载上限'),
    orphanDraftAttachmentTtlDays: normalizeInt(input.orphanDraftAttachmentTtlDays, fallback.orphanDraftAttachmentTtlDays, 0, 3650, '未绑定草稿附件保留天数'),
    oversizedAttachmentContentTtlDays: normalizeInt(input.oversizedAttachmentContentTtlDays, fallback.oversizedAttachmentContentTtlDays, 0, 3650, '超下载上限附件内容保留天数'),
    agentRateLimitPerMinute: normalizeInt(input.agentRateLimitPerMinute, fallback.agentRateLimitPerMinute, 1, 600, 'Agent API 速率限制'),
  }
}

export function serializeSettings(settings: SystemSettings): SerializedSystemSettings {
  return {
    syncIntervalMs: String(settings.syncIntervalMs),
    sessionTtlDays: String(settings.sessionTtlDays),
    remoteImageDefaultPolicy: settings.remoteImageDefaultPolicy,
    allowUserSend: String(settings.allowUserSend),
    allowAgentAutoExecute: String(settings.allowAgentAutoExecute),
    maxBodyTextChars: String(settings.maxBodyTextChars),
    maxBodyHtmlChars: String(settings.maxBodyHtmlChars),
    largeAttachmentConfirmBytes: String(settings.largeAttachmentConfirmBytes),
    maxAttachmentDownloadBytes: String(settings.maxAttachmentDownloadBytes),
    orphanDraftAttachmentTtlDays: String(settings.orphanDraftAttachmentTtlDays),
    oversizedAttachmentContentTtlDays: String(settings.oversizedAttachmentContentTtlDays),
    agentRateLimitPerMinute: String(settings.agentRateLimitPerMinute),
  }
}

export function getSystemSettingsDefaults() {
  return DEFAULT_SETTINGS
}

function normalizeInt(value: unknown, fallback: number, min: number, max: number, label: string) {
  const raw = typeof value === 'string' && value.trim() ? Number(value) : value
  if (raw == null || raw === '') return fallback
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    throw createApiError(400, 'SYSTEM_SETTING_NUMBER_INVALID', `${label}必须是数字`)
  }

  const normalized = Math.trunc(raw)
  if (normalized < min || normalized > max) {
    throw createApiError(400, 'SYSTEM_SETTING_RANGE_INVALID', `${label}必须在 ${min} 到 ${max} 之间`)
  }
  return normalized
}

function normalizeBoolean(value: unknown, fallback: boolean) {
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') {
    if (value === 'true') return true
    if (value === 'false') return false
  }
  return fallback
}

function normalizeRemoteImagePolicy(value: unknown, fallback: RemoteImageDefaultPolicy): RemoteImageDefaultPolicy {
  if (value === 'block' || value === 'allow') return value
  return fallback
}

function readEnvInt(key: string, fallback: number, min: number, max: number) {
  const value = Number(process.env[key])
  if (!Number.isFinite(value)) return fallback
  return Math.min(Math.max(Math.trunc(value), min), max)
}
