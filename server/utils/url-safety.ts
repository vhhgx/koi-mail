import { lookup } from 'node:dns/promises'
import { request as httpRequest, type IncomingMessage } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { isIP, type LookupFunction } from 'node:net'
import { createApiError } from './route-errors.js'

export type OutboundRequestOptions = {
  method?: 'GET' | 'POST'
  headers?: Record<string, string>
  body?: string
  timeoutMs?: number
  maxRedirects?: number
  maxResponseBytes?: number
  codePrefix?: string
  allowPrivateNetwork?: boolean
}

export type OutboundResponse = {
  status: number
  contentType: string
  body: string
  privateTarget: boolean
}

const DEFAULT_TIMEOUT_MS = 8000
const DEFAULT_MAX_REDIRECTS = 3
const DEFAULT_MAX_RESPONSE_BYTES = 1024 * 1024

export function parseHttpUrl(value: string, codePrefix = 'OUTBOUND') {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw createApiError(400, `${codePrefix}_URL_INVALID`, 'URL is invalid')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw createApiError(400, `${codePrefix}_URL_INVALID`, 'URL must use HTTP or HTTPS')
  }
  if (url.username || url.password) {
    throw createApiError(400, `${codePrefix}_URL_INVALID`, 'URL cannot include credentials')
  }
  return url
}

const METADATA_HOSTNAMES = new Set(['metadata.google.internal', 'metadata', 'instance-data'])

/**
 * 取出 IPv6 里内嵌的 IPv4（::ffff:a.b.c.d 映射式与 ::a.b.c.d 兼容式）。
 * 元数据拦截必须覆盖这两种写法，否则管理员开启内网模式时
 * http://[::ffff:169.254.169.254]/ 会被当成普通 IPv6 而绕过。
 */
function embeddedIpv4(address: string): string | null {
  if (isIP(address) !== 6) return null
  const value = parseIpv6(address)
  if (value === null || value === 0n || value === 1n) return null
  const prefix = value >> 32n
  if (prefix !== 0xffffn && prefix !== 0n) return null
  const ipv4 = Number(value & 0xffffffffn)
  return [(ipv4 >>> 24) & 255, (ipv4 >>> 16) & 255, (ipv4 >>> 8) & 255, ipv4 & 255].join('.')
}

function isMetadataAddress(address: string) {
  const mapped = embeddedIpv4(address)
  const candidate = mapped ?? address
  const family = isIP(candidate)
  if (family === 4) {
    return candidate.startsWith('169.254.') || candidate === '100.100.100.200'
  }
  if (family === 6) {
    return candidate.toLowerCase().split('%')[0] === 'fd00:ec2::254'
  }
  return false
}

export async function resolveOutboundHostname(
  rawHostname: string,
  options: { allowPrivateNetwork?: boolean, codePrefix?: string } = {},
) {
  const codePrefix = options.codePrefix ?? 'OUTBOUND'
  const hostname = rawHostname.startsWith('[') && rawHostname.endsWith(']') ? rawHostname.slice(1, -1) : rawHostname
  const normalizedHostname = hostname.toLowerCase()
  if (METADATA_HOSTNAMES.has(normalizedHostname)) {
    throw createApiError(403, `${codePrefix}_HOST_BLOCKED`, 'URL host is not allowed')
  }
  if (!options.allowPrivateNetwork && (normalizedHostname === 'localhost' || normalizedHostname.endsWith('.localhost'))) {
    throw createApiError(403, `${codePrefix}_HOST_BLOCKED`, 'URL host is not allowed')
  }
  const records = isIP(hostname)
    ? [{ address: hostname, family: isIP(hostname) }]
    : await lookup(hostname, { all: true, verbatim: true }).catch(() => {
        throw createApiError(400, `${codePrefix}_HOST_UNRESOLVED`, 'URL host cannot be resolved')
      })
  if (!records.length) {
    throw createApiError(403, `${codePrefix}_HOST_BLOCKED`, 'URL host is not allowed')
  }
  // 云元数据地址在任何模式下都禁止，包括允许内网的管理员场景。
  if (records.some((record) => isMetadataAddress(record.address))) {
    throw createApiError(403, `${codePrefix}_HOST_BLOCKED`, 'URL host is not allowed')
  }
  if (!options.allowPrivateNetwork && records.some((record) => !isPublicIp(record.address))) {
    throw createApiError(403, `${codePrefix}_HOST_BLOCKED`, 'URL host is not allowed')
  }
  return records
}

export async function resolvePublicHostname(rawHostname: string, codePrefix = 'OUTBOUND') {
  return await resolveOutboundHostname(rawHostname, { codePrefix })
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

function pinnedLookupFor(address: string): LookupFunction {
  const family = isIP(address) as 4 | 6
  return (_hostname, options, callback) => {
    if (typeof options === 'object' && options.all) {
      ;(callback as (error: NodeJS.ErrnoException | null, addresses: Array<{ address: string, family: number }>) => void)(null, [{ address, family }])
      return
    }
    ;(callback as (error: NodeJS.ErrnoException | null, resolvedAddress: string, resolvedFamily: number) => void)(null, address, family)
  }
}

export function openPinnedRequest(url: URL, address: string, options: OutboundRequestOptions, codePrefix = 'OUTBOUND') {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  return new Promise<IncomingMessage>((resolveResponse, rejectResponse) => {
    const request = (url.protocol === 'https:' ? httpsRequest : httpRequest)(url, {
      method: options.method ?? 'GET',
      lookup: pinnedLookupFor(address),
      headers: { host: url.host, ...options.headers },
    }, resolveResponse)
    const timeout = setTimeout(() => {
      request.destroy(createApiError(504, `${codePrefix}_TIMEOUT`, 'Outbound request timed out'))
    }, timeoutMs)
    timeout.unref?.()
    request.once('response', (response) => {
      response.once('end', () => clearTimeout(timeout))
      response.once('close', () => clearTimeout(timeout))
    })
    request.once('error', (error) => {
      clearTimeout(timeout)
      rejectResponse(getErrorStatus(error) >= 400
        ? error
        : createApiError(502, `${codePrefix}_FETCH_FAILED`, 'Outbound request failed'))
    })
    request.end(options.body)
  })
}

async function readResponseBody(response: IncomingMessage, maxBytes: number, codePrefix: string) {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of response) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buffer.byteLength
    if (total > maxBytes) {
      response.destroy()
      throw createApiError(413, `${codePrefix}_RESPONSE_TOO_LARGE`, 'Outbound response is too large')
    }
    chunks.push(buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/**
 * 每个跳转都重新做 DNS 解析与私网校验，并把连接钉在已校验的 IP 上，
 * 因此外部 URL 无法用 302 或 DNS rebinding 把请求引向内网。
 */
export async function safeHttpRequest(value: string, options: OutboundRequestOptions = {}): Promise<OutboundResponse> {
  const codePrefix = options.codePrefix ?? 'OUTBOUND'
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS
  const maxBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES
  let url = parseHttpUrl(value, codePrefix)
  const initialOrigin = url.origin

  let method = options.method ?? 'GET'
  let body = options.body
  // 统一小写键，便于跨域时精确剥离凭据头。
  let headers: Record<string, string> = {}
  for (const [key, val] of Object.entries(options.headers ?? {})) headers[key.toLowerCase()] = val

  for (let redirectCount = 0; ; redirectCount += 1) {
    const addresses = await resolveOutboundHostname(url.hostname, {
      allowPrivateNetwork: options.allowPrivateNetwork,
      codePrefix,
    })
    const response = await openPinnedRequest(url, addresses[0]!.address, { ...options, method, body, headers }, codePrefix)
    const status = response.statusCode ?? 0
    if (status >= 300 && status < 400) {
      const rawLocation = response.headers.location
      const location = Array.isArray(rawLocation) ? rawLocation[0] : rawLocation
      response.resume()
      if (!location) throw createApiError(502, `${codePrefix}_REDIRECT_INVALID`, 'Redirect is missing a location')
      if (redirectCount >= maxRedirects) {
        throw createApiError(508, `${codePrefix}_TOO_MANY_REDIRECTS`, 'Too many redirects')
      }
      const nextUrl = parseHttpUrl(new URL(location, url).toString(), codePrefix)
      // 跨域跳转绝不能把 API key / Cookie 带给第三方。
      if (nextUrl.origin !== initialOrigin) {
        delete headers.authorization
        delete headers.cookie
        delete headers['proxy-authorization']
      }
      // 303 一律转 GET；301/302 对 POST 也按浏览器惯例转 GET，避免把请求体重放到跳转目标。
      if (status === 303 || ((status === 301 || status === 302) && method === 'POST')) {
        method = 'GET'
        body = undefined
        delete headers['content-type']
        delete headers['content-length']
      }
      url = nextUrl
      continue
    }
    const rawContentType = response.headers['content-type']
    const contentType = (Array.isArray(rawContentType) ? rawContentType[0] : rawContentType)?.split(';')[0]?.trim().toLowerCase() || ''
    const responseBody = await readResponseBody(response, maxBytes, codePrefix)
    return { status, contentType, body: responseBody, privateTarget: !isPublicIp(addresses[0]!.address) }
  }
}

function getErrorStatus(error: unknown) {
  if (typeof error === 'object' && error) {
    if ('status' in error && typeof error.status === 'number') return error.status
    if ('statusCode' in error && typeof error.statusCode === 'number') return error.statusCode
  }
  return 500
}