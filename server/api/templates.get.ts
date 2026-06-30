import { requireUser } from '../utils/auth'
import { prisma } from '../utils/prisma'
import { serializeTemplate } from '../utils/templates'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const templates = await prisma.mailTemplate.findMany({
    where: { userId: user.id },
    orderBy: [{ updatedAt: 'desc' }],
  })

  return { templates: templates.map(serializeTemplate) }
})
