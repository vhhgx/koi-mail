import { Prisma } from '@prisma/client'

export class ApiRouteError extends Error {
  readonly status: number
  readonly statusCode: number
  readonly statusMessage: string
  readonly data: { code: string; message: string; details?: unknown }

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'ApiRouteError'
    this.status = statusCode
    this.statusCode = statusCode
    this.statusMessage = message
    this.data = { code, message, ...(typeof details === 'undefined' ? {} : { details }) }
  }
}

export function createApiError(statusCode: number, code: string, message: string, details?: unknown) {
  return new ApiRouteError(statusCode, code, message, details)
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
