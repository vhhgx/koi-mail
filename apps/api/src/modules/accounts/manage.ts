import type Router from '@koa/router'
import { asRecord } from '../../shared/request.js'
import { assertMailboxAccess } from '../../../../../server/utils/auth.js'
import { clearAccountSyncRuns } from '../../../../../server/utils/sync-registry.js'
import { createHttpError, isPrismaNotFound } from '../../shared/errors.js'
import { createPasswordAccount } from '../../../../../server/utils/real-mail.js'
import { encryptSecret } from '../../../../../server/utils/crypto.js'
import { normalizeAccountCreatePayload, normalizeAccountPatchPayload } from './validation.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { removeStoredAttachmentContents } from '../../../../../server/utils/attachments.js'
import { requireAccountPermission } from '../../shared/permissions.js'
import { requireAdmin, requireUser } from '../../shared/session.js'
import { serializeAccount } from './serializer.js'
import { startIdleWatcher, stopIdleWatcher } from '../../../../../server/utils/idle-watchers.js'
import { startMailScheduler } from '../../../../../server/utils/mail-scheduler.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAccountsManage(router: Router) {
  router.post('/api/accounts', async (ctx) => {
    const user = await requireUser(ctx)
    const payload = normalizeAccountCreatePayload(ctx.request.body)

    const ownerUserId = user.role === 'admin' ? null : user.id
    const account = await createPasswordAccount(payload, ownerUserId, asRecord(ctx.request.body).adminVisible === true)

    if (account.syncEnabled && account.idleEnabled && process.env.DISABLE_MAIL_IDLE_WATCHERS !== 'true') {
      void startIdleWatcher(account.id).catch(() => undefined)
    }
    startMailScheduler()

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'account.create',
      targetType: 'account',
      targetId: account.id,
      accountId: account.id,
      metadata: {
        provider: account.provider,
        authType: account.authType,
        email: account.email,
      },
    })

    ctx.body = { account }
  })

  router.patch('/api/accounts/:id', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) {
      throw createHttpError(400, '邮箱账号 ID 不能为空', 'ACCOUNT_ID_REQUIRED')
    }
    const actor = await requireAccountPermission(ctx, id, 'canWrite')

    const payload = normalizeAccountPatchPayload(ctx.request.body)
    const visibility = asRecord(ctx.request.body).adminVisible
    if (visibility !== undefined) {
      const account = await prisma.account.findUnique({ where: { id }, select: { ownerUserId: true } })
      if (actor.role === 'admin' || account?.ownerUserId !== actor.id) {
        throw createHttpError(403, '只有个人邮箱创建者可以设置可见性', 'ACCOUNT_OWNER_REQUIRED')
      }
      if (typeof visibility !== 'boolean') throw createHttpError(400, '可见性必须为布尔值', 'INVALID_VISIBILITY')
    }
    const account = await prisma.account.update({
      where: { id },
      data: {
        ...payload,
        ...(payload.password ? { password: encryptSecret(payload.password) } : {}),
        ...(typeof visibility === 'boolean' ? { adminVisible: visibility } : {}),
        lastError: null,
      },
    }).catch((error) => {
      if (isPrismaNotFound(error)) {
        throw createHttpError(404, '邮箱账号不存在', 'ACCOUNT_NOT_FOUND')
      }
      throw error
    })
    const watcherRelevantUpdate = typeof payload.syncEnabled === 'boolean'
      || typeof payload.idleEnabled === 'boolean'
      || typeof payload.status === 'string'
    const shouldRunWatcher = account.idleEnabled
      && account.syncEnabled
      && account.status !== 'disabled'
      && account.status !== 'demo'
    const watcher = watcherRelevantUpdate
      ? shouldRunWatcher
        ? await startIdleWatcher(account.id)
        : await stopIdleWatcher(account.id)
      : undefined
    startMailScheduler()

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'account.update',
      targetType: 'account',
      targetId: account.id,
      accountId: account.id,
      metadata: {
        fields: Object.keys(payload).filter((field) => field !== 'password'),
        passwordChanged: Boolean(payload.password),
      },
    })

    ctx.body = { account: { ...serializeAccount(account), ...(actor.role !== 'admin' && account.ownerUserId === actor.id ? { adminVisible: account.adminVisible } : {}) }, ...(watcher ? { watcher } : {}) }
  })

  router.delete('/api/accounts/:id', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) {
      throw createHttpError(400, '邮箱账号 ID 不能为空', 'ACCOUNT_ID_REQUIRED')
    }
    // 账户是实例级资源，删除会级联清除所有用户的邮件与附件，写权限不足以授权此操作。
    const actor = await requireAdmin(ctx)
    await assertMailboxAccess(actor, id, 'canWrite')

    await stopIdleWatcher(id)
    clearAccountSyncRuns(id)
    const storedAttachments = await prisma.mailAttachment.findMany({
      where: { accountId: id, contentPath: { not: null } },
      select: { contentPath: true },
    })
    await prisma.account.delete({ where: { id } }).catch((error) => {
      if (isPrismaNotFound(error)) {
        throw createHttpError(404, '邮箱账号不存在', 'ACCOUNT_NOT_FOUND')
      }
      throw error
    })
    await removeStoredAttachmentContents(storedAttachments.map((attachment) => attachment.contentPath))
    startMailScheduler()

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'account.delete',
      targetType: 'account',
      targetId: id,
      accountId: id,
    })

    ctx.body = { ok: true }
  })

  router.delete('/api/accounts/:id/agent-permissions/:permissionId', async (ctx) => {
    const admin = await requireAdmin(ctx)
    const accountId = String(ctx.params.id || '')
    const permissionId = String(ctx.params.permissionId || '')
    if (!accountId || !permissionId) {
      throw createHttpError(400, 'Agent 授权 ID 不能为空', 'AGENT_PERMISSION_ID_REQUIRED')
    }

    await assertMailboxAccess(admin, accountId, 'canWrite')
    const permission = await prisma.agentMailboxPermission.findFirst({
      where: { id: permissionId, accountId },
      include: { agentApp: { select: { id: true, name: true } } },
    })
    if (!permission) {
      throw createHttpError(404, 'Agent 邮箱授权不存在', 'AGENT_PERMISSION_NOT_FOUND')
    }

    await prisma.agentMailboxPermission.delete({ where: { id: permission.id } })
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'admin.account.agent_permission.revoke',
      targetType: 'agentMailboxPermission',
      targetId: permission.id,
      accountId,
      metadata: {
        agentAppId: permission.agentApp.id,
        agentName: permission.agentApp.name,
        canRead: permission.canRead,
        canWrite: permission.canWrite,
        canSend: permission.canSend,
        canDelete: permission.canDelete,
        canDownloadAttachments: permission.canDownloadAttachments,
        isDefaultSender: permission.isDefaultSender,
        grantedAt: permission.createdAt.toISOString(),
      },
    })

    ctx.body = { ok: true }
  })
}
