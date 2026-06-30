import { requireAdmin } from '../../utils/auth'
import { auditSuccess } from '../../utils/audit'
import { prisma } from '../../utils/prisma'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const query = getQuery(event)
  const status = typeof query.status === 'string' && query.status ? query.status : 'pending'

  const operations = await prisma.agentOperation.findMany({
    where: status === 'all' ? {} : { status },
    orderBy: { requestedAt: 'desc' },
    take: 100,
    include: {
      agentApp: {
        select: { id: true, name: true, status: true },
      },
    },
  })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.agentOperation.list',
    targetType: 'agentOperation',
    metadata: { status, count: operations.length },
  })

  return {
    operations: operations.map((operation) => ({
      ...operation,
      payload: parseJson(operation.payloadJson),
      summary: parseJson(operation.summaryJson),
    })),
  }
})

function parseJson(value: string) {
  try {
    return JSON.parse(value)
  } catch {
    return {}
  }
}
