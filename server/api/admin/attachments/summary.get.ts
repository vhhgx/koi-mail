import { requireAdmin } from '../../../utils/auth'
import { prisma } from '../../../utils/prisma'
import { createConnection } from 'node:net'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const [
    total,
    stored,
    pdf,
    infected,
    skipped,
    pending,
    failed,
    contentUnavailable,
    unscanned,
    bySource,
    byScanStatus,
    byScanVerdict,
    sizeAggregate,
    downloadCount,
    recentDownloads,
  ] = await Promise.all([
    prisma.mailAttachment.count(),
    prisma.mailAttachment.count({ where: { content: { not: null } } }),
    prisma.mailAttachment.count({ where: { contentType: 'application/pdf' } }),
    prisma.mailAttachment.count({ where: { scanStatus: 'infected' } }),
    prisma.mailAttachment.count({ where: { scanStatus: 'skipped' } }),
    prisma.mailAttachment.count({ where: { scanStatus: 'pending' } }),
    prisma.mailAttachment.count({ where: { scanVerdict: 'external_scan_failed' } }),
    prisma.mailAttachment.count({ where: { scanVerdict: 'content_unavailable' } }),
    prisma.mailAttachment.count({ where: { scannedAt: null } }),
    prisma.mailAttachment.groupBy({
      by: ['source'],
      _count: { _all: true },
      _sum: { size: true },
    }),
    prisma.mailAttachment.groupBy({
      by: ['scanStatus'],
      _count: { _all: true },
      _sum: { size: true },
    }),
    prisma.mailAttachment.groupBy({
      by: ['scanVerdict'],
      where: { scanVerdict: { not: null } },
      _count: { _all: true },
      _sum: { size: true },
    }),
    prisma.mailAttachment.aggregate({ _sum: { size: true } }),
    prisma.auditLog.count({ where: buildAttachmentDownloadAuditFilter() }),
    prisma.auditLog.findMany({
      where: buildAttachmentDownloadAuditFilter(),
      orderBy: { createdAt: 'desc' },
      take: 8,
    }),
  ])

  return {
    summary: {
      total,
      stored,
      pdf,
      infected,
      skipped,
      pending,
      failed,
      contentUnavailable,
      unscanned,
      totalBytes: sizeAggregate._sum.size ?? 0,
      downloadCount,
    },
    scanner: await buildAttachmentScannerStatus(),
    bySource: bySource.map((item) => ({
      source: item.source,
      count: item._count._all,
      bytes: item._sum.size ?? 0,
    })),
    byScanStatus: byScanStatus.map((item) => ({
      status: item.scanStatus,
      count: item._count._all,
      bytes: item._sum.size ?? 0,
    })),
    byScanVerdict: byScanVerdict.map((item) => ({
      verdict: item.scanVerdict,
      count: item._count._all,
      bytes: item._sum.size ?? 0,
    })),
    recentDownloads: recentDownloads.map((log) => ({
      id: log.id,
      action: log.action,
      actorEmail: log.actorEmail,
      accountId: log.accountId,
      status: log.status,
      errorSummary: log.errorSummary,
      createdAt: log.createdAt,
      metadata: parseJson(log.metadataJson),
    })),
  }
})

function buildAttachmentDownloadAuditFilter() {
  return {
    action: {
      in: [
        'attachment.download',
        'attachment.download_all',
        'attachment.download_all.partial',
        'agent.attachment.download',
        'mcp.download_attachment',
        'agent.attachment.download.pending',
        'mcp.attachment.download.pending',
      ],
    },
  }
}

async function buildAttachmentScannerStatus() {
  const configuredScanner = process.env.LUMINA_ATTACHMENT_SCANNER?.trim().toLowerCase() || ''
  const parsed = parseClamAvConfig(process.env)
  if (parsed.status === 'invalid') {
    return {
      provider: configuredScanner || 'clamav',
      configured: true,
      reachable: false,
      failClosed: process.env.LUMINA_CLAMAV_FAIL_CLOSED !== 'false',
      detail: parsed.error,
    }
  }
  if (!parsed.config) {
    return {
      provider: configuredScanner && configuredScanner !== 'clamav' ? configuredScanner : 'local_policy',
      configured: false,
      reachable: null,
      failClosed: false,
      detail: '未配置外部附件扫描器，仅使用本地附件类型策略。',
    }
  }

  const reachable = await canConnectToTcp(parsed.config.host, parsed.config.port, Math.min(parsed.config.timeoutMs, 1000))
  return {
    provider: 'clamav',
    configured: true,
    reachable: reachable.ok,
    host: parsed.config.host,
    port: parsed.config.port,
    timeoutMs: parsed.config.timeoutMs,
    failClosed: parsed.config.failClosed,
    detail: reachable.ok ? 'ClamAV TCP 端口可连接。' : reachable.error,
  }
}

function parseClamAvConfig(env: NodeJS.ProcessEnv):
  | { status: 'ok', config: null | { host: string, port: number, timeoutMs: number, failClosed: boolean } }
  | { status: 'invalid', error: string } {
  const scanner = env.LUMINA_ATTACHMENT_SCANNER?.trim().toLowerCase()
  if (scanner && scanner !== 'clamav') return { status: 'ok', config: null }

  const host = env.LUMINA_CLAMAV_HOST?.trim() || (scanner === 'clamav' ? '127.0.0.1' : '')
  if (!host) return { status: 'ok', config: null }

  const port = Number(env.LUMINA_CLAMAV_PORT ?? 3310)
  const timeoutMs = Number(env.LUMINA_CLAMAV_TIMEOUT_MS ?? 10_000)
  if (!Number.isFinite(port) || port <= 0 || port > 65_535) {
    return { status: 'invalid', error: 'LUMINA_CLAMAV_PORT 必须是 1 到 65535 之间的数字' }
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120_000) {
    return { status: 'invalid', error: 'LUMINA_CLAMAV_TIMEOUT_MS 必须在 1000 到 120000 之间' }
  }

  return {
    status: 'ok',
    config: {
      host,
      port,
      timeoutMs,
      failClosed: env.LUMINA_CLAMAV_FAIL_CLOSED !== 'false',
    },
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

function parseJson(value: string) {
  try {
    return JSON.parse(value)
  } catch {
    return {}
  }
}
