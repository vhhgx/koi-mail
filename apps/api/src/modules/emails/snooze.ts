import type Router from '@koa/router'
import { asOptionalRecord } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'
import { detectEmailSecurityAndTrackers } from './analysis.js'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireEmailPermission } from '../../shared/permissions.js'
import { safeHttpRequest } from '../../../../../server/utils/url-safety.js'

export function registerEmailsSnooze(router: Router) {
  router.post('/api/emails/:id/snooze', async (ctx) => {
    const id = String(ctx.params.id || '')
    await requireEmailPermission(ctx, id, 'canWrite')
    const body = asOptionalRecord(ctx.request.body)
    const untilRaw = typeof body.snoozedUntil === 'string' && body.snoozedUntil.trim() ? new Date(body.snoozedUntil) : null
    const snoozedUntil = untilRaw && Number.isFinite(untilRaw.getTime()) ? untilRaw : null
    const updated = await prisma.email.update({
      where: { id },
      data: { snoozedUntil },
      select: { id: true, snoozedUntil: true },
    })
    ctx.body = { email: updated }
  })

  router.post('/api/emails/:id/unsubscribe', async (ctx) => {
    const id = String(ctx.params.id || '')
    const { user } = await requireEmailPermission(ctx, id, 'canWrite')
    const email = await prisma.email.findUnique({ where: { id } })
    if (!email) throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')

    const body = asOptionalRecord(ctx.request.body)
    const blockSender = body.blockSender === true
    const archiveHistory = body.archiveHistory === true
    const detected = detectEmailSecurityAndTrackers(email)
    const unsubUrl = (typeof body.url === 'string' && body.url.trim()) || detected.unsubscribeUrl

    let unsubscribedRemotely = false
    if (unsubUrl && /^https?:\/\//i.test(unsubUrl)) {
      try {
        const res = await safeHttpRequest(unsubUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: 'List-Unsubscribe=One-Click',
          timeoutMs: 8000,
          maxRedirects: 3,
          maxResponseBytes: 64 * 1024,
          codePrefix: 'UNSUBSCRIBE',
        })
        unsubscribedRemotely = res.status >= 200 && res.status < 300
      } catch {
        unsubscribedRemotely = false
      }
    }

    const senderAddr = email.fromAddress.trim().toLowerCase()
    if (blockSender && senderAddr) {
      await prisma.contact.upsert({
        where: {
          ownerUserId_email_scope: {
            ownerUserId: user.id,
            email: senderAddr,
            scope: 'personal',
          },
        },
        create: {
          ownerUserId: user.id,
          scope: 'personal',
          email: senderAddr,
          displayName: email.fromName || null,
          isBlocked: true,
          source: 'manual',
        },
        update: { isBlocked: true },
      })
    }

    let archivedCount = 0
    if (archiveHistory && senderAddr) {
      const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canWrite')
      const res = await prisma.email.updateMany({
        where: {
          fromAddress: { equals: senderAddr },
          isDeleted: false,
          ...(authorizedAccountIds ? { accountId: { in: authorizedAccountIds } } : {}),
        },
        data: { folder: 'Archive', isRead: true, isNew: false },
      })
      archivedCount = res.count
    }

    ctx.body = {
      ok: true,
      unsubscribedRemotely,
      unsubscribeUrl: unsubUrl,
      blocked: blockSender,
      archivedCount,
    }
  })
}
