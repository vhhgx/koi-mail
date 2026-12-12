import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

const algorithm = 'aes-256-gcm'
const developmentSecret = 'koi-mail-development-secret'
const MIN_PRODUCTION_SECRET_LENGTH = 32
const placeholderSecrets = new Set([
  '',
  'replace-with-a-long-random-secret',
  developmentSecret,
])

export function isMailSecretConfigured() {
  const secret = process.env.MAIL_SECRET?.trim() || ''
  if (placeholderSecrets.has(secret)) return false
  // 密钥由裸 SHA-256 派生，没有 KDF 拉伸，短口令可被离线暴力破解，
  // 因此生产环境必须要求足够长度。
  return secret.length >= MIN_PRODUCTION_SECRET_LENGTH
}

export function getMailSecretFingerprint(namespace: 'lumina' | 'koi' = 'koi') {
  const secret = process.env.MAIL_SECRET?.trim() || ''
  if (!secret) {
    return null
  }

  return createHash('sha256')
    .update(`${namespace}-mail-secret-fingerprint:v1:${secret}`)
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

  const iv = Buffer.from(ivValue, 'base64')
  const tag = Buffer.from(tagValue, 'base64')
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error('存储的凭据密文格式无效，无法解密')
  }

  try {
    const decipher = createDecipheriv(algorithm, getKey(), iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([
      decipher.update(Buffer.from(encryptedValue, 'base64')),
      decipher.final(),
    ]).toString('utf8')
  } catch {
    // GCM 校验失败几乎总是 MAIL_SECRET 被更换或密文被篡改，
    // 抛出可读原因而不是底层 OpenSSL 错误，便于运维定位。
    throw new Error('凭据解密失败：MAIL_SECRET 与加密时不一致，或密文已损坏')
  }
}
