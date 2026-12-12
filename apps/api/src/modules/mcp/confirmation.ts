import type Koa from 'koa'

export function buildMcpConfirmationRequiredResponse(ctx: Koa.Context, operation: {
  id: string
  type: string
  accountId: string | null
  targetType: string | null
  targetId: string | null
  riskLevel: string
  expiresAt: Date | string | null
}) {
  return {
    ok: false,
    requiresConfirmation: true,
    operationId: operation.id,
    confirmationUrl: buildMcpConfirmationUrl(ctx, operation.id),
    operation: {
      id: operation.id,
      type: operation.type,
      accountId: operation.accountId,
      targetType: operation.targetType,
      targetId: operation.targetId,
      riskLevel: operation.riskLevel,
      expiresAt: operation.expiresAt instanceof Date ? operation.expiresAt.toISOString() : operation.expiresAt,
    },
  }
}

function buildMcpConfirmationUrl(ctx: Koa.Context, operationId: string) {
  const path = `/settings?section=agents&operationId=${encodeURIComponent(operationId)}`
  const configured = process.env.KOI_MAIL_URL?.replace(/\/+$/, '')
  if (configured) return `${configured}${path}`
  return `${ctx.protocol}://${ctx.host}${path}`
}
