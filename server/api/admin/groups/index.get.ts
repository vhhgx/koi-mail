import { requireAdmin } from '../../../utils/auth'
import { prisma } from '../../../utils/prisma'
import { serializeUserGroup } from '../../../utils/group-serialization'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const groups = await prisma.userGroup.findMany({
    orderBy: { createdAt: 'asc' },
    include: groupInclude(),
  })

  return { groups: groups.map(serializeUserGroup) }
})

export function groupInclude() {
  return {
    members: {
      orderBy: { createdAt: 'asc' as const },
      include: {
        user: {
          select: { id: true, email: true, displayName: true, role: true, status: true },
        },
      },
    },
    permissions: {
      orderBy: { createdAt: 'asc' as const },
      include: {
        account: {
          select: { id: true, email: true, provider: true, displayName: true },
        },
      },
    },
  }
}
