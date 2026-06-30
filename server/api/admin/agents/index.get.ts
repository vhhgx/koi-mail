import { requireAdmin } from '../../../utils/auth'
import { prisma } from '../../../utils/prisma'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const agents = await prisma.agentApp.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      credentials: {
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          type: true,
          deviceName: true,
          status: true,
          expiresAt: true,
          lastUsedAt: true,
          lastUsedIp: true,
          createdAt: true,
          revokedAt: true,
        },
      },
      permissions: {
        include: {
          account: {
            select: { id: true, email: true, provider: true, displayName: true },
          },
        },
      },
      _count: {
        select: { operations: true },
      },
    },
  })

  return { agents }
})
