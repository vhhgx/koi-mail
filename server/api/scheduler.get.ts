import { getMailSchedulerState } from '../utils/mail-scheduler'
import { requireAdmin } from '../utils/auth'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  return {
  scheduler: getMailSchedulerState(),
  }
})
