import { MAX_RATE_LIMIT_BUCKETS, agentDevicePollBuckets, pruneRateLimitBuckets } from './rate-limit.js'
import { createHash, randomBytes } from 'node:crypto'
import { createHttpError } from '../../shared/errors.js'

const AGENT_DEVICE_CODE_BYTES = 32

const AGENT_USER_CODE_LENGTH = 8

const AGENT_USER_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export const AGENT_DEVICE_AUTH_TTL_MS = 10 * 60 * 1000

export const AGENT_DEVICE_POLL_INTERVAL_SECONDS = 3

const AGENT_DEVICE_POLL_WINDOW_MS = 60 * 1000

const AGENT_DEVICE_POLL_MAX_PER_WINDOW = 30

export function createAgentDeviceCodesLocal() {
  const deviceCode = randomBytes(AGENT_DEVICE_CODE_BYTES).toString('base64url')
  // 直接从 32 符号表均匀取 8 位（40 bit 熵）。此前用 base64url 过滤非字母数字再补 'X'，
  // 实际熵只有约 30 bit 且含可预测填充，可被在线枚举。
  const bytes = randomBytes(AGENT_USER_CODE_LENGTH)
  let rawUserCode = ''
  for (const byte of bytes) rawUserCode += AGENT_USER_CODE_ALPHABET[byte & 31]
  const userCode = formatAgentUserCode(rawUserCode)
  return {
    deviceCode,
    userCode,
    deviceCodeHash: hashAgentDeviceCodeLocal(deviceCode),
    userCodeHash: hashAgentUserCodeLocal(userCode),
  }
}

export function hashAgentDeviceCodeLocal(deviceCode: string) {
  return createHash('sha256').update(`device:${deviceCode}`).digest('hex')
}

export function hashAgentUserCodeLocal(userCode: string) {
  return createHash('sha256').update(`user:${normalizeAgentUserCodeLocal(userCode)}`).digest('hex')
}

const pendingAgentDeviceTokens = new Map<string, { token: string, expiresAt: number }>()

const agentDeviceStartHits = new Map<string, number[]>()

export function assertAgentDeviceStartRateLimitLocal(ip: string | null) {
  const key = ip || 'unknown'
  const now = Date.now()
  const windowMs = 10 * 60 * 1000
  const recent = (agentDeviceStartHits.get(key) ?? []).filter((ts) => now - ts < windowMs)
  if (recent.length >= 20) {
    throw createHttpError(429, '设备授权请求过于频繁，请稍后再试', 'AGENT_DEVICE_START_RATE_LIMITED')
  }
  recent.push(now)
  agentDeviceStartHits.set(key, recent)
}

const agentUserCodeHits = new Map<string, number[]>()

// userCode 只有 40 bit 熵，必须限制在线枚举速度，否则登录用户可爆破出他人的待授权请求。
export function assertAgentUserCodeRateLimitLocal(userId: string) {
  const now = Date.now()
  const windowMs = 10 * 60 * 1000
  const recent = (agentUserCodeHits.get(userId) ?? []).filter((ts) => now - ts < windowMs)
  if (recent.length >= 30) {
    throw createHttpError(429, '授权码尝试过于频繁，请稍后再试', 'AGENT_USER_CODE_RATE_LIMITED')
  }
  recent.push(now)
  agentUserCodeHits.set(userId, recent)
  if (agentUserCodeHits.size > MAX_RATE_LIMIT_BUCKETS) {
    for (const [key, hits] of agentUserCodeHits) {
      if (!hits.some((ts) => now - ts < windowMs)) agentUserCodeHits.delete(key)
    }
  }
}

export function issueAgentDeviceTokenLocal(authorizationId: string) {
  const token = `lm_${randomBytes(24).toString('hex')}`
  const expiresAt = Date.now() + AGENT_DEVICE_AUTH_TTL_MS
  pendingAgentDeviceTokens.set(authorizationId, { token, expiresAt })
  return token
}

export function claimAgentDeviceTokenLocal(authorizationId: string) {
  const now = Date.now()
  for (const [id, entry] of pendingAgentDeviceTokens.entries()) {
    if (entry.expiresAt <= now) pendingAgentDeviceTokens.delete(id)
  }
  const entry = pendingAgentDeviceTokens.get(authorizationId)
  if (!entry || entry.expiresAt <= now) return null
  pendingAgentDeviceTokens.delete(authorizationId)
  return entry.token
}

function normalizeAgentUserCodeLocal(value: string) {
  return value.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
}

function formatAgentUserCode(value: string) {
  const normalized = value.padEnd(8, 'X').slice(0, 8)
  return `${normalized.slice(0, 4)}-${normalized.slice(4)}`
}

export function assertAgentDevicePollRateLimitLocal(deviceCodeHash: string, ip: string | null) {
  const key = `${deviceCodeHash}:${ip || 'unknown'}`
  const now = Date.now()
  pruneRateLimitBuckets(agentDevicePollBuckets, now)
  const current = agentDevicePollBuckets.get(key)
  const bucket = current && current.resetAt > now
    ? current
    : { count: 0, resetAt: now + AGENT_DEVICE_POLL_WINDOW_MS }

  bucket.count += 1
  agentDevicePollBuckets.set(key, bucket)

  if (bucket.count > AGENT_DEVICE_POLL_MAX_PER_WINDOW) {
    throw createHttpError(429, '设备授权轮询过于频繁', 'AGENT_DEVICE_POLL_RATE_LIMITED', {
      retryAfterSeconds: Math.ceil((bucket.resetAt - now) / 1000),
    })
  }
}
