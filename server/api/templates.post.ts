import { auditSuccess } from '../utils/audit'
import { requireUser } from '../utils/auth'
import { normalizeTemplatePayload } from '../utils/template-validation'
import { serializeTemplate } from '../utils/templates'
import { prisma } from '../utils/prisma'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const payload = normalizeTemplatePayload(await readBody(event))
  const template = await prisma.mailTemplate.create({
    data: {
      userId: user.id,
      name: payload.name,
      category: payload.category,
      subject: payload.subject,
      bodyText: payload.bodyText,
    },
  })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'template.create',
    targetType: 'mailTemplate',
    targetId: template.id,
  })

  return { template: serializeTemplate(template) }
})
