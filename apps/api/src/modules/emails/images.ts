import type Koa from 'koa'
import type Router from '@koa/router'
import {
  buildRemoteImagePreferenceKey,
  deserializeRemoteImages,
  normalizeRemoteImageScope,
} from './image-preferences.js'
import {
  getRemoteImageCacheState,
  recordRemoteImageFailure,
  storeRemoteImageSuccess,
} from '../../../../../server/utils/remote-image-cache.js'
import { asRecord, normalizeRequiredQueryString } from '../../shared/request.js'
import { createHttpError } from '../../shared/errors.js'
import { fetchRemoteImage } from '../../remote-image-fetch.js'
import { normalizeId } from '../admin/validation.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireEmailPermission } from '../../shared/permissions.js'

export function registerEmailsImages(router: Router) {
  router.post('/api/remote-images/preferences', async (ctx) => {
    const body = asRecord(ctx.request.body)
    const emailId = normalizeId(body.emailId, 'emailId')
    const scope = normalizeRemoteImageScope(body.scope)
    const { user } = await requireEmailPermission(ctx, emailId, 'canRead')
    const email = await prisma.email.findUnique({
      where: { id: emailId },
      select: { accountId: true, fromAddress: true },
    })
    if (!email) throw createHttpError(404, 'Email not found', 'EMAIL_NOT_FOUND')

    const senderEmail = email.fromAddress.trim().toLowerCase()
    const key = scope === 'sender'
      ? buildRemoteImagePreferenceKey('sender', senderEmail)
      : buildRemoteImagePreferenceKey('account', email.accountId)
    const preference = await prisma.remoteImagePreference.upsert({
      where: { userId_key: { userId: user.id, key } },
      create: {
        userId: user.id,
        accountId: scope === 'account' ? email.accountId : null,
        senderEmail: scope === 'sender' ? senderEmail : null,
        scope,
        key,
      },
      update: {
        accountId: scope === 'account' ? email.accountId : null,
        senderEmail: scope === 'sender' ? senderEmail : null,
        scope,
      },
    })

    ctx.body = {
      ok: true,
      preference: {
        id: preference.id,
        scope: preference.scope,
        accountId: preference.accountId,
        senderEmail: preference.senderEmail,
      },
    }
  })

  router.get('/api/images/proxy', async (ctx) => {
    const emailId = normalizeRequiredQueryString(ctx.query.emailId, 'emailId')
    const url = normalizeRequiredQueryString(ctx.query.url, 'url')
    await requireEmailPermission(ctx, emailId, 'canRead')
    const email = await prisma.email.findUnique({
      where: { id: emailId },
      select: { remoteImagesJson: true },
    })
    if (!email) throw createHttpError(404, 'Email not found', 'EMAIL_NOT_FOUND')

    const allowed = deserializeRemoteImages(email.remoteImagesJson).some((image: { url: string }) => image.url === url)
    if (!allowed) throw createHttpError(403, 'Image is not allowed for this email', 'REMOTE_IMAGE_NOT_ALLOWED')

    const cached = await getRemoteImageCacheState(url)
    if (cached.state === 'fresh' || cached.state === 'stale-backoff') {
      setRemoteImageResponse(ctx, cached.contentType!, cached.content!, cached.state === 'fresh' ? 'hit' : 'stale')
      return
    }
    if (cached.state === 'backoff') {
      throw createHttpError(503, '远程图片源站暂时不可用，请稍后重试', 'REMOTE_IMAGE_RETRY_LATER', {
        retryAt: cached.nextRetryAt.toISOString(),
      })
    }

    try {
      const { contentType, content } = await fetchRemoteImage(url)
      await storeRemoteImageSuccess(url, contentType, content)
      setRemoteImageResponse(ctx, contentType, content, 'miss')
    } catch (error) {
      await recordRemoteImageFailure(url, error).catch(() => undefined)
      if (cached.state === 'stale') {
        setRemoteImageResponse(ctx, cached.contentType!, cached.content!, 'stale')
        return
      }
      throw error
    }
  })
}

function setRemoteImageResponse(ctx: Koa.Context, contentType: string, content: Buffer, cache: 'hit' | 'miss' | 'stale') {
  ctx.set('content-type', contentType)
  ctx.set('cache-control', 'private, max-age=3600')
  ctx.set('x-content-type-options', 'nosniff')
  ctx.set('x-koi-image-cache', cache)
  ctx.body = content
}
