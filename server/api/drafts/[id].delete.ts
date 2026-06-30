import { prisma } from '../../utils/prisma'
import { createApiError, throwNotFoundForMissingRecord } from '../../utils/route-errors'
import { requireAccountPermission } from '../../utils/auth'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createApiError(400, 'DRAFT_ID_REQUIRED', '草稿 ID 不能为空')
  }

  const draft = await prisma.draftMessage.findUnique({
    where: { id },
    select: { accountId: true },
  })
  if (!draft) {
    throw createApiError(404, 'DRAFT_NOT_FOUND', '草稿不存在')
  }
  await requireAccountPermission(event, draft.accountId, 'canSend')

  await prisma.draftMessage.delete({ where: { id } })
    .catch((error) => throwNotFoundForMissingRecord(error, '草稿不存在', 'DRAFT_NOT_FOUND'))

  return { ok: true }
})
