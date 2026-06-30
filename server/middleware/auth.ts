import { requireUser } from '../utils/auth'

export default defineEventHandler(async (event) => {
  const path = getRequestURL(event).pathname
  if (!path.startsWith('/api/')) {
    return
  }

  if (
    path.startsWith('/api/auth/')
    || path.startsWith('/api/agent/')
    || path === '/api/agent-dedicated/forwarded-messages/webhook'
    || path === '/api/agent-auth/device/start'
    || path === '/api/agent-auth/device/poll'
    || path === '/api/mcp'
    || path === '/api/setup'
    || path === '/api/setup/'
    || /^\/api\/oauth\/[^/]+\/callback$/.test(path)
  ) {
    return
  }

  await requireUser(event)
})
