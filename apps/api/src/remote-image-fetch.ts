import { lookup } from 'node:dns/promises'
import { request as httpRequest, type IncomingMessage } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { isIP, type LookupFunction } from 'node:net'
import { createApiError } from '../../../server/utils/route-errors.js'

const MAX_REMOTE_IMAGE_BYTES = 5 * 1024 * 1024
const REMOTE_IMAGE_FETCH_TIMEOUT_MS = 8000
const MAX_REMOTE_IMAGE_REDIRECTS = 3

export async function fetchRemoteImage(value: string, redirectCount = 0): Promise<{ contentType: string; content: Buffer }> {
  if (redirectCount > MAX_REMOTE_IMAGE_REDIRECTS) {
    throw createApiError(508, 'REMOTE_IMAGE_TOO_MANY_REDIRECTS', 'Too many image redirects')
  }
  const url = parseHttpUrl(value)
  const addresses = await resolvePublicHostname(url.hostname)
  const response = await requestPinnedRemoteImage(url, addresses[0]!.address)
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

async function requestPinnedRemoteImage(url: URL, address: string) {
  const family = isIP(address) as 4 | 6
  const pinnedLookup: LookupFunction = (_hostname, options, callback) => {
    if (typeof options === 'object' && options.all) {
      ;(callback as (error: NodeJS.ErrnoException | null, addresses: Array<{ address: string, family: number }>) => void)(null, [{ address, family }])
      return
    }

    ;(callback as (error: NodeJS.ErrnoException | null, resolvedAddress: string, resolvedFamily: number) => void)(null, address, family)
  }

  return await new Promise<IncomingMessage>((resolveResponse, rejectResponse) => {
    const request = (url.protocol === 'https:' ? httpsRequest : httpRequest)(url, {
      lookup: pinnedLookup,
      headers: {
        accept: 'image/avif,image/webp,image/apng,image/png,image/jpeg,image/gif,image/*;q=0.8',
        host: url.host,
        'user-agent': 'LuminaMailImageProxy/1.0',
      },
    }, resolveResponse)
    const timeout = setTimeout(() => {
      request.destroy(createApiError(504, 'REMOTE_IMAGE_TIMEOUT', 'Remote image fetch timed out'))
    }, REMOTE_IMAGE_FETCH_TIMEOUT_MS)
    timeout.unref?.()
    request.once('response', (response) => {
      response.once('end', () => clearTimeout(timeout))
      response.once('close', () => clearTimeout(timeout))
    })
    request.once('error', (error) => {
      clearTimeout(timeout)
      rejectResponse(getErrorStatus(error) >= 400
        ? error
        : createApiError(502, 'REMOTE_IMAGE_FETCH_FAILED', 'Remote image fetch failed'))
    })
    request.end()
  })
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

export function parseHttpUrl(value: string) {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw createApiError(400, 'REMOTE_IMAGE_URL_INVALID', 'Image URL is invalid')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw createApiError(400, 'REMOTE_IMAGE_URL_INVALID', 'Image URL must use HTTP or HTTPS')
  }
  if (url.username || url.password) {
    throw createApiError(400, 'REMOTE_IMAGE_URL_INVALID', 'Image URL cannot include credentials')
  }
  return url
}

export async function resolvePublicHostname(rawHostname: string) {
  const hostname = rawHostname.startsWith('[') && rawHostname.endsWith(']') ? rawHostname.slice(1, -1) : rawHostname
  const normalizedHostname = hostname.toLowerCase()
  if (normalizedHostname === 'localhost' || normalizedHostname.endsWith('.localhost')) {
    throw createApiError(403, 'REMOTE_IMAGE_HOST_BLOCKED', 'Image URL host is not allowed')
  }
  const records = isIP(hostname)
    ? [{ address: hostname, family: isIP(hostname) }]
    : await lookup(hostname, { all: true, verbatim: true }).catch(() => {
        throw createApiError(400, 'REMOTE_IMAGE_HOST_UNRESOLVED', 'Image URL host cannot be resolved')
      })
  if (!records.length || records.some((record) => !isPublicIp(record.address))) {
    throw createApiError(403, 'REMOTE_IMAGE_HOST_BLOCKED', 'Image URL host is not allowed')
  }
  return records
}

export function isPublicIp(address: string) {
  if (isPrivateIpv4(address) || isPrivateIpv6(address)) return false
  return Boolean(isIP(address))
}

export function isPrivateIpv4(address: string) {
  if (isIP(address) !== 4) return false
  const [a, b, c] = address.split('.').map(Number)
  return a === 0 || a === 10 || a === 127
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 0 && (c === 0 || c === 2))
    || (a === 192 && b === 168)
    || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100)))
    || (a === 203 && b === 0 && c === 113)
    || a >= 224
}

export function isPrivateIpv6(address: string) {
  if (isIP(address) !== 6) return false
  const value = parseIpv6(address)
  if (value === null || value === 0n || value === 1n) return true
  if (isIpv6InRange(value, 'fc00::', 7) || isIpv6InRange(value, 'fe80::', 10)) return true
  if (isIpv6InRange(value, 'ff00::', 8) || isIpv6InRange(value, '2001:db8::', 32)) return true
  if (isIpv6InRange(value, '64:ff9b::', 96) || isIpv6InRange(value, '64:ff9b:1::', 48)) return true
  if (isIpv6InRange(value, '2001::', 32) || isIpv6InRange(value, '2002::', 16)) return true

  const mappedPrefix = value >> 32n
  if (mappedPrefix === 0xffffn) {
    const ipv4 = Number(value & 0xffffffffn)
    return isPrivateIpv4([(ipv4 >>> 24) & 255, (ipv4 >>> 16) & 255, (ipv4 >>> 8) & 255, ipv4 & 255].join('.'))
  }
  return mappedPrefix === 0n
}

function isIpv6InRange(value: bigint, start: string, prefixLength: number) {
  const startValue = parseIpv6(start)
  if (startValue === null) return false
  const shift = BigInt(128 - prefixLength)
  return value >> shift === startValue >> shift
}

export function parseIpv6(address: string) {
  const normalized = address.toLowerCase().split('%')[0]!
  const halves = normalized.split('::')
  if (halves.length > 2) return null
  const left = parseIpv6Segments(halves[0] || '')
  const right = parseIpv6Segments(halves[1] || '')
  if (!left || !right) return null
  const missing = 8 - left.length - right.length
  if ((halves.length === 1 && missing !== 0) || missing < 0) return null
  const segments = halves.length === 2 ? [...left, ...Array.from({ length: missing }, () => 0), ...right] : left
  if (segments.length !== 8) return null
  return segments.reduce((result, segment) => (result << 16n) | BigInt(segment), 0n)
}

function parseIpv6Segments(value: string): number[] | null {
  if (!value) return []
  const parts = value.split(':')
  const last = parts.at(-1)
  if (last?.includes('.')) {
    if (isIP(last) !== 4) return null
    const octets = last.split('.').map(Number)
    parts.splice(parts.length - 1, 1, ((octets[0]! << 8) | octets[1]!).toString(16), ((octets[2]! << 8) | octets[3]!).toString(16))
  }
  if (parts.some((part) => !/^[0-9a-f]{1,4}$/.test(part))) return null
  return parts.map((part) => Number.parseInt(part, 16))
}

function getErrorStatus(error: unknown) {
  if (typeof error === 'object' && error) {
    if ('status' in error && typeof error.status === 'number') return error.status
    if ('statusCode' in error && typeof error.statusCode === 'number') return error.statusCode
  }
  return 500
}
