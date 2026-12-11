import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { decryptSecret, encryptSecret, getMailSecretFingerprint, isMailSecretConfigured } from '../server/utils/crypto.js'

const ORIGINAL_SECRET = process.env.MAIL_SECRET
const ORIGINAL_NODE_ENV = process.env.NODE_ENV

beforeEach(() => {
  process.env.MAIL_SECRET = 'a-very-long-random-test-secret-value-0123456789'
  process.env.NODE_ENV = 'test'
})

afterEach(() => {
  if (ORIGINAL_SECRET === undefined) delete process.env.MAIL_SECRET
  else process.env.MAIL_SECRET = ORIGINAL_SECRET
  if (ORIGINAL_NODE_ENV === undefined) delete process.env.NODE_ENV
  else process.env.NODE_ENV = ORIGINAL_NODE_ENV
})

describe('encryptSecret / decryptSecret', () => {
  it('round-trips a value', () => {
    const encrypted = encryptSecret('imap-app-password')
    expect(encrypted).not.toContain('imap-app-password')
    expect(decryptSecret(encrypted)).toBe('imap-app-password')
  })

  it('round-trips unicode and empty-ish values', () => {
    expect(decryptSecret(encryptSecret('授权码-🔐'))).toBe('授权码-🔐')
    expect(encryptSecret(null)).toBeNull()
    expect(encryptSecret('')).toBeNull()
    expect(decryptSecret(null)).toBeNull()
  })

  it('produces a different ciphertext each time (random IV)', () => {
    expect(encryptSecret('same')).not.toBe(encryptSecret('same'))
  })

  it('rejects tampered ciphertext with a readable reason', () => {
    const encrypted = encryptSecret('secret')!
    const [iv, tag, body] = encrypted.split(':')
    const flipped = Buffer.from(body!, 'base64')
    flipped[0] ^= 0xff
    const tampered = [iv, tag, flipped.toString('base64')].join(':')
    expect(() => decryptSecret(tampered)).toThrow(/MAIL_SECRET/)
  })

  it('rejects a malformed auth tag', () => {
    const encrypted = encryptSecret('secret')!
    const [iv, , body] = encrypted.split(':')
    expect(() => decryptSecret([iv, 'short', body].join(':'))).toThrow()
  })

  it('fails when MAIL_SECRET changes', () => {
    const encrypted = encryptSecret('secret')
    process.env.MAIL_SECRET = 'a-completely-different-long-random-secret-value'
    expect(() => decryptSecret(encrypted)).toThrow(/MAIL_SECRET/)
  })

  it('passes through legacy plaintext that is not in iv:tag:body form', () => {
    expect(decryptSecret('legacy-plaintext-token')).toBe('legacy-plaintext-token')
  })
})

describe('isMailSecretConfigured', () => {
  it('rejects placeholders and the public development secret', () => {
    for (const value of ['', '   ', 'replace-with-a-long-random-secret', 'lumina-mail-development-secret']) {
      process.env.MAIL_SECRET = value
      expect(isMailSecretConfigured(), JSON.stringify(value)).toBe(false)
    }
  })

  it('rejects short secrets because the key is a bare SHA-256 with no KDF stretching', () => {
    process.env.MAIL_SECRET = 'short-but-not-placeholder'
    expect(isMailSecretConfigured()).toBe(false)
  })

  it('accepts a long random secret', () => {
    expect(isMailSecretConfigured()).toBe(true)
  })
})

describe('getMailSecretFingerprint', () => {
  it('is stable for the same secret and differs across secrets', () => {
    const first = getMailSecretFingerprint()
    expect(getMailSecretFingerprint()).toBe(first)
    process.env.MAIL_SECRET = 'another-long-random-secret-value-for-fingerprint'
    expect(getMailSecretFingerprint()).not.toBe(first)
  })

  it('does not leak the secret itself', () => {
    expect(getMailSecretFingerprint()).not.toContain(process.env.MAIL_SECRET!)
  })

  it('returns null when unset', () => {
    delete process.env.MAIL_SECRET
    expect(getMailSecretFingerprint()).toBeNull()
  })
})