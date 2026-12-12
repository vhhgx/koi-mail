import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'

export const MIN_PASSWORD_LENGTH = 12

function scrypt(password: string, salt: string, keylen: number, options: { N: number, r: number, p: number, maxmem: number }) {
  return new Promise<Buffer>((resolve, reject) => {
    scryptCallback(password, salt, keylen, options, (error, derivedKey) => {
      if (error) reject(error)
      else resolve(derivedKey)
    })
  })
}

// OWASP 建议 scrypt N=2^17；旧哈希是 3 段格式（Node 默认 N=2^14），验证时按段数回退。
const SCRYPT_COST = 2 ** 17

const SCRYPT_OPTIONS = { N: SCRYPT_COST, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('base64url')
  const derived = await scrypt(password, salt, 64, SCRYPT_OPTIONS) as Buffer
  return `scrypt$${SCRYPT_COST}$${salt}$${derived.toString('base64url')}`
}

export async function verifyPassword(password: string, hash: string) {
  const parts = hash.split('$')
  if (parts[0] !== 'scrypt') return false

  const cost = parts.length === 4 ? Number(parts[1]) : 2 ** 14
  const salt = parts.length === 4 ? parts[2] : parts[1]
  const stored = parts.length === 4 ? parts[3] : parts[2]
  if (!salt || !stored || !Number.isFinite(cost) || cost < 2 || cost > 2 ** 20) return false

  const derived = await scrypt(password, salt, 64, {
    N: cost, r: 8, p: 1, maxmem: 256 * 1024 * 1024,
  }) as Buffer
  const storedBuffer = Buffer.from(stored, 'base64url')
  return storedBuffer.length === derived.length && timingSafeEqual(storedBuffer, derived)
}
