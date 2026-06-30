import { requireEmailPermission } from '../../utils/auth'
import { prisma } from '../../utils/prisma'
import { createRemoteImagePreference, type RemoteImagePreferenceScope } from '../../utils/remote-image-preferences'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const emailId = normalizeId(body?.emailId)
  const scope = normalizeScope(body?.scope)
  const { user } = await requireEmailPermission(event, emailId, 'canRead')

  const email = await prisma.email.findUnique({
    where: { id: emailId },
    select: {
      accountId: true,
      fromAddress: true,
    },
  })
  if (!email) {
    throw createError({ statusCode: 404, statusMessage: 'Email not found' })
  }

  const preference = await createRemoteImagePreference(user.id, {
    scope,
    accountId: email.accountId,
    senderEmail: email.fromAddress,
  })

  return {
    ok: true,
    preference: {
      id: preference.id,
      scope: preference.scope,
      accountId: preference.accountId,
      senderEmail: preference.senderEmail,
    },
  }
})

function normalizeId(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.length > 80 || /[\u0000-\u001f]/.test(value)) {
    throw createError({ statusCode: 400, statusMessage: 'emailId is required' })
  }

  return value.trim()
}

function normalizeScope(value: unknown): RemoteImagePreferenceScope {
  if (value === 'sender' || value === 'account') {
    return value
  }

  throw createError({ statusCode: 400, statusMessage: 'scope must be sender or account' })
}
