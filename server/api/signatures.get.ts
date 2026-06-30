import { requireUser } from '../utils/auth'
import { prisma } from '../utils/prisma'
import { serializeSignature } from '../utils/templates'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const signatures = await prisma.mailSignature.findMany({
    where: { userId: user.id },
    orderBy: [
      { isDefault: 'desc' },
      { updatedAt: 'desc' },
    ],
  })

  return { signatures: signatures.map(serializeSignature) }
})
