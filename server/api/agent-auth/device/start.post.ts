import {
  createAgentDeviceCodes,
  deviceAuthorizationExpiresAt,
  devicePollIntervalSeconds,
} from '../../../utils/agent-device-auth'
import { auditSuccess } from '../../../utils/audit'
import { prisma } from '../../../utils/prisma'

export default defineEventHandler(async (event) => {
  const body = await readBody(event).catch(() => ({}))
  const codes = createAgentDeviceCodes()
  const expiresAt = deviceAuthorizationExpiresAt()
  const baseUrl = getRequestURL(event).origin
  const verificationUri = `${baseUrl}/agent/authorize?userCode=${encodeURIComponent(codes.userCode)}`
  const requestedAgentName = normalizeOptionalString(body?.agentName, 120) || 'Lumina Agent'
  const requestedDeviceName = normalizeOptionalString(body?.deviceName, 120)
  const requestedMode = normalizeMode(body?.mode)
  const previousCredentialId = requestedMode === 'reauthorize'
    ? normalizeOptionalString(body?.previousCredentialId, 120)
    : null

  const authorization = await prisma.agentDeviceAuthorization.create({
    data: {
      deviceCodeHash: codes.deviceCodeHash,
      userCodeHash: codes.userCodeHash,
      requestedMode,
      requestedAgentName,
      requestedDeviceName,
      previousCredentialId,
      requestedByIp: getRequestIp(event),
      requestedUserAgent: getHeader(event, 'user-agent') ?? null,
      expiresAt,
    },
  })

  await auditSuccess(event, {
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
      intervalSeconds: devicePollIntervalSeconds(),
    },
  })

  return {
    deviceCode: codes.deviceCode,
    userCode: codes.userCode,
    verificationUri,
    expiresAt: expiresAt.toISOString(),
    intervalSeconds: devicePollIntervalSeconds(),
  }
})

function normalizeOptionalString(value: unknown, max: number) {
  if (typeof value !== 'string' || !value.trim()) return null
  return value.trim().slice(0, max)
}

function normalizeMode(value: unknown) {
  return value === 'reauthorize' ? 'reauthorize' : 'login'
}

function getRequestIp(event: Parameters<typeof getHeader>[0]) {
  return getHeader(event, 'x-forwarded-for')?.split(',')[0]?.trim()
    ?? getHeader(event, 'x-real-ip')
    ?? event.node.req.socket.remoteAddress
    ?? null
}
