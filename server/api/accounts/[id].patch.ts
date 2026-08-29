import { prisma } from '../../utils/prisma'
import { encryptSecret } from '../../utils/crypto'
import { serializeAccount } from '../../utils/real-mail'
import { startIdleWatcher, stopIdleWatcher } from '../../utils/idle-watchers'
import { normalizeAccountPatchPayload } from '../../utils/account-validation'
import { createApiError, withAccountNotFound } from '../../utils/route-errors'
import { requireAdmin } from '../../utils/auth'
import { auditSuccess } from '../../utils/audit'
import { startMailScheduler } from '../../utils/mail-scheduler'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createApiError(400, 'ACCOUNT_ID_REQUIRED', '邮箱账号 ID 不能为空')
  }

  const body = await readBody(event)
  const accountPayload = normalizeAccountPatchPayload(body)
  await assertDefaultAgentAccess(id, accountPayload.defaultAgentAppId)

  const account = await withAccountNotFound(prisma.account.update({
    where: { id },
    data: {
      ...accountPayload,
      ...(accountPayload.isAgentDedicated === false ? { defaultAgentAppId: null } : {}),
      ...(accountPayload.password ? { password: encryptSecret(accountPayload.password) } : {}),
      lastError: null,
    },
  }))
  const watcherRelevantUpdate = typeof accountPayload.syncEnabled === 'boolean'
    || typeof accountPayload.idleEnabled === 'boolean'
    || typeof accountPayload.status === 'string'
  const shouldRunWatcher = account.idleEnabled
    && account.syncEnabled
    && account.status !== 'disabled'
    && account.status !== 'demo'
  const watcher = watcherRelevantUpdate
    ? shouldRunWatcher
      ? await startIdleWatcher(account.id)
      : await stopIdleWatcher(account.id)
    : undefined
  if (typeof accountPayload.syncIntervalMs !== 'undefined' || typeof accountPayload.syncEnabled !== 'undefined') {
    startMailScheduler()
  }

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'account.update',
    targetType: 'account',
    targetId: account.id,
    accountId: account.id,
    metadata: {
      fields: Object.keys(accountPayload).filter((field) => field !== 'password'),
      passwordChanged: Boolean(accountPayload.password),
      watcherUpdated: Boolean(watcherRelevantUpdate),
    },
  })

  return {
    account: serializeAccount(account),
    ...(watcher ? { watcher } : {}),
  }
})

async function assertDefaultAgentAccess(accountId: string, agentAppId: string | null | undefined) {
  if (typeof agentAppId === 'undefined' || agentAppId === null) {
    return
  }

  const permission = await prisma.agentMailboxPermission.findUnique({
    where: {
      agentAppId_accountId: {
        agentAppId,
        accountId,
      },
    },
    include: {
      agentApp: { select: { status: true } },
    },
  })

  if (!permission || permission.agentApp.status !== 'active') {
    throw createApiError(400, 'ACCOUNT_DEFAULT_AGENT_INVALID', '默认 Agent 必须已授权访问该邮箱且处于启用状态')
  }
}
