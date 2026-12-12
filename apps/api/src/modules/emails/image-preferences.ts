import { createHttpError } from '../../shared/errors.js'
import { parseJsonArray } from '../../shared/request.js'

export function buildRemoteImagePreferenceKey(scope: 'sender' | 'account', value: string) {
  return `${scope}:${value.trim().toLowerCase()}`
}

export function normalizeRemoteImageScope(value: unknown): 'sender' | 'account' {
  if (value === 'sender' || value === 'account') return value
  throw createHttpError(400, 'scope must be sender or account', 'REMOTE_IMAGE_SCOPE_INVALID')
}

export function deserializeRemoteImages(value: string | null | undefined) {
  return parseJsonArray(value).filter((item): item is { url: string } => (
    Boolean(item && typeof item === 'object' && typeof (item as { url?: unknown }).url === 'string')
  ))
}
