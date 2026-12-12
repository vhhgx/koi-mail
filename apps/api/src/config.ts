import { isMailSecretConfigured } from '../../../server/utils/crypto.js'
import { resolve } from 'node:path'

export const port = Number(process.env.PORT ?? process.env.API_PORT ?? 3000)

export const host = process.env.HOST ?? '0.0.0.0'

export const webRoot = resolve(process.cwd(), process.env.WEB_DIST_DIR ?? 'apps/web/dist')

export function assertRuntimeConfiguration() {
  if (process.env.NODE_ENV !== 'production') return
  if (!isMailSecretConfigured()) {
    throw new Error('MAIL_SECRET must be configured to a long random value in production')
  }
  const configuredBaseUrl = process.env.APP_BASE_URL?.trim()
  if (!configuredBaseUrl) {
    throw new Error('APP_BASE_URL must be configured in production')
  }
  try {
    const url = new URL(configuredBaseUrl)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('unsupported protocol')
  } catch {
    throw new Error('APP_BASE_URL must be a valid HTTP or HTTPS URL')
  }
}
