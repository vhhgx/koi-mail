import { hashPassword, requireAdmin } from '../../../utils/auth'
import { auditSuccess } from '../../../utils/audit'
import { prisma } from '../../../utils/prisma'
import { normalizeUserCreatePayload } from '../../../utils/user-validation'
import { serializeManagedUser } from '../../../utils/user-serialization'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const payload = normalizeUserCreatePayload(await readBody(event))

  const user = await prisma.user.create({
    data: {
      email: payload.email,
      displayName: payload.displayName,
      passwordHash: await hashPassword(payload.password),
      role: payload.role,
      status: payload.status,
      mailboxPermissions: {
        create: payload.role === 'admin' ? [] : payload.permissions,
      },
    },
    include: {
      mailboxPermissions: {
        include: {
          account: {
            select: { id: true, email: true, provider: true, displayName: true },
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
                    select: { id: true, email: true, provider: true, displayName: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.user.create',
    targetType: 'user',
    targetId: user.id,
    metadata: {
      role: user.role,
      status: user.status,
      permissionsCount: user.mailboxPermissions.length,
    },
  })

  return { user: serializeManagedUser(user) }
})
