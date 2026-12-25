import type Router from '@koa/router'
import { buildEmailEml } from '../../../../../server/utils/data-transfer.js'
import { createHttpError } from '../../shared/errors.js'
import { deserializeCidImages, normalizeCid } from '../../../../../server/utils/email-images.js'
import { deserializeRemoteImages } from './image-preferences.js'
import { deserializeStringArray } from '../../shared/request.js'
import { detectEmailSecurityAndTrackers } from './analysis.js'
import { getAiConfigStored } from '../../../../../server/utils/ai-service.js'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { mapEmailRecord } from './serializer.js'
import { loadAttachmentMetadata } from '../attachments/content.js'
import { normalizeThreadTranslateKey, readAutoTranslateThreads } from '../ai/threads.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireEmailPermission } from '../../shared/permissions.js'
import { sanitizeEmailHtml } from '../../../../../server/utils/html-sanitizer.js'
import { shouldAutoLoadRemoteImages } from '../../../../../server/utils/remote-image-preferences.js'
import { type AuthUser } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerEmailsDetail(router: Router) {
  router.get('/api/emails/:id/eml', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) {
      throw createHttpError(400, '邮件 ID 不能为空', 'EMAIL_ID_REQUIRED')
    }

    const { user } = await requireEmailPermission(ctx, id, 'canRead')
    const email = await prisma.email.findUnique({
      where: { id },
      include: {
        attachments: true,
      },
    })
    if (!email) {
      throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')
    }

    const eml = await buildEmailEml(email)
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'email.export_eml',
      targetType: 'email',
      targetId: email.id,
      accountId: email.accountId,
      metadata: { filename: eml.filename, bytes: eml.content.length },
    })

    ctx.set('content-type', 'message/rfc822; charset=utf-8')
    ctx.set('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(eml.filename)}`)
    ctx.set('content-length', String(eml.content.length))
    ctx.body = eml.content
  })

  router.get('/api/emails/:id', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) {
      throw createHttpError(400, '邮件 ID 不能为空', 'EMAIL_ID_REQUIRED')
    }

    const { user } = await requireEmailPermission(ctx, id, 'canRead')
    const email = await prisma.email.findUnique({
      where: { id },
      include: {
        attachments: { omit: { content: true } },
        account: {
          select: {
            id: true,
            email: true,
            provider: true,
            displayName: true,
            alias: true,
            color: true,
            host: true,
            isAgentDedicated: true,
          },
        },
      },
    })

    if (!email) {
      throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')
    }

    const assignmentSource = await findAssignmentSourceLocal(email, user)
    const metadata = email.attachments.length ? await loadAttachmentMetadata(email.attachments) : null
    const mappedEmail = metadata
      ? mapEmailRecord({ ...email, attachments: metadata.records }, metadata)
      : mapEmailRecord(email)
    const remoteImages = deserializeRemoteImages(email.remoteImagesJson)
    const remoteImageUrls = new Set(remoteImages.map((image) => image.url))
    const cidImages = deserializeCidImages(email.cidImagesJson)
    const cidImageById = new Map(cidImages.map((image) => [normalizeCid(image.cid), image]))
    const remoteImagesAutoLoaded = await shouldAutoLoadRemoteImages(user, email)
    const shouldLoadRemoteImages = ctx.query.loadImages === 'true' || remoteImagesAutoLoaded
    ctx.body = {
      email: {
        ...mappedEmail,
        bodyHtml: sanitizeEmailHtml(mappedEmail.bodyHtml, {
          transformImageSrc: (src) => {
            if (src.toLowerCase().startsWith('cid:')) {
              return cidImageById.get(normalizeCid(src.slice(4)))?.dataUrl ?? null
            }

            if (!shouldLoadRemoteImages || !remoteImageUrls.has(src)) {
              return null
            }

            return `/api/images/proxy?emailId=${encodeURIComponent(email.id)}&url=${encodeURIComponent(src)}`
          },
        }),
        remoteImagesAutoLoaded,
        translatedSubject: email.translatedSubject ?? null,
        translatedText: email.translatedText ?? null,
        translatedLang: email.translatedLang ?? null,
        translatedAt: email.translatedAt ?? null,
        autoTranslateLang: (await readAutoTranslateThreads(user.id))[normalizeThreadTranslateKey(email.subject)] ?? null,
        snoozedUntil: email.snoozedUntil ?? null,
        ...detectEmailSecurityAndTrackers(email),
        contactPolicy: await (async () => {
          const sender = email.fromAddress.trim().toLowerCase()
          const c = await prisma.contact.findFirst({
            where: {
              email: sender,
              OR: [{ scope: 'personal', ownerUserId: user.id }, { scope: 'shared' }],
            },
          })
          if (!c) return null
          return {
            id: c.id,
            preferredLanguage: c.preferredLanguage ?? null,
            autoTranslateIncoming: c.autoTranslateIncoming,
            autoTranslateReply: c.autoTranslateReply,
            autoExtractTasks: c.autoExtractTasks,
            preSendGuard: c.preSendGuard,
          }
        })(),
        defaultTranslateLang: (await getAiConfigStored(user.id, { fallbackLegacy: user.role === 'admin' })).defaultTranslateLang,
        account: email.account,
        assignmentSource,
        relatedEmails: [],
      },
    }
  })
}

async function findAssignmentSourceLocal(email: { assignmentSourceEmailId: string | null, labelsJson: string }, user: AuthUser) {
  const labels = deserializeStringArray(email.labelsJson)
  const sourceEmailId = email.assignmentSourceEmailId
    || labels.find((label) => typeof label === 'string' && label.startsWith('assigned-source:'))?.slice('assigned-source:'.length)
    || null
  if (!sourceEmailId) return null

  const source = await prisma.email.findUnique({
    where: { id: sourceEmailId },
    include: {
      account: {
        select: { id: true, email: true, provider: true, displayName: true, isAgentDedicated: true },
      },
    },
  })
  if (!source) return { sourceEmailId, accessible: false, reason: '源邮件不存在或已被删除' }

  const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canRead')
  if (authorizedAccountIds && !authorizedAccountIds.includes(source.accountId)) {
    return { sourceEmailId, sourceAccountId: source.accountId, accessible: false, reason: '当前用户没有源邮箱读取权限' }
  }
  return {
    sourceEmailId,
    sourceAccountId: source.accountId,
    accessible: true,
    email: { ...mapEmailRecord(source), account: source.account },
  }
}
