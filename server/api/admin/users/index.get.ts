import { requireAdmin } from '../../../utils/auth'
import { prisma } from '../../../utils/prisma'
import { serializeManagedUser } from '../../../utils/user-serialization'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const users = await prisma.user.findMany({
    orderBy: { createdAt: 'asc' },
    include: {
      mailboxPermissions: {
        orderBy: { createdAt: 'asc' },
        include: {
          account: {
            select: {
              id: true,
              email: true,
              provider: true,
              displayName: true,
            },
          },
        },
      },
      groupMemberships: {
        include: {
          group: {
            include: {
              permissions: {
                include: {
                  account: {
                    select: {
                      id: true,
                      email: true,
                      provider: true,
                      displayName: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  })

  return { users: users.map(serializeManagedUser) }
})
