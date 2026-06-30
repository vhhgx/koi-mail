import { Prisma } from '@prisma/client'
import { createError } from 'h3'

export function createApiError(statusCode: number, code: string, message: string, details?: unknown) {
  return createError({
    statusCode,
    statusMessage: message,
    data: {
      code,
      message,
      details,
    },
  })
}

export function throwNotFoundForMissingRecord(error: unknown, message: string, code = 'NOT_FOUND'): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
    throw createApiError(404, code, message)
  }

  throw error
}

export async function withAccountNotFound<T>(operation: Promise<T>, message = '邮箱账号不存在') {
  return await operation.catch((error) => throwNotFoundForMissingRecord(error, message, 'ACCOUNT_NOT_FOUND'))
}
