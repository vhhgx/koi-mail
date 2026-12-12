export function normalizeRpcId(value: unknown) {
  return typeof value === 'string' || typeof value === 'number' || value === null
    ? value
    : null
}

export function rpcResult(id: string | number | null, result: unknown) {
  return { jsonrpc: '2.0', id, result }
}

export function rpcError(id: string | number | null, code: number, message: string, data?: unknown) {
  return { jsonrpc: '2.0', id, error: { code, message, ...(data ? { data } : {}) } }
}

export function rpcErrorFromUnknown(id: string | number | null, error: unknown) {
  const message = error instanceof Error ? error.message : 'MCP request failed'
  const status = error && typeof error === 'object' && 'status' in error && typeof error.status === 'number'
    ? error.status
    : undefined
  const data = error && typeof error === 'object' && 'data' in error
    ? (error as { data?: unknown }).data
    : undefined
  return rpcError(id, -32000, message, {
    ...(data && typeof data === 'object' ? data as Record<string, unknown> : {}),
    ...(status ? { statusCode: status } : {}),
  })
}
