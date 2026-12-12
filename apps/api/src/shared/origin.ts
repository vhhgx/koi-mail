import type Koa from 'koa'
import { port } from '../config.js'

export function getKoaRequestOrigin(ctx: Koa.Context) {
  const configured = process.env.APP_BASE_URL?.trim()
  if (configured) {
    try {
      return new URL(configured).origin
    } catch {
      // Diagnostics will surface an invalid deployment URL elsewhere.
    }
  }
  const host = ctx.get('host') || `127.0.0.1:${port}`
  return `${ctx.protocol || 'http'}://${host}`
}
