import { createHash } from 'node:crypto'
import { prisma } from './prisma.js'

const CACHE_TTL_MS = 60 * 60 * 1000
const STALE_TTL_MS = 7 * 24 * 60 * 60 * 1000

export async function getRemoteImageCacheState(url: string) {
  const record = await prisma.remoteImageCache.findUnique({ where: { urlHash: hashUrl(url) } })
  if (!record) return { state: 'miss' as const }

  const now = Date.now()
  const content = record.content ? Buffer.from(record.content) : null
  const hasFreshContent = content && record.contentType && record.expiresAt && record.expiresAt.getTime() > now
  if (hasFreshContent) {
    return { state: 'fresh' as const, content, contentType: record.contentType as string }
  }
  const hasStaleContent = content && record.contentType && record.fetchedAt && now - record.fetchedAt.getTime() <= STALE_TTL_MS
  if (record.nextRetryAt && record.nextRetryAt.getTime() > now) {
    return {
      state: hasStaleContent ? 'stale-backoff' as const : 'backoff' as const,
      ...(hasStaleContent ? { content, contentType: record.contentType as string } : {}),
      nextRetryAt: record.nextRetryAt,
      errorSummary: record.errorSummary,
    }
  }
  return {
    state: hasStaleContent ? 'stale' as const : 'miss' as const,
    ...(hasStaleContent ? { content, contentType: record.contentType as string } : {}),
  }
}

export async function storeRemoteImageSuccess(url: string, contentType: string, content: Buffer) {
  const now = new Date()
  return await prisma.remoteImageCache.upsert({
    where: { urlHash: hashUrl(url) },
    create: {
      urlHash: hashUrl(url),
      url,
      content: Uint8Array.from(content),
      contentType,
      status: 'ready',
      fetchedAt: now,
      expiresAt: new Date(now.getTime() + CACHE_TTL_MS),
    },
    update: {
      url,
      content: Uint8Array.from(content),
      contentType,
      status: 'ready',
      errorSummary: null,
      failureCount: 0,
      fetchedAt: now,
      expiresAt: new Date(now.getTime() + CACHE_TTL_MS),
      nextRetryAt: null,
    },
  })
}

export async function recordRemoteImageFailure(url: string, error: unknown) {
  const existing = await prisma.remoteImageCache.findUnique({
    where: { urlHash: hashUrl(url) },
    select: { failureCount: true },
  })
  const failureCount = Math.min((existing?.failureCount ?? 0) + 1, 10)
  const retryDelayMs = Math.min(60 * 60 * 1000, 30_000 * 2 ** (failureCount - 1))
  const errorSummary = error instanceof Error ? error.message.slice(0, 1000) : 'Remote image fetch failed'
  return await prisma.remoteImageCache.upsert({
    where: { urlHash: hashUrl(url) },
    create: {
      urlHash: hashUrl(url),
      url,
      status: 'failed',
      errorSummary,
      failureCount,
      nextRetryAt: new Date(Date.now() + retryDelayMs),
    },
    update: {
      status: 'failed',
      errorSummary,
      failureCount,
      nextRetryAt: new Date(Date.now() + retryDelayMs),
    },
  })
}

function hashUrl(url: string) {
  return createHash('sha256').update(url).digest('hex')
}
