export function getUnknownErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

export function isPrismaNotFound(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2025'
}

export function isPrismaForeignKeyError(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2003'
}

export function isPrismaErrorCode(error: unknown, code: string) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code
}

export function createHttpError(status: number, message: string, code?: string, details?: unknown) {
  const error = new Error(message) as Error & { status?: number, data?: unknown }
  error.status = status
  error.data = { code, details }
  return error
}

export function getErrorStatus(error: unknown) {
  if (typeof error === 'object' && error) {
    if ('status' in error && typeof error.status === 'number') return error.status
    if ('statusCode' in error && typeof error.statusCode === 'number') return error.statusCode
  }
  return 500
}

export function getErrorCode(error: unknown) {
  if (typeof error === 'object' && error && 'data' in error) {
    const data = error.data
    if (typeof data === 'object' && data && 'code' in data && typeof data.code === 'string') {
      return data.code
    }
  }
  return undefined
}

export function getErrorDetails(error: unknown) {
  if (typeof error === 'object' && error && 'data' in error) {
    const data = error.data
    if (typeof data === 'object' && data && 'details' in data) {
      return data.details
    }
  }
  return undefined
}
