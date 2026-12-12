import { prisma } from './prisma.js'
import { getCachedSystemSettings, type SystemSettings } from './system-settings.js'
import { deleteAttachmentFile } from './attachments.js'

type CleanupOptions = {
  dryRun?: boolean
  now?: Date
  settings?: SystemSettings
}

type CleanupSection = {
  enabled: boolean
  cutoff: Date | null
  count: number
  bytes: number
}

export type AttachmentRetentionCleanupResult = {
  dryRun: boolean
  orphanDraftAttachments: CleanupSection
  oversizedIncomingContent: CleanupSection
  totalBytesFreed: number
}

export async function runAttachmentRetentionCleanup(options: CleanupOptions = {}): Promise<AttachmentRetentionCleanupResult> {
  const settings = options.settings ?? getCachedSystemSettings()
  const now = options.now ?? new Date()
  const dryRun = options.dryRun === true

  const orphanDraftAttachments = await cleanupOrphanDraftAttachments(settings, now, dryRun)
  const oversizedIncomingContent = await cleanupOversizedIncomingContent(settings, now, dryRun)

  return {
    dryRun,
    orphanDraftAttachments,
    oversizedIncomingContent,
    totalBytesFreed: dryRun ? 0 : orphanDraftAttachments.bytes + oversizedIncomingContent.bytes,
  }
}

async function cleanupOrphanDraftAttachments(settings: SystemSettings, now: Date, dryRun: boolean): Promise<CleanupSection> {
  if (settings.orphanDraftAttachmentTtlDays <= 0) {
    return disabledSection()
  }

  const cutoff = daysAgo(now, settings.orphanDraftAttachmentTtlDays)
  const where = {
    source: 'draft',
    draftMessageId: null,
    createdAt: { lt: cutoff },
  }
  const [count, bytesAggregate] = await Promise.all([
    prisma.mailAttachment.count({ where }),
    prisma.mailAttachment.aggregate({
      where: { ...where, content: { not: null } },
      _sum: { size: true },
    }),
  ])
  const bytes = bytesAggregate._sum.size ?? 0

  if (!dryRun && count > 0) {
    await prisma.mailAttachment.deleteMany({ where })
  }

  return { enabled: true, cutoff, count, bytes }
}

async function cleanupOversizedIncomingContent(settings: SystemSettings, now: Date, dryRun: boolean): Promise<CleanupSection> {
  if (settings.oversizedAttachmentContentTtlDays <= 0) {
    return disabledSection()
  }

  const cutoff = daysAgo(now, settings.oversizedAttachmentContentTtlDays)
  const where = {
    source: 'incoming',
    OR: [{ content: { not: null } }, { contentPath: { not: null } }],
    size: { gt: settings.maxAttachmentDownloadBytes },
    createdAt: { lt: cutoff },
  }
  let count = 0
  let bytes = 0
  let cursor = ''
  for (;;) {
    const page = await prisma.mailAttachment.findMany({
      where: { ...where, id: { gt: cursor } }, orderBy: { id: 'asc' }, take: 100,
      select: { id: true, contentPath: true, size: true },
    })
    if (!page.length) break
    for (const item of page) {
      cursor = item.id
      if (!dryRun) {
        // On an IO failure retain the path for the next cleanup run.
        if (item.contentPath) await deleteAttachmentFile(item.contentPath)
        const changed = await prisma.mailAttachment.updateMany({
          where: { ...where, id: item.id, contentPath: item.contentPath },
          data: { content: null, contentPath: null },
        })
        if (!changed.count) continue
      }
      count++
      bytes += item.size
    }
  }

  return { enabled: true, cutoff, count, bytes }
}

function disabledSection(): CleanupSection {
  return {
    enabled: false,
    cutoff: null,
    count: 0,
    bytes: 0,
  }
}

function daysAgo(now: Date, days: number) {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
}
