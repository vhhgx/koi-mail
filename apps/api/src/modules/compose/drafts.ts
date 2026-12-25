import type Router from '@koa/router'
import { asRecord } from '../../shared/request.js'
import { assertWritableAccount, normalizeDraftCreatePayload, normalizeDraftPatchPayload } from './validation.js'
import { createHttpError, isPrismaNotFound } from '../../shared/errors.js'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { mapAttachmentRecord } from '../attachments/serializer.js'
import { normalizeMessageListQuery } from '../emails/validation.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAccountPermission } from '../../shared/permissions.js'
import { requireUser } from '../../shared/session.js'
import { prepareDraftAttachmentsLocal, syncDraftAttachmentsLocal } from '../attachments/drafts.js'

const draftInclude = {
  attachments: true,
  account: {
    select: {
      id: true,
      email: true,
      provider: true,
      displayName: true,
    },
  },
} as const

export function registerComposeDrafts(router: Router) {
  router.get('/api/drafts', async (ctx) => {
    const user = await requireUser(ctx)
    const query = normalizeMessageListQuery(ctx.query)
    const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canSend')

    if (query.accountId) {
      await requireAccountPermission(ctx, query.accountId, 'canSend')
    } else if (authorizedAccountIds && !authorizedAccountIds.length) {
      ctx.body = { drafts: [] }
      return
    }

    const drafts = await prisma.draftMessage.findMany({
      where: query.accountId ? { accountId: query.accountId } : authorizedAccountIds ? { accountId: { in: authorizedAccountIds } } : {},
      orderBy: { updatedAt: 'desc' },
      take: query.take,
      include: draftInclude,
    })

    ctx.body = {
      drafts: drafts.map((draft) => ({
        ...draft,
        attachments: draft.attachments.map((attachment) => mapAttachmentRecord(attachment)),
      })),
    }
  })

  router.post('/api/drafts', async (ctx) => {
    const body = asRecord(ctx.request.body)
    const payload = normalizeDraftCreatePayload(body)
    await requireAccountPermission(ctx, payload.accountId, 'canSend')
    await assertWritableAccount(payload.accountId)

    const attachments = await prepareDraftAttachmentsLocal(payload.accountId, body)
    const updatedDraft = await prisma.$transaction(async (tx) => {
      const draft = await tx.draftMessage.create({
        data: payload,
        select: { id: true, accountId: true },
      })
      await syncDraftAttachmentsLocal(tx, draft.id, draft.accountId, attachments)
      return tx.draftMessage.findUniqueOrThrow({ where: { id: draft.id }, include: draftInclude })
    })

    ctx.body = {
      draft: {
        ...updatedDraft,
        attachments: updatedDraft.attachments.map((attachment) => mapAttachmentRecord(attachment)),
      },
    }
  })

  router.patch('/api/drafts/:id', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) {
      throw createHttpError(400, '草稿 ID 不能为空', 'DRAFT_ID_REQUIRED')
    }

    const existing = await prisma.draftMessage.findUnique({
      where: { id },
      select: { accountId: true },
    })
    if (!existing) {
      throw createHttpError(404, '草稿不存在', 'DRAFT_NOT_FOUND')
    }

    await requireAccountPermission(ctx, existing.accountId, 'canSend')
    const body = asRecord(ctx.request.body)
    const payload = normalizeDraftPatchPayload(body)
    if (payload.accountId) {
      await requireAccountPermission(ctx, payload.accountId, 'canSend')
      await assertWritableAccount(payload.accountId)
    }

    const attachments = await prepareDraftAttachmentsLocal(payload.accountId ?? existing.accountId, body, id)
    const updatedDraft = await prisma.$transaction(async (tx) => {
      const draft = await tx.draftMessage.update({
        where: { id, accountId: existing.accountId },
        data: payload,
        select: { id: true, accountId: true },
      }).catch((error) => {
        if (isPrismaNotFound(error)) {
          throw createHttpError(404, '草稿不存在', 'DRAFT_NOT_FOUND')
        }
        throw error
      })
      await syncDraftAttachmentsLocal(tx, draft.id, draft.accountId, attachments)
      return tx.draftMessage.findUniqueOrThrow({ where: { id }, include: draftInclude })
    })

    ctx.body = {
      draft: {
        ...updatedDraft,
        attachments: updatedDraft.attachments.map((attachment) => mapAttachmentRecord(attachment)),
      },
    }
  })

  router.delete('/api/drafts/:id', async (ctx) => {
    const id = String(ctx.params.id || '')
    if (!id) {
      throw createHttpError(400, '草稿 ID 不能为空', 'DRAFT_ID_REQUIRED')
    }

    const draft = await prisma.draftMessage.findUnique({
      where: { id },
      select: { accountId: true },
    })
    if (!draft) {
      throw createHttpError(404, '草稿不存在', 'DRAFT_NOT_FOUND')
    }
    await requireAccountPermission(ctx, draft.accountId, 'canSend')

    await prisma.draftMessage.delete({ where: { id } }).catch((error) => {
      if (isPrismaNotFound(error)) {
        throw createHttpError(404, '草稿不存在', 'DRAFT_NOT_FOUND')
      }
      throw error
    })

    ctx.body = { ok: true }
  })
}
