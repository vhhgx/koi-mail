import type { Attachment } from 'mailparser'

const IMG_TAG_PATTERN = /<img\b[^>]*>/gi
const ATTRIBUTE_PATTERN = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g
const MAX_REMOTE_IMAGES = 50
const MAX_CID_IMAGES = 30
const MAX_INLINE_CID_IMAGE_BYTES = 750_000

export type RemoteImageInfo = {
  url: string
}

export type CidImageInfo = {
  cid: string
  contentType: string
  size: number
  dataUrl?: string
}

export function extractRemoteImages(html: string | null | undefined) {
  if (!html) {
    return []
  }

  const urls: string[] = []
  for (const tag of html.matchAll(IMG_TAG_PATTERN)) {
    const src = getAttribute(tag[0], 'src')?.trim()
    if (!src || !isRemoteImageUrl(src) || urls.includes(src)) {
      continue
    }

    urls.push(src)
    if (urls.length >= MAX_REMOTE_IMAGES) {
      break
    }
  }

  return urls.map((url) => ({ url }))
}

export function extractCidImages(attachments: Attachment[]) {
  return attachments
    .filter((attachment) => attachment.cid && attachment.contentType?.toLowerCase().startsWith('image/'))
    .slice(0, MAX_CID_IMAGES)
    .map((attachment) => {
      const content = Buffer.isBuffer(attachment.content) ? attachment.content : Buffer.from(attachment.content || '')
      const image: CidImageInfo = {
        cid: normalizeCid(attachment.cid || ''),
        contentType: attachment.contentType || 'application/octet-stream',
        size: typeof attachment.size === 'number' ? attachment.size : content.length,
      }

      if (content.length && content.length <= MAX_INLINE_CID_IMAGE_BYTES) {
        image.dataUrl = `data:${image.contentType};base64,${content.toString('base64')}`
      }

      return image
    })
    .filter((image) => image.cid)
}

export function deserializeRemoteImages(value: string | null | undefined): RemoteImageInfo[] {
  return parseJsonArray(value).filter(isRemoteImageInfo)
}

export function deserializeCidImages(value: string | null | undefined): CidImageInfo[] {
  return parseJsonArray(value).filter(isCidImageInfo)
}

export function normalizeCid(value: string) {
  return value.trim().replace(/^<|>$/g, '').toLowerCase()
}

function getAttribute(tag: string, name: string) {
  ATTRIBUTE_PATTERN.lastIndex = 0
  for (const match of tag.matchAll(ATTRIBUTE_PATTERN)) {
    if (match[1]?.toLowerCase() === name.toLowerCase()) {
      return match[3] ?? match[4] ?? match[5] ?? ''
    }
  }

  return null
}

function isRemoteImageUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

function parseJsonArray(value: string | null | undefined): unknown[] {
  if (!value) {
    return []
  }

  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function isRemoteImageInfo(value: unknown): value is RemoteImageInfo {
  return Boolean(value && typeof value === 'object' && typeof (value as RemoteImageInfo).url === 'string')
}

function isCidImageInfo(value: unknown): value is CidImageInfo {
  const image = value as CidImageInfo
  return Boolean(value && typeof value === 'object' && typeof image.cid === 'string' && typeof image.contentType === 'string')
}
