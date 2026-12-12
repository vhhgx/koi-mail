import { getMailSecretFingerprint, isMailSecretConfigured } from './crypto.js'
import { prisma } from './prisma.js'

const MAIL_SECRET_FINGERPRINT_KEY = '__internal.mailSecretFingerprint'

export async function assertMailSecretConsistency() {
  const encryptedCredentialCount = await countEncryptedCredentials()
  if (!encryptedCredentialCount) {
    return {
      status: 'skipped' as const,
      reason: 'no-encrypted-credentials',
    }
  }

  if (!isMailSecretConfigured()) {
    const message = 'MAIL_SECRET is not configured but encrypted mailbox credentials exist'
    console.warn(`[mail-secret] ${message}`)
    await auditSecretCheck('warning', message, encryptedCredentialCount)
    return {
      status: 'warning' as const,
      reason: 'placeholder-secret-with-encrypted-credentials',
    }
  }

  const fingerprint = getMailSecretFingerprint()
  if (!fingerprint) {
    return {
      status: 'skipped' as const,
      reason: 'missing-fingerprint',
    }
  }

  const existing = await prisma.systemSetting.findUnique({
    where: { key: MAIL_SECRET_FINGERPRINT_KEY },
  })

  if (!existing) {
    await prisma.systemSetting.create({
      data: {
        key: MAIL_SECRET_FINGERPRINT_KEY,
        value: fingerprint,
      },
    })
    await auditSecretCheck('recorded', 'MAIL_SECRET fingerprint recorded', encryptedCredentialCount)
    return {
      status: 'recorded' as const,
      encryptedCredentialCount,
    }
  }

  // The old branded fingerprint used the same underlying encryption key.
  if (existing.value === getMailSecretFingerprint('lumina')) {
    await prisma.systemSetting.updateMany({
      where: { key: MAIL_SECRET_FINGERPRINT_KEY, value: existing.value },
      data: { value: fingerprint },
    })
    await auditSecretCheck('migrated', 'Legacy fingerprint migrated', encryptedCredentialCount)
    return { status: 'ok' as const, encryptedCredentialCount }
  }

  if (existing.value !== fingerprint) {
    const message = 'MAIL_SECRET fingerprint mismatch; encrypted mailbox credentials may be unreadable'
    await auditSecretCheck('mismatch', message, encryptedCredentialCount)
    if (process.env.NODE_ENV === 'production') {
      throw new Error(message)
    }
    console.warn(`[mail-secret] ${message}`)
    return {
      status: 'mismatch' as const,
      encryptedCredentialCount,
    }
  }

  return {
    status: 'ok' as const,
    encryptedCredentialCount,
  }
}

async function countEncryptedCredentials() {
  return await prisma.account.count({
    where: {
      OR: [
        { password: { contains: ':' } },
        { oauthAccessToken: { contains: ':' } },
        { oauthRefreshToken: { contains: ':' } },
      ],
    },
  })
}

async function auditSecretCheck(status: string, message: string, encryptedCredentialCount: number) {
  await prisma.auditLog.create({
    data: {
      actorType: 'system',
      action: 'system.mailSecret.check',
      targetType: 'systemSetting',
      status: status === 'mismatch' ? 'failure' : 'success',
      errorSummary: status === 'mismatch' ? message : null,
      metadataJson: JSON.stringify({
        status,
        encryptedCredentialCount,
      }),
    },
  }).catch(() => undefined)
}
