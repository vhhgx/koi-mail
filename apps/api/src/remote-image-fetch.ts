import type { IncomingMessage } from 'node:http'
import { createApiError } from '../../../server/utils/route-errors.js'
import { openPinnedRequest, parseHttpUrl, resolvePublicHostname } from '../../../server/utils/url-safety.js'

const MAX_REMOTE_IMAGE_BYTES = 5 * 1024 * 1024
const REMOTE_IMAGE_FETCH_TIMEOUT_MS = 8000
const MAX_REMOTE_IMAGE_REDIRECTS = 3
const CODE_PREFIX = 'REMOTE_IMAGE'

export async function fetchRemoteImage(value: string, redirectCount = 0): Promise<{ contentType: string; content: Buffer }> {
  if (redirectCount > MAX_REMOTE_IMAGE_REDIRECTS) {
    throw createApiError(508, 'REMOTE_IMAGE_TOO_MANY_REDIRECTS', 'Too many image redirects')
  }
  const url = parseHttpUrl(value, CODE_PREFIX)
  const addresses = await resolvePublicHostname(url.hostname, CODE_PREFIX)
  const response = await openPinnedRequest(url, addresses[0]!.address, {
    timeoutMs: REMOTE_IMAGE_FETCH_TIMEOUT_MS,
    headers: {
      accept: 'image/avif,image/webp,image/apng,image/png,image/jpeg,image/gif,image/*;q=0.8',
      'user-agent': 'LuminaMailImageProxy/1.0',
    },
  }, CODE_PREFIX)
  const status = response.statusCode ?? 0
  if (status >= 300 && status < 400) {
    const rawLocation = response.headers.location
    const location = Array.isArray(rawLocation) ? rawLocation[0] : rawLocation
    response.resume()
    if (!location) throw createApiError(502, 'REMOTE_IMAGE_REDIRECT_INVALID', 'Image redirect is missing a location')
    return await fetchRemoteImage(new URL(location, url).toString(), redirectCount + 1)
  }
  if (status < 200 || status >= 300) {
    response.resume()
    throw createApiError(502, 'REMOTE_IMAGE_FETCH_FAILED', 'Remote image fetch failed')
  }
  return await readRemoteImageResponse(response)
}

async function readRemoteImageResponse(response: IncomingMessage) {
  const rawContentType = response.headers['content-type']
  const contentType = (Array.isArray(rawContentType) ? rawContentType[0] : rawContentType)?.split(';')[0]?.trim().toLowerCase() || ''
  if (!contentType.startsWith('image/') || contentType === 'image/svg+xml') {
    response.resume()
    throw createApiError(415, 'REMOTE_IMAGE_TYPE_INVALID', 'Remote resource is not a supported image')
  }
  const rawContentLength = response.headers['content-length']
  const contentLength = Number(Array.isArray(rawContentLength) ? rawContentLength[0] : rawContentLength || 0)
  if (contentLength > MAX_REMOTE_IMAGE_BYTES) {
    response.resume()
    throw createApiError(413, 'REMOTE_IMAGE_TOO_LARGE', 'Remote image is too large')
  }
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of response) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buffer.byteLength
    if (total > MAX_REMOTE_IMAGE_BYTES) {
      response.destroy()
      throw createApiError(413, 'REMOTE_IMAGE_TOO_LARGE', 'Remote image is too large')
    }
    chunks.push(buffer)
  }
  if (!total) throw createApiError(502, 'REMOTE_IMAGE_EMPTY', 'Remote image response is empty')
  return { contentType, content: Buffer.concat(chunks) }
}
