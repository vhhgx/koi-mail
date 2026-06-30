import { prisma } from '../../utils/prisma'
import { deserializeLabels, mapEmailRecord } from '../../utils/mail'
import { getAuthorizedAccountIds, requireEmailPermission, type AuthUser } from '../../utils/auth'
import { normalizeCid, deserializeCidImages, deserializeRemoteImages } from '../../utils/email-images'
import { sanitizeEmailHtml } from '../../utils/html-sanitizer'
import { shouldAutoLoadRemoteImages } from '../../utils/remote-image-preferences'
import { auditSuccess } from '../../utils/audit'
import { createApiError } from '../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createApiError(400, 'EMAIL_ID_REQUIRED', '邮件 ID 不能为空')
  }

  const { user } = await requireEmailPermission(event, id, 'canRead')

  const loadImages = getQuery(event).loadImages === 'true'
  const email = await prisma.email.findUnique({
    where: { id },
    include: {
      attachments: true,
      account: {
        select: {
          id: true,
          email: true,
          provider: true,
          displayName: true,
          isAgentDedicated: true,
        },
      },
    },
  })

  if (!email) {
    throw createApiError(404, 'EMAIL_NOT_FOUND', '邮件不存在')
  }

  const relatedEmails = await findRelatedEmails(email, user)
  const assignmentSource = await findAssignmentSource(email, user)
  const shouldLoadImages = loadImages || await shouldAutoLoadRemoteImages(user, email)
  const mappedEmail = mapEmailRecord(email)
  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'email.view',
    targetType: 'email',
    targetId: id,
    accountId: email.accountId,
    metadata: { loadImages: shouldLoadImages },
  })
  return {
    email: {
      ...mappedEmail,
      remoteImagesAutoLoaded: shouldLoadImages,
      ...(shouldLoadImages && typeof email.bodyHtml === 'string'
        ? { bodyHtml: renderEmailHtmlWithImages(email.id, email.bodyHtml, email.remoteImagesJson, email.cidImagesJson) }
        : {}),
      account: email.account,
      assignmentSource,
      relatedEmails,
    },
  }
})

async function findAssignmentSource(email: {
  labelsJson: string
}, user: AuthUser) {
  const labels = deserializeLabels(email.labelsJson)
  const sourceEmailId = labels.find((label) => label.startsWith('assigned-source:'))?.slice('assigned-source:'.length) || null
  const sourceAccountId = labels.find((label) => label.startsWith('assigned-from:'))?.slice('assigned-from:'.length) || null

  if (!sourceEmailId) {
    return null
  }

  const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canRead')
  if (authorizedAccountIds && sourceAccountId && !authorizedAccountIds.includes(sourceAccountId)) {
    return {
      sourceEmailId,
      sourceAccountId,
      accessible: false,
      reason: '当前用户没有源邮箱读取权限',
    }
  }

  const source = await prisma.email.findUnique({
    where: { id: sourceEmailId },
    include: {
      account: {
        select: {
          id: true,
          email: true,
          provider: true,
          displayName: true,
          isAgentDedicated: true,
        },
      },
    },
  })

  if (!source) {
    return {
      sourceEmailId,
      sourceAccountId,
      accessible: false,
      reason: '源邮件不存在或已被删除',
    }
  }

  if (authorizedAccountIds && !authorizedAccountIds.includes(source.accountId)) {
    return {
      sourceEmailId,
      sourceAccountId: source.accountId,
      accessible: false,
      reason: '当前用户没有源邮箱读取权限',
    }
  }

  return {
    sourceEmailId,
    sourceAccountId: source.accountId,
    accessible: true,
    email: {
      ...mapEmailRecord(source),
      account: source.account,
    },
  }
}

async function findRelatedEmails(email: {
  id: string
  accountId: string
  messageId: string
  inReplyTo: string | null
  referencesJson: string
  subject: string
}, user: AuthUser) {
  const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canRead')
  const accountFilter = authorizedAccountIds ? { accountId: { in: authorizedAccountIds } } : {}
  const threadIds = [
    email.messageId,
    email.inReplyTo,
    ...deserializeReferences(email.referencesJson),
  ].filter((value): value is string => Boolean(value))
  const baseSubject = normalizeThreadSubject(email.subject)

  const related = await prisma.email.findMany({
    where: {
      id: { not: email.id },
      isDeleted: false,
      ...accountFilter,
      OR: [
        ...(threadIds.length
          ? [
              { messageId: { in: threadIds } },
              { inReplyTo: { in: threadIds } },
              ...threadIds.map((threadId) => ({ referencesJson: { contains: threadId } })),
            ]
          : []),
        ...(baseSubject ? [{ subject: { contains: baseSubject } }] : []),
      ],
    },
    orderBy: [{ date: 'desc' }, { uid: 'desc' }],
    take: 8,
    include: {
      account: {
        select: {
          id: true,
          email: true,
          provider: true,
          displayName: true,
          isAgentDedicated: true,
        },
      },
    },
  })

  return related.map((item) => ({
    ...mapEmailRecord(item),
    account: item.account,
  }))
}

function deserializeReferences(value: string | null | undefined) {
  if (!value) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}

function normalizeThreadSubject(subject: string) {
  return subject
    .replace(/^(\s*(re|fw|fwd)\s*:\s*)+/i, '')
    .trim()
}

function renderEmailHtmlWithImages(emailId: string, html: string, remoteImagesJson: string, cidImagesJson: string) {
  const remoteImages = deserializeRemoteImages(remoteImagesJson)
  const cidImages = deserializeCidImages(cidImagesJson)

  return sanitizeEmailHtml(html, {
    transformImageSrc(src) {
      if (isRemoteSrc(src) && remoteImages.some((image) => image.url === src)) {
        return `/api/images/proxy?emailId=${encodeURIComponent(emailId)}&url=${encodeURIComponent(src)}`
      }

      if (src.toLowerCase().startsWith('cid:')) {
        const cid = normalizeCid(src.slice(4))
        const image = cidImages.find((item) => item.cid === cid)
        return image?.dataUrl ?? null
      }

      return null
    },
  })
}

function isRemoteSrc(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}
