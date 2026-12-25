import type Koa from 'koa'
import { SESSION_COOKIE } from '../shared/session.js'
import { createHttpError } from '../shared/errors.js'
import { normalizeRequestBodyDispatchPath } from './request-path.js'
import { readBearerToken } from '../shared/request.js'
import { writeAuditLog } from '../shared/audit.js'

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export async function csrfWriteProtection(ctx: Koa.Context, next: Koa.Next) {
  // 路由匹配大小写不敏感且尾斜杠可选，这里必须用同一口径归一化，
  // 否则 /Api/... 之类变体会绕过校验且不留下审计记录。
  const normalizedPath = normalizeRequestBodyDispatchPath(ctx.path)
  if (!normalizedPath.startsWith('/api/') || !MUTATING_METHODS.has(ctx.method.toUpperCase())) {
    await next()
    return
  }

  // 初始化会直接签发管理员会话，匿名请求和 Bearer 请求也必须携带写操作头。
  if (normalizedPath !== '/api/setup'
    && (isCsrfExemptPath(normalizedPath) || readBearerToken(ctx) || !ctx.cookies.get(SESSION_COOKIE))) {
    await next()
    return
  }

  if (ctx.get('x-koi-action') === 'true') {
    await next()
    return
  }

  await writeAuditLog(ctx, {
    actorType: 'user',
    action: 'security.write_header.missing',
    targetType: 'api',
    targetId: ctx.path,
    status: 'failure',
    errorSummary: '写操作缺少 X-Koi-Action 请求头',
    metadata: { method: ctx.method },
  })
  throw createHttpError(403, '写操作需要携带 X-Koi-Action 请求头', 'WRITE_ACTION_HEADER_REQUIRED')
}

function isCsrfExemptPath(normalizedPath: string) {
  return normalizedPath === '/api/auth/login'
    || normalizedPath === '/api/agent-auth/device/start'
    || normalizedPath === '/api/agent-dedicated/forwarded-messages/webhook'
    || /^\/api\/oauth\/[^/]+\/callback$/.test(normalizedPath)
}
