import { requireAdmin } from '../../../../utils/auth'
import { prisma } from '../../../../utils/prisma'
import { createApiError } from '../../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createApiError(400, 'AGENT_ID_REQUIRED', 'Agent ID 不能为空')
  }

  const agent = await prisma.agentApp.findUnique({
    where: { id },
    select: { id: true },
  })
  if (!agent) {
    throw createApiError(404, 'AGENT_NOT_FOUND', 'Agent 不存在')
  }

  const query = getQuery(event)
  const limit = normalizeLimit(query.limit)
  const logs = await prisma.auditLog.findMany({
    where: {
      OR: [
        { actorType: 'agent', actorId: id },
        { targetType: 'agentApp', targetId: id },
        { metadataJson: { contains: id } },
      ],
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  })

  return {
    logs: logs.map((log) => ({
      ...log,
      metadata: parseJson(log.metadataJson),
    })),
  }
})

function normalizeLimit(value: unknown) {
  const parsed = Number(Array.isArray(value) ? value[0] : value)
  if (!Number.isFinite(parsed)) return 50
  return Math.min(Math.max(Math.trunc(parsed), 1), 100)
}

function parseJson(value: string) {
  try {
    return JSON.parse(value)
  } catch {
    return {}
  }
}
