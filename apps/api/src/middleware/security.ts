import type Koa from 'koa'

export function isSecureRequest(ctx: Koa.Context) {
  if (ctx.secure) return true
  try {
    return new URL(process.env.APP_BASE_URL || '').protocol === 'https:'
  } catch {
    return false
  }
}
