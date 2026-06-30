import { getSyncLogs } from '../../../utils/real-mail'
import { prisma } from '../../../utils/prisma'
import { requireAdmin } from '../../../utils/auth'
import { createApiError } from '../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createApiError(400, 'ACCOUNT_ID_REQUIRED', '邮箱账号 ID 不能为空')
  }

  const account = await prisma.account.findUnique({
    where: { id },
    select: { id: true },
  })
  if (!account) {
    throw createApiError(404, 'ACCOUNT_NOT_FOUND', '邮箱账号不存在')
  }

  return {
    logs: await getSyncLogs(id),
  }
})
