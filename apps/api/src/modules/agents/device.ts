import type Router from '@koa/router'
import {
  AGENT_DEVICE_AUTH_TTL_MS,
  AGENT_DEVICE_POLL_INTERVAL_SECONDS,
  assertAgentDevicePollRateLimitLocal,
  assertAgentDeviceStartRateLimitLocal,
  assertAgentUserCodeRateLimitLocal,
  claimAgentDeviceTokenLocal,
  createAgentDeviceCodesLocal,
  hashAgentDeviceCodeLocal,
  hashAgentUserCodeLocal,
} from './device-codes.js'
import {
  approveDeviceAuthorizationLocal,
  denyDeviceAuthorizationLocal,
  getAgentAuthorizableAccountsLocal,
  serializeAgentDeviceAuthorization,
} from './device-authorization.js'
import {
  asOptionalRecord,
  getRequestIp,
  normalizeOptionalPlainText,
  normalizeOptionalQueryString,
} from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'
import { getKoaRequestOrigin } from '../../shared/origin.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireUser } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAgentsDevice(router: Router) {
  router.post('/api/agent-auth/device/start', async (ctx) => {
    assertAgentDeviceStartRateLimitLocal(getRequestIp(ctx))
    const body = asOptionalRecord(ctx.request.body)
    const codes = createAgentDeviceCodesLocal()
    const expiresAt = new Date(Date.now() + AGENT_DEVICE_AUTH_TTL_MS)
    const baseUrl = getKoaRequestOrigin(ctx)
    const verificationUri = `${baseUrl}/agent/authorize?userCode=${encodeURIComponent(codes.userCode)}`
    const requestedAgentName = normalizeOptionalPlainText(body.agentName, 'Agent 名称', 120) || 'Koi Agent'
    const requestedDeviceName = normalizeOptionalPlainText(body.deviceName, '设备名称', 120)
    const requestedMode = body.mode === 'reauthorize' ? 'reauthorize' : 'login'
    const previousCredentialId = requestedMode === 'reauthorize'
      ? normalizeOptionalPlainText(body.previousCredentialId, '原密钥 ID', 120)
      : null

    const authorization = await prisma.agentDeviceAuthorization.create({
      data: {
        deviceCodeHash: codes.deviceCodeHash,
        userCodeHash: codes.userCodeHash,
        requestedMode,
        requestedAgentName,
        requestedDeviceName,
        previousCredentialId,
        requestedByIp: getRequestIp(ctx),
        requestedUserAgent: ctx.get('user-agent') || null,
        expiresAt,
      },
    })

    await writeAuditLog(ctx, {
      actorType: 'agent',
      action: 'agent.device_authorization.start',
      targetType: 'agentDeviceAuthorization',
      targetId: authorization.id,
      metadata: {
        requestedAgentName,
        requestedDeviceName,
        requestedMode,
        previousCredentialId,
        expiresAt: expiresAt.toISOString(),
        intervalSeconds: AGENT_DEVICE_POLL_INTERVAL_SECONDS,
      },
    })

    ctx.body = {
      deviceCode: codes.deviceCode,
      userCode: codes.userCode,
      verificationUri,
      expiresAt: expiresAt.toISOString(),
      intervalSeconds: AGENT_DEVICE_POLL_INTERVAL_SECONDS,
    }
  })

  router.get('/api/agent-auth/device/poll', async (ctx) => {
    const deviceCode = normalizeOptionalQueryString(ctx.query.deviceCode, 300) ?? ''
    if (!deviceCode) {
      throw createHttpError(400, 'deviceCode 不能为空', 'AGENT_DEVICE_CODE_REQUIRED')
    }

    const deviceCodeHash = hashAgentDeviceCodeLocal(deviceCode)
    assertAgentDevicePollRateLimitLocal(deviceCodeHash, getRequestIp(ctx))
    const authorization = await prisma.agentDeviceAuthorization.findUnique({
      where: { deviceCodeHash },
      include: {
        agentApp: {
          include: {
            permissions: {
              include: {
                account: { select: { id: true, email: true, provider: true, displayName: true } },
              },
            },
          },
        },
      },
    })
    if (!authorization) {
      throw createHttpError(404, '授权请求不存在', 'AGENT_DEVICE_AUTH_NOT_FOUND')
    }

    if (authorization.status === 'pending' && authorization.expiresAt <= new Date()) {
      await prisma.agentDeviceAuthorization.update({
        where: { id: authorization.id },
        data: { status: 'expired' },
      }).catch(() => undefined)
      await writeAuditLog(ctx, {
        actorType: 'system',
        action: 'agent.device_authorization.expired',
        targetType: 'agentDeviceAuthorization',
        targetId: authorization.id,
        status: 'failure',
        errorSummary: 'CLI 设备授权请求已过期',
      })
      ctx.body = { status: 'expired' }
      return
    }

    if (authorization.status === 'approved') {
      const claimedToken = claimAgentDeviceTokenLocal(authorization.id)
      if (!claimedToken) {
        throw createHttpError(410, '授权凭据已被领取或已过期，请重新发起授权', 'AGENT_DEVICE_TOKEN_CONSUMED')
      }
      await prisma.agentDeviceAuthorization.update({
        where: { id: authorization.id },
        data: { status: 'claimed' },
      }).catch(() => undefined)
      ctx.body = {
        status: 'approved',
        token: claimedToken,
        mode: authorization.requestedMode,
        previousCredentialId: authorization.previousCredentialId,
        agent: authorization.agentApp
          ? {
              id: authorization.agentApp.id,
              name: authorization.agentApp.name,
              credentialId: authorization.credentialId,
              mailboxes: authorization.agentApp.permissions.map((permission) => ({
                accountId: permission.accountId,
                email: permission.account.email,
                provider: permission.account.provider,
                displayName: permission.account.displayName,
                canRead: permission.canRead,
                canWrite: permission.canWrite,
                canSend: permission.canSend,
                canDelete: permission.canDelete,
                canDownloadAttachments: permission.canDownloadAttachments,
                isDefaultSender: permission.isDefaultSender,
              })),
            }
          : null,
      }
      return
    }

    ctx.body = {
      status: authorization.status,
      mode: authorization.requestedMode,
      previousCredentialId: authorization.previousCredentialId,
    }
  })

  router.get('/api/agent-auth/device/request', async (ctx) => {
    const user = await requireUser(ctx)
    assertAgentUserCodeRateLimitLocal(user.id)
    const userCode = normalizeOptionalQueryString(ctx.query.userCode, 40) ?? ''
    if (!userCode) {
      throw createHttpError(400, 'userCode 不能为空', 'AGENT_USER_CODE_REQUIRED')
    }

    const authorization = await prisma.agentDeviceAuthorization.findUnique({
      where: { userCodeHash: hashAgentUserCodeLocal(userCode) },
    })
    if (!authorization) {
      throw createHttpError(404, '授权请求不存在', 'AGENT_DEVICE_AUTH_NOT_FOUND')
    }

    if (authorization.status === 'pending' && authorization.expiresAt <= new Date()) {
      const updated = await prisma.agentDeviceAuthorization.updateMany({
        where: { id: authorization.id, status: 'pending' },
        data: { status: 'expired' },
      }).catch(() => ({ count: 0 }))
      if (updated.count > 0) {
        await writeAuditLog(ctx, {
          actorType: 'user',
          actorId: user.id,
          actorEmail: user.email,
          action: 'agent.device_authorization.expired',
          targetType: 'agentDeviceAuthorization',
          targetId: authorization.id,
          status: 'failure',
          errorSummary: '用户打开授权页时授权请求已过期',
        })
      }
      ctx.body = {
        status: 'expired',
        request: serializeAgentDeviceAuthorization(authorization),
        accounts: [],
      }
      return
    }

    ctx.body = {
      status: authorization.status,
      request: serializeAgentDeviceAuthorization(authorization),
      accounts: authorization.status === 'pending' ? await getAgentAuthorizableAccountsLocal(user) : [],
    }
  })

  router.post('/api/agent-auth/device/confirm', async (ctx) => {
    const user = await requireUser(ctx)
    assertAgentUserCodeRateLimitLocal(user.id)
    const body = asOptionalRecord(ctx.request.body)
    const userCode = typeof body.userCode === 'string' ? body.userCode : ''
    if (!userCode) {
      throw createHttpError(400, 'userCode 不能为空', 'AGENT_USER_CODE_REQUIRED')
    }

    if (body.decision === 'deny') {
      await denyDeviceAuthorizationLocal(ctx, user, userCode)
      ctx.body = { status: 'denied' }
      return
    }

    await approveDeviceAuthorizationLocal(ctx, user, {
      userCode,
      agentName: typeof body.agentName === 'string' ? body.agentName : null,
      mailboxPermissions: Array.isArray(body.mailboxPermissions) ? body.mailboxPermissions : [],
    })
    ctx.body = { status: 'approved' }
  })

  router.post('/api/agent-auth/device/cancel', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asOptionalRecord(ctx.request.body)
    const userCode = typeof body.userCode === 'string' ? body.userCode : ''
    if (!userCode) {
      throw createHttpError(400, 'userCode 不能为空', 'AGENT_USER_CODE_REQUIRED')
    }
    await denyDeviceAuthorizationLocal(ctx, user, userCode)
    ctx.body = { status: 'denied' }
  })
}
