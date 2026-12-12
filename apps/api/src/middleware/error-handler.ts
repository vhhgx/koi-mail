import type Koa from 'koa'
import { getErrorStatus, getErrorCode, getErrorDetails } from '../shared/errors.js'

export async function errorHandler(ctx: Koa.Context, next: Koa.Next) {
  try {
    await next()
  } catch (error) {
    const status = getErrorStatus(error)
    const message = error instanceof Error ? error.message : 'Internal Server Error'
    ctx.status = status
    ctx.body = {
      error: {
        code: getErrorCode(error),
        message: status >= 500 ? 'Internal Server Error' : message,
        details: getErrorDetails(error),
      },
    }
    if (status >= 500) {
      console.error(error)
    }
  }
}
