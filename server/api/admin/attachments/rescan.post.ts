import { auditSuccess } from '../../../utils/audit'
import { requireAdmin } from '../../../utils/auth'
import { inspectAttachmentPreview, scanAttachmentContent } from '../../../utils/attachments'
import { prisma } from '../../../utils/prisma'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const body = await readBody(event).catch(() => ({}))
  const input = normalizeAdminAttachmentRescanPayload(body && typeof body === 'object' ? body as Record<string, unknown> : {})
  const result = await runAdminAttachmentRescan(input)

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.attachments.rescan',
    targetType: 'mailAttachment',
    metadata: {
      ...input,
      scanned: result.scanned,
      failed: result.failed,
      skipped: result.skipped,
    },
  })

  return { result }
})

function normalizeAdminAttachmentRescanPayload(body: Record<string, unknown>) {
  const ids = Array.isArray(body.ids)
    ? body.ids.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim()).slice(0, 100)
    : []
  const allowedStatuses = new Set(['pending', 'skipped', 'infected', 'clean'])
  const statuses = Array.isArray(body.statuses)
    ? body.statuses.filter((item): item is string => typeof item === 'string' && allowedStatuses.has(item)).slice(0, 4)
    : []
  const limitValue = Number(body.limit)
  const limit = Number.isFinite(limitValue) ? Math.min(Math.max(Math.trunc(limitValue), 1), 200) : 50

  if (!ids.length && !statuses.length) {
    return { ids, statuses: ['pending', 'skipped'], limit }
  }

  return { ids, statuses, limit }
}

async function runAdminAttachmentRescan(input: { ids: string[], statuses: string[], limit: number }) {
  const attachments = await prisma.mailAttachment.findMany({
    where: {
      ...(input.ids.length ? { id: { in: input.ids } } : {}),
      ...(!input.ids.length && input.statuses.length ? { scanStatus: { in: input.statuses } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: input.ids.length ? input.ids.length : input.limit,
    select: {
      id: true,
      filename: true,
      contentType: true,
      content: true,
      scanStatus: true,
    },
  })
  const found = new Set(attachments.map((attachment) => attachment.id))
  const results: Array<Record<string, unknown>> = []
  let scanned = 0
  let failed = 0
  let skipped = 0

  for (const missingId of input.ids.filter((id) => !found.has(id))) {
    skipped += 1
    results.push({ id: missingId, status: 'skipped', error: '附件不存在' })
  }

  for (const attachment of attachments) {
    try {
      const content = attachment.content ? Buffer.from(attachment.content) : null
      const scan = await scanAttachmentContent(attachment.filename, attachment.contentType, content)
      const preview = inspectAttachmentPreview(attachment.filename, attachment.contentType, content)
      const updated = await prisma.mailAttachment.update({
        where: { id: attachment.id },
        data: { ...scan, ...preview },
      })
      scanned += 1
      results.push({
        id: attachment.id,
        filename: attachment.filename,
        previousScanStatus: attachment.scanStatus,
        scanStatus: updated.scanStatus,
        scanVerdict: updated.scanVerdict,
        scanDetail: updated.scanDetail,
        scannedAt: updated.scannedAt,
      })
    } catch (error) {
      failed += 1
      results.push({
        id: attachment.id,
        filename: attachment.filename,
        status: 'failed',
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  return {
    scanned,
    failed,
    skipped,
    matched: attachments.length,
    results,
  }
}
