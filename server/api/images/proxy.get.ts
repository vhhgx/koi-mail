import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { prisma } from '../../utils/prisma'
import { requireEmailPermission } from '../../utils/auth'
import { deserializeRemoteImages } from '../../utils/email-images'
import { getRemoteImageCacheState, recordRemoteImageFailure, storeRemoteImageSuccess } from '../../utils/remote-image-cache'

const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const FETCH_TIMEOUT_MS = 8_000
const MAX_REDIRECTS = 3

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const emailId = singleQueryString(query.emailId, 'emailId')
  const url = singleQueryString(query.url, 'url')

  await requireEmailPermission(event, emailId, 'canRead')

  const email = await prisma.email.findUnique({
    where: { id: emailId },
    select: { remoteImagesJson: true },
  })
  if (!email) {
    throw createError({ statusCode: 404, statusMessage: 'Email not found' })
  }

  const allowed = deserializeRemoteImages(email.remoteImagesJson).some((image) => image.url === url)
  if (!allowed) {
    throw createError({ statusCode: 403, statusMessage: 'Image is not allowed for this email' })
  }

  const cached = await getRemoteImageCacheState(url)
  if (cached.state === 'fresh' || cached.state === 'stale-backoff') {
    setImageHeaders(event, cached.contentType, cached.state === 'fresh' ? 'hit' : 'stale')
    return cached.content
  }
  if (cached.state === 'backoff') {
    throw createError({
      statusCode: 503,
      statusMessage: '远程图片源站暂时不可用，请稍后重试',
      data: { code: 'REMOTE_IMAGE_RETRY_LATER', retryAt: cached.nextRetryAt.toISOString() },
    })
  }

  try {
    const { contentType, content } = await readImageResponse(await fetchImage(url))
    await storeRemoteImageSuccess(url, contentType, content)
    setImageHeaders(event, contentType, 'miss')
    return content
  } catch (error) {
    await recordRemoteImageFailure(url, error).catch(() => undefined)
    if (cached.state === 'stale') {
      setImageHeaders(event, cached.contentType, 'stale')
      return cached.content
    }
    throw error
  }
})

async function readImageResponse(response: Response) {
  const contentType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() || ''
  if (!contentType.startsWith('image/')) throw createError({ statusCode: 415, statusMessage: 'Remote resource is not an image' })
  const contentLength = Number(response.headers.get('content-length') || 0)
  if (contentLength > MAX_IMAGE_BYTES) throw createError({ statusCode: 413, statusMessage: 'Remote image is too large' })
  const reader = response.body?.getReader()
  if (!reader) throw createError({ statusCode: 502, statusMessage: 'Remote image response is empty' })
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (!value) continue
    total += value.byteLength
    if (total > MAX_IMAGE_BYTES) throw createError({ statusCode: 413, statusMessage: 'Remote image is too large' })
    chunks.push(value)
  }
  return { contentType, content: Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))) }
}

function setImageHeaders(event: Parameters<typeof setHeader>[0], contentType: string, cache: 'hit' | 'miss' | 'stale') {
  setHeader(event, 'content-type', contentType)
  setHeader(event, 'cache-control', 'private, max-age=3600')
  setHeader(event, 'x-content-type-options', 'nosniff')
  setHeader(event, 'x-lumina-image-cache', cache)
}

async function fetchImage(value: string, redirectCount = 0): Promise<Response> {
  if (redirectCount > MAX_REDIRECTS) {
    throw createError({ statusCode: 508, statusMessage: 'Too many image redirects' })
  }

  const url = parseHttpUrl(value)
  await assertPublicHostname(url.hostname)

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: 'manual',
      headers: {
        accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
        'user-agent': 'LuminaMailImageProxy/1.0',
      },
    })

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      if (!location) {
        throw createError({ statusCode: 502, statusMessage: 'Image redirect is missing a location' })
      }

      return await fetchImage(new URL(location, url).toString(), redirectCount + 1)
    }

    if (!response.ok) {
      throw createError({ statusCode: 502, statusMessage: 'Remote image fetch failed' })
    }

    return response
  } finally {
    clearTimeout(timeout)
  }
}

function parseHttpUrl(value: string) {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Image URL is invalid' })
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw createError({ statusCode: 400, statusMessage: 'Image URL must use HTTP or HTTPS' })
  }

  if (url.username || url.password) {
    throw createError({ statusCode: 400, statusMessage: 'Image URL cannot include credentials' })
  }

  return url
}

async function assertPublicHostname(hostname: string) {
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    throw createError({ statusCode: 403, statusMessage: 'Image URL host is not allowed' })
  }

  const records = isIP(hostname)
    ? [{ address: hostname }]
    : await lookup(hostname, { all: true, verbatim: true }).catch(() => {
        throw createError({ statusCode: 400, statusMessage: 'Image URL host cannot be resolved' })
      })

  if (!records.length || records.some((record) => !isPublicIp(record.address))) {
    throw createError({ statusCode: 403, statusMessage: 'Image URL host is not allowed' })
  }
}

function isPublicIp(address: string) {
  if (isPrivateIpv4(address) || isPrivateIpv6(address)) {
    return false
  }

  return Boolean(isIP(address))
}

function isPrivateIpv4(address: string) {
  if (isIP(address) !== 4) {
    return false
  }

  const [a, b] = address.split('.').map(Number)
  return a === 10
    || a === 127
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || a === 0
}

function isPrivateIpv6(address: string) {
  if (isIP(address) !== 6) {
    return false
  }

  const normalized = address.toLowerCase()
  return normalized === '::1'
    || normalized === '::'
    || normalized.startsWith('fc')
    || normalized.startsWith('fd')
    || normalized.startsWith('fe80:')
}

function singleQueryString(value: unknown, field: string) {
  if (Array.isArray(value)) {
    throw createError({ statusCode: 400, statusMessage: `${field} must be provided once` })
  }

  if (typeof value !== 'string' || !value.trim()) {
    throw createError({ statusCode: 400, statusMessage: `${field} is required` })
  }

  return value.trim()
}
