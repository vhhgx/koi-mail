import { requireAdmin } from '../../utils/auth'
import { auditSuccess } from '../../utils/audit'
import { prisma } from '../../utils/prisma'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const query = getQuery(event)
  const limit = normalizeLimit(query.limit)
  const cursor = normalizeString(query.cursor)
  const action = normalizeString(query.action)
  const category = normalizeString(query.category)
  const actorId = normalizeString(query.actorId)
  const accountId = normalizeString(query.accountId)
  const targetType = normalizeString(query.targetType)
  const status = normalizeString(query.status)

  const logs = await prisma.auditLog.findMany({
    where: {
      ...buildActionFilter(action, category),
      ...(actorId ? { actorId } : {}),
      ...(accountId ? { accountId } : {}),
      ...(targetType ? { targetType } : {}),
      ...(status === 'success' || status === 'failure' ? { status } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  })

  const page = logs.slice(0, limit)
  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.audit.list',
    targetType: 'auditLog',
    metadata: { limit, action, category, actorId, accountId, targetType, status },
  })

  return {
    logs: page.map((log) => ({
      ...log,
      metadata: parseJson(log.metadataJson),
    })),
    nextCursor: logs.length > limit ? logs[limit].id : null,
  }
})

function normalizeLimit(value: unknown) {
  const parsed = Number(Array.isArray(value) ? value[0] : value)
  if (!Number.isFinite(parsed)) return 50
  return Math.min(Math.max(Math.trunc(parsed), 1), 200)
}

function normalizeString(value: unknown) {
  const item = Array.isArray(value) ? value[0] : value
  return typeof item === 'string' && item.trim() ? item.trim() : null
}

function buildActionFilter(action: string | null, category: string | null) {
  if (action) {
    return { action: { contains: action } }
  }

  if (category === 'attachment_downloads') {
    return {
      action: {
        in: [
          'attachment.download',
          'attachment.download_all',
          'attachment.download_all.partial',
          'agent.attachment.download',
          'mcp.download_attachment',
          'agent.attachment.download.pending',
          'mcp.attachment.download.pending',
        ],
      },
    }
  }

  if (category === 'agent_actions') {
    return { actorType: 'agent' }
  }

  if (category === 'failures') {
    return { status: 'failure' }
  }

  return {}
}

function parseJson(value: string) {
  try {
    return JSON.parse(value)
  } catch {
    return {}
  }
}
