import type { H3Event } from 'h3'
import { getCurrentUser } from './auth'
import { prisma } from './prisma'

type AuditStatus = 'success' | 'failure'
type ActorType = 'user' | 'agent' | 'system'

export type AuditLogInput = {
  actorType?: ActorType
  actorId?: string | null
  actorEmail?: string | null
  action: string
  targetType?: string | null
  targetId?: string | null
  accountId?: string | null
  requestId?: string | null
  status?: AuditStatus
  errorSummary?: string | null
  metadata?: Record<string, unknown>
}

export async function writeAuditLog(event: H3Event | null, input: AuditLogInput) {
  try {
    const currentUser = !input.actorId && input.actorType !== 'agent' && event
      ? await getCurrentUser(event).catch(() => null)
      : null

    await prisma.auditLog.create({
      data: {
        actorType: input.actorType ?? (currentUser ? 'user' : 'system'),
        actorId: input.actorId ?? currentUser?.id ?? null,
        actorEmail: truncate(input.actorEmail ?? currentUser?.email ?? null, 255),
        action: truncate(input.action, 120) ?? 'unknown',
        targetType: truncate(input.targetType ?? null, 80),
        targetId: truncate(input.targetId ?? null, 120),
        accountId: truncate(input.accountId ?? null, 120),
        requestId: truncate(input.requestId ?? getRequestId(event), 120),
        ip: truncate(event ? getRequestIp(event) : null, 120),
        userAgent: truncate(event ? getHeader(event, 'user-agent') ?? null : null, 500),
        status: input.status ?? 'success',
        errorSummary: truncate(input.errorSummary ?? null, 1000),
        metadataJson: stringifyMetadata(input.metadata),
      },
    })
  } catch (error) {
    console.warn('[audit] failed to write audit log', error)
  }
}

export function auditSuccess(event: H3Event | null, input: Omit<AuditLogInput, 'status'>) {
  return writeAuditLog(event, { ...input, status: 'success' })
}

export function auditFailure(event: H3Event | null, input: Omit<AuditLogInput, 'status'>) {
  return writeAuditLog(event, { ...input, status: 'failure' })
}

export function errorSummary(error: unknown) {
  if (error && typeof error === 'object' && 'statusMessage' in error && typeof error.statusMessage === 'string') {
    return error.statusMessage
  }
  if (error instanceof Error) {
    return error.message
  }
  return '操作失败'
}

function stringifyMetadata(metadata: Record<string, unknown> | undefined) {
  if (!metadata) return '{}'
  try {
    return truncate(JSON.stringify(metadata), 4000) ?? '{}'
  } catch {
    return '{}'
  }
}

function truncate(value: string | null | undefined, max: number) {
  if (!value) return null
  return value.length > max ? value.slice(0, max) : value
}

function getRequestId(event: H3Event | null) {
  if (!event) return null
  return getHeader(event, 'x-request-id') ?? getHeader(event, 'x-correlation-id') ?? null
}

function getRequestIp(event: H3Event) {
  return getHeader(event, 'x-forwarded-for')?.split(',')[0]?.trim()
    ?? getHeader(event, 'x-real-ip')
    ?? event.node.req.socket.remoteAddress
    ?? null
}
