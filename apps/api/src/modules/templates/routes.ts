import type Router from '@koa/router'
import {
  normalizeSignaturePatchPayload,
  normalizeSignaturePayload,
  normalizeTemplatePatchPayload,
  normalizeTemplatePayload,
} from './validation.js'
import { createHttpError } from '../../shared/errors.js'
import { enforceDefaultSignature, serializeSignature, serializeTemplate } from '../../../../../server/utils/templates.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAccountPermission } from '../../shared/permissions.js'
import { requireUser } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerTemplatesRoutes(router: Router) {
  router.get('/api/signatures', async (ctx) => {
    const user = await requireUser(ctx)
    const signatures = await prisma.mailSignature.findMany({
      where: { userId: user.id },
      orderBy: [
        { isDefault: 'desc' },
        { updatedAt: 'desc' },
      ],
    })

    ctx.body = { signatures: signatures.map(serializeSignature) }
  })

  router.post('/api/signatures', async (ctx) => {
    const user = await requireUser(ctx)
    const payload = normalizeSignaturePayload(ctx.request.body)
    if (payload.accountId) {
      await requireAccountPermission(ctx, payload.accountId, 'canSend')
    }

    const signature = await prisma.mailSignature.create({
      data: {
        userId: user.id,
        accountId: payload.accountId,
        name: payload.name,
        contentText: payload.contentText,
        contentHtml: payload.contentHtml,
        isDefault: payload.isDefault,
      },
    })
    if (signature.isDefault) {
      await enforceDefaultSignature(user.id, signature.id, signature.accountId)
    }

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'signature.create',
      targetType: 'mailSignature',
      targetId: signature.id,
      accountId: signature.accountId,
      metadata: { isDefault: signature.isDefault },
    })

    ctx.body = { signature: serializeSignature(signature) }
  })

  router.patch('/api/signatures/:id', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '签名 ID 不能为空', 'SIGNATURE_ID_REQUIRED')

    const existing = await prisma.mailSignature.findUnique({ where: { id } })
    if (!existing) throw createHttpError(404, '签名不存在', 'SIGNATURE_NOT_FOUND')
    if (existing.userId !== user.id) throw createHttpError(403, '没有该签名的操作权限', 'SIGNATURE_PERMISSION_REQUIRED')

    const payload = normalizeSignaturePatchPayload(ctx.request.body)
    if (payload.accountId) {
      await requireAccountPermission(ctx, payload.accountId, 'canSend')
    }

    const signature = await prisma.mailSignature.update({
      where: { id },
      data: payload,
    })
    if (signature.isDefault) {
      await enforceDefaultSignature(user.id, signature.id, signature.accountId)
    }

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'signature.update',
      targetType: 'mailSignature',
      targetId: signature.id,
      accountId: signature.accountId,
      metadata: { isDefault: signature.isDefault },
    })

    ctx.body = { signature: serializeSignature(signature) }
  })

  router.delete('/api/signatures/:id', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '签名 ID 不能为空', 'SIGNATURE_ID_REQUIRED')

    const existing = await prisma.mailSignature.findUnique({ where: { id } })
    if (!existing) throw createHttpError(404, '签名不存在', 'SIGNATURE_NOT_FOUND')
    if (existing.userId !== user.id) throw createHttpError(403, '没有该签名的操作权限', 'SIGNATURE_PERMISSION_REQUIRED')

    await prisma.mailSignature.delete({ where: { id } })
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'signature.delete',
      targetType: 'mailSignature',
      targetId: id,
      accountId: existing.accountId,
    })

    ctx.body = { ok: true }
  })

  router.get('/api/templates', async (ctx) => {
    const user = await requireUser(ctx)
    const templates = await prisma.mailTemplate.findMany({
      where: { userId: user.id },
      orderBy: [{ updatedAt: 'desc' }],
    })

    ctx.body = { templates: templates.map(serializeTemplate) }
  })

  router.post('/api/templates', async (ctx) => {
    const user = await requireUser(ctx)
    const payload = normalizeTemplatePayload(ctx.request.body)
    const template = await prisma.mailTemplate.create({
      data: {
        userId: user.id,
        name: payload.name,
        category: payload.category,
        subject: payload.subject,
        bodyText: payload.bodyText,
        bodyHtml: payload.bodyHtml,
      },
    })

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'template.create',
      targetType: 'mailTemplate',
      targetId: template.id,
    })

    ctx.body = { template: serializeTemplate(template) }
  })

  router.patch('/api/templates/:id', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '模板 ID 不能为空', 'TEMPLATE_ID_REQUIRED')

    const existing = await prisma.mailTemplate.findUnique({ where: { id } })
    if (!existing) throw createHttpError(404, '模板不存在', 'TEMPLATE_NOT_FOUND')
    if (existing.userId !== user.id) throw createHttpError(403, '没有该模板的操作权限', 'TEMPLATE_PERMISSION_REQUIRED')

    const template = await prisma.mailTemplate.update({
      where: { id },
      data: normalizeTemplatePatchPayload(ctx.request.body),
    })

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'template.update',
      targetType: 'mailTemplate',
      targetId: template.id,
    })

    ctx.body = { template: serializeTemplate(template) }
  })

  router.delete('/api/templates/:id', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, '模板 ID 不能为空', 'TEMPLATE_ID_REQUIRED')

    const existing = await prisma.mailTemplate.findUnique({ where: { id } })
    if (!existing) throw createHttpError(404, '模板不存在', 'TEMPLATE_NOT_FOUND')
    if (existing.userId !== user.id) throw createHttpError(403, '没有该模板的操作权限', 'TEMPLATE_PERMISSION_REQUIRED')

    await prisma.mailTemplate.delete({ where: { id } })
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'template.delete',
      targetType: 'mailTemplate',
      targetId: id,
    })

    ctx.body = { ok: true }
  })
}
