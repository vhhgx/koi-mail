import { getCurrentUser, hasAdminUser, serializeUser } from '../../utils/auth'

export default defineEventHandler(async (event) => {
  const user = await getCurrentUser(event)
  return {
    user: user ? serializeUser(user) : null,
    setupRequired: !(await hasAdminUser()),
  }
})
