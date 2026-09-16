import { createHash } from 'node:crypto'
import { prisma } from './prisma.js'
import { createApiError } from './route-errors.js'

const WINDOW_MS = 15 * 60 * 1000
const MAX_FAILURES = 5

export type LoginRateLimitRequest = {
  email: string
  ip?: string | null
}

export async function assertLoginAllowedForRequest(input: LoginRateLimitRequest) {
  const since = new Date(Date.now() - WINDOW_MS)
  const emailHash = hashIdentifier(normalizeEmail(input.email))
  const ipHash = input.ip ? hashIdentifier(input.ip) : null

  const [emailFailures, ipFailures] = await Promise.all([
    prisma.loginAttempt.count({
      where: {
        emailHash,
        status: 'failure',
        createdAt: { gte: since },
      },
    }),
    ipHash
      ? prisma.loginAttempt.count({
          where: {
            ipHash,
            status: 'failure',
            createdAt: { gte: since },
          },
        })
      : Promise.resolve(0),
  ])

  if (emailFailures >= MAX_FAILURES || ipFailures >= MAX_FAILURES * 2) {
    await recordLoginAttemptForRequest(input, 'locked', 'too-many-failures')
    throw createApiError(429, 'LOGIN_RATE_LIMITED', '登录尝试过多，请稍后再试')
  }
}

export async function recordLoginAttemptForRequest(
  input: LoginRateLimitRequest,
  status: 'success' | 'failure' | 'locked',
  failureReason?: string,
) {
  const normalizedEmail = normalizeEmail(input.email)

  await prisma.loginAttempt.create({
    data: {
      email: normalizedEmail.slice(0, 255),
      emailHash: hashIdentifier(normalizedEmail),
      ip: input.ip ?? null,
      ipHash: input.ip ? hashIdentifier(input.ip) : null,
      status,
      failureReason: failureReason ?? null,
    },
  }).catch(() => undefined)
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase()
}

function hashIdentifier(value: string) {
  return createHash('sha256').update(value).digest('hex')
}
