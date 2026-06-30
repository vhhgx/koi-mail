import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

const algorithm = 'aes-256-gcm'
const developmentSecret = 'lumina-mail-development-secret'
const placeholderSecrets = new Set([
  '',
  'replace-with-a-long-random-secret',
  developmentSecret,
])

export function isMailSecretConfigured() {
  const secret = process.env.MAIL_SECRET?.trim() || ''
  return !placeholderSecrets.has(secret)
}

export function getMailSecretFingerprint() {
  const secret = process.env.MAIL_SECRET?.trim() || ''
  if (!secret) {
    return null
  }

  return createHash('sha256')
    .update(`lumina-mail-secret-fingerprint:v1:${secret}`)
    .digest('hex')
}

function getKey() {
  const secret = process.env.MAIL_SECRET?.trim() || developmentSecret
  if (process.env.NODE_ENV === 'production' && !isMailSecretConfigured()) {
    throw new Error('MAIL_SECRET must be configured to a long random value in production')
  }

  return createHash('sha256').update(secret).digest()
}

export function encryptSecret(value: string | null | undefined) {
  if (!value) {
    return null
  }

  const iv = randomBytes(12)
  const cipher = createCipheriv(algorithm, getKey(), iv)
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()

  return [iv.toString('base64'), tag.toString('base64'), encrypted.toString('base64')].join(':')
}

export function decryptSecret(value: string | null | undefined) {
  if (!value) {
    return null
  }

  const [ivValue, tagValue, encryptedValue] = value.split(':')
  if (!ivValue || !tagValue || !encryptedValue) {
    return value
  }

  const decipher = createDecipheriv(algorithm, getKey(), Buffer.from(ivValue, 'base64'))
  decipher.setAuthTag(Buffer.from(tagValue, 'base64'))

  return Buffer.concat([
    decipher.update(Buffer.from(encryptedValue, 'base64')),
    decipher.final(),
  ]).toString('utf8')
}
