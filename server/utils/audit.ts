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

export type AuditRequestContext = {
  actorId?: string | null
  actorEmail?: string | null
  requestId?: string | null
  ip?: string | null
  userAgent?: string | null
}

export async function writeAuditLog(context: AuditRequestContext | null, input: AuditLogInput) {
  try {
    await prisma.auditLog.create({
      data: {
        actorType: input.actorType ?? (context?.actorId ? 'user' : 'system'),
        actorId: input.actorId ?? context?.actorId ?? null,
        actorEmail: truncate(input.actorEmail ?? context?.actorEmail ?? null, 255),
        action: truncate(input.action, 120) ?? 'unknown',
        targetType: truncate(input.targetType ?? null, 80),
        targetId: truncate(input.targetId ?? null, 120),
        accountId: truncate(input.accountId ?? null, 120),
        requestId: truncate(input.requestId ?? context?.requestId ?? null, 120),
        ip: truncate(context?.ip ?? null, 120),
        userAgent: truncate(context?.userAgent ?? null, 500),
        status: input.status ?? 'success',
        errorSummary: truncate(input.errorSummary ?? null, 1000),
        metadataJson: stringifyMetadata(input.metadata),
      },
    })
  } catch (error) {
    console.warn('[audit] failed to write audit log', error)
  }
}

export function auditSuccess(context: AuditRequestContext | null, input: Omit<AuditLogInput, 'status'>) {
  return writeAuditLog(context, { ...input, status: 'success' })
}

export function auditFailure(context: AuditRequestContext | null, input: Omit<AuditLogInput, 'status'>) {
  return writeAuditLog(context, { ...input, status: 'failure' })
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
