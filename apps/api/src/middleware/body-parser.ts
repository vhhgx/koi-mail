import bodyParser from 'koa-bodyparser'
import { FORWARD_WEBHOOK_PATH, isAnonymousSmallBodyPath, normalizeRequestBodyDispatchPath } from './request-path.js'
import { createHttpError, getErrorStatus } from '../shared/errors.js'

// 请求体上限：JSON 内联 base64 附件是唯一的大请求体场景（/api/send、/api/drafts、/api/mcp、
// /api/agent/attachments/upload）。单文件上限 100MB，base64 膨胀 4/3 后约 133MB，含 JSON 信封开销取 140mb。
const GLOBAL_JSON_BODY_LIMIT = '140mb'

// 服务端没有大表单提交场景（附件走 multipart，由 multer 处理，不经过 bodyParser），2mb 足够。
const GLOBAL_FORM_BODY_LIMIT = '2mb'

const GLOBAL_TEXT_BODY_LIMIT = '2mb'

// 匿名可达路由（登录、setup、登出、设备授权发起等）只需要极小的请求体。
const ANONYMOUS_BODY_LIMIT = '64kb'

// 匿名转发 webhook 需容纳 bodyText（20 万字符）与 bodyHtml（50 万字符）及 JSON 转义开销。
const FORWARD_WEBHOOK_BODY_LIMIT = '4mb'

function createRequestBodyParser(limits: { json: string, form: string, text: string }) {
  return bodyParser({
    jsonLimit: limits.json,
    formLimit: limits.form,
    textLimit: limits.text,
    onerror: (error: Error) => {
      if (getErrorStatus(error) !== 413) throw error
      throw createHttpError(413, '请求体超过大小限制', 'REQUEST_BODY_TOO_LARGE', { ...limits })
    },
  })
}

const defaultRequestBodyParser = createRequestBodyParser({
  json: GLOBAL_JSON_BODY_LIMIT,
  form: GLOBAL_FORM_BODY_LIMIT,
  text: GLOBAL_TEXT_BODY_LIMIT,
})

const anonymousRequestBodyParser = createRequestBodyParser({
  json: ANONYMOUS_BODY_LIMIT,
  form: ANONYMOUS_BODY_LIMIT,
  text: ANONYMOUS_BODY_LIMIT,
})

const forwardWebhookRequestBodyParser = createRequestBodyParser({
  json: FORWARD_WEBHOOK_BODY_LIMIT,
  form: FORWARD_WEBHOOK_BODY_LIMIT,
  text: FORWARD_WEBHOOK_BODY_LIMIT,
})

export function resolveRequestBodyParser(path: string) {
  const normalizedPath = normalizeRequestBodyDispatchPath(path)
  if (normalizedPath === FORWARD_WEBHOOK_PATH) return forwardWebhookRequestBodyParser
  return isAnonymousSmallBodyPath(normalizedPath) ? anonymousRequestBodyParser : defaultRequestBodyParser
}
