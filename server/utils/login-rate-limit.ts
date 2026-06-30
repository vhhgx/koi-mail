import { createHash } from 'node:crypto'
import type { H3Event } from 'h3'
import { prisma } from './prisma'

const WINDOW_MS = 15 * 60 * 1000
const MAX_FAILURES = 5

export async function assertLoginAllowed(event: H3Event, email: string) {
  const since = new Date(Date.now() - WINDOW_MS)
  const emailHash = hashIdentifier(normalizeEmail(email))
  const ip = getRequestIp(event)
  const ipHash = ip ? hashIdentifier(ip) : null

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
    await recordLoginAttempt(event, email, 'locked', 'too-many-failures')
    throw createError({ statusCode: 429, statusMessage: '登录尝试过多，请稍后再试' })
  }
}

export async function recordLoginAttempt(
  event: H3Event,
  email: string,
  status: 'success' | 'failure' | 'locked',
  failureReason?: string,
) {
  const normalizedEmail = normalizeEmail(email)
  const ip = getRequestIp(event)

  await prisma.loginAttempt.create({
    data: {
      email: normalizedEmail.slice(0, 255),
      emailHash: hashIdentifier(normalizedEmail),
      ip,
      ipHash: ip ? hashIdentifier(ip) : null,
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

function getRequestIp(event: H3Event) {
  return getHeader(event, 'x-forwarded-for')?.split(',')[0]?.trim()
    ?? getHeader(event, 'x-real-ip')
    ?? event.node.req.socket.remoteAddress
    ?? null
}
