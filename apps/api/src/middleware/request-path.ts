export const FORWARD_WEBHOOK_PATH = '/api/agent-dedicated/forwarded-messages/webhook'

// 匿名可达且只需极小请求体的路径：登录、setup、登出、设备授权发起与轮询、OAuth 回调。
const ANONYMOUS_SMALL_BODY_PATHS = new Set([
  '/api/health',
  '/api/auth/me',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/setup',
  '/api/agent-auth/device/start',
  '/api/agent-auth/device/poll',
])

const ANONYMOUS_SMALL_BODY_PATTERN = /^\/api\/oauth\/[^/]+\/callback$/

// 规范化口径与 @koa/router 保持一致：默认 sensitive=false（大小写不敏感）、trailing=true（尾斜杠可选），
// 且路由参数会被百分号解码，因此先解一次编码再去尾斜杠、转小写，避免 /API/Auth/Login/ 之类变体绕过。
export function normalizeRequestBodyDispatchPath(path: string) {
  const trimmed = path.replace(/\/+$/, '') || '/'
  let decoded = trimmed
  try {
    decoded = decodeURIComponent(trimmed)
  } catch {
    return trimmed.toLowerCase()
  }
  return decoded.replace(/\/+$/, '').toLowerCase() || '/'
}

export function isAnonymousSmallBodyPath(normalizedPath: string) {
  return ANONYMOUS_SMALL_BODY_PATHS.has(normalizedPath)
    || ANONYMOUS_SMALL_BODY_PATTERN.test(normalizedPath)
}
