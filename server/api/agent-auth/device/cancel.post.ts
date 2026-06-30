import { denyDeviceAuthorization } from '../../../utils/agent-device-auth'
import { requireUser } from '../../../utils/auth'
import { createApiError } from '../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const body = await readBody(event)
  const userCode = typeof body?.userCode === 'string' ? body.userCode : ''
  if (!userCode) {
    throw createApiError(400, 'AGENT_USER_CODE_REQUIRED', 'userCode 不能为空')
  }
  await denyDeviceAuthorization(event, user, userCode)
  return { status: 'denied' }
})
