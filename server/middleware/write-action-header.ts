import { auditFailure } from '../utils/audit'
import { createApiError } from '../utils/route-errors'

const REQUIRED_HEADER = 'x-lumina-action'
const SESSION_COOKIE = 'lumina_session'
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export default defineEventHandler(async (event) => {
  const path = getRequestURL(event).pathname
  const method = event.method.toUpperCase()
  if (!path.startsWith('/api/') || !MUTATING_METHODS.has(method)) {
    return
  }

  if (isExemptPath(path)) {
    return
  }

  if (!getCookie(event, SESSION_COOKIE)) {
    return
  }

  if (getHeader(event, REQUIRED_HEADER) === 'true') {
    return
  }

  await auditFailure(event, {
    action: 'security.write_header.missing',
    targetType: 'api',
    targetId: path,
    errorSummary: '写操作缺少 X-Lumina-Action 请求头',
    metadata: { method },
  })

  throw createApiError(403, 'WRITE_ACTION_HEADER_REQUIRED', '写操作需要携带 X-Lumina-Action 请求头')
})

function isExemptPath(path: string) {
  return path === '/api/auth/login'
    || path === '/api/setup'
    || path === '/api/setup/'
    || path.startsWith('/api/agent/')
    || path === '/api/agent-auth/device/start'
    || path === '/api/mcp'
    || /^\/api\/oauth\/[^/]+\/callback$/.test(path)
}
