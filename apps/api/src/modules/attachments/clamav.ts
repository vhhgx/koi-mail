import { createConnection } from 'node:net'
import { createHttpError, getUnknownErrorMessage } from '../../shared/errors.js'
import { type ClamAvConfig } from '../../../../../server/utils/attachments.js'

export function getClamAvConfig(env: NodeJS.ProcessEnv): ClamAvConfig | null {
  const scanner = env.KOI_ATTACHMENT_SCANNER?.trim().toLowerCase()
  if (scanner && scanner !== 'clamav') return null

  const host = env.KOI_CLAMAV_HOST?.trim() || (scanner === 'clamav' ? '127.0.0.1' : '')
  if (!host) return null

  const port = Number(env.KOI_CLAMAV_PORT ?? 3310)
  const timeoutMs = Number(env.KOI_CLAMAV_TIMEOUT_MS ?? 10_000)
  if (!Number.isFinite(port) || port <= 0 || port > 65_535) {
    throw createHttpError(500, 'KOI_CLAMAV_PORT 必须是 1 到 65535 之间的数字', 'CLAMAV_CONFIG_INVALID')
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120_000) {
    throw createHttpError(500, 'KOI_CLAMAV_TIMEOUT_MS 必须在 1000 到 120000 之间', 'CLAMAV_CONFIG_INVALID')
  }

  return {
    host,
    port,
    timeoutMs,
    failClosed: env.KOI_CLAMAV_FAIL_CLOSED !== 'false',
  }
}

export async function buildAttachmentScannerStatusLocal() {
  const configuredScanner = process.env.KOI_ATTACHMENT_SCANNER?.trim().toLowerCase() || ''
  let config: ClamAvConfig | null = null
  try {
    config = getClamAvConfig(process.env)
  } catch (error) {
    return {
      provider: configuredScanner || 'clamav',
      configured: true,
      reachable: false,
      failClosed: process.env.KOI_CLAMAV_FAIL_CLOSED !== 'false',
      detail: getUnknownErrorMessage(error),
    }
  }

  if (!config) {
    return {
      provider: configuredScanner && configuredScanner !== 'clamav' ? configuredScanner : 'local_policy',
      configured: false,
      reachable: null,
      failClosed: false,
      detail: '未配置外部附件扫描器，仅使用本地附件类型策略。',
    }
  }

  const reachable = await canConnectToTcp(config.host, config.port, Math.min(config.timeoutMs, 1000))
  return {
    provider: 'clamav',
    configured: true,
    reachable: reachable.ok,
    host: config.host,
    port: config.port,
    timeoutMs: config.timeoutMs,
    failClosed: config.failClosed,
    detail: reachable.ok ? 'ClamAV TCP 端口可连接。' : reachable.error,
  }
}

function canConnectToTcp(host: string, port: number, timeoutMs: number): Promise<{ ok: true } | { ok: false, error: string }> {
  return new Promise((resolve) => {
    const socket = createConnection({ host, port })
    const timer = setTimeout(() => {
      socket.destroy()
      resolve({ ok: false, error: '连接超时' })
    }, timeoutMs)
    socket.once('connect', () => {
      clearTimeout(timer)
      socket.destroy()
      resolve({ ok: true })
    })
    socket.once('error', (error) => {
      clearTimeout(timer)
      resolve({ ok: false, error: error.message })
    })
  })
}
