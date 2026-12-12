import type { MailSignature, MailTemplate } from '@prisma/client'
import { prisma } from './prisma.js'

export function serializeSignature(signature: MailSignature) {
  return {
    id: signature.id,
    userId: signature.userId,
    accountId: signature.accountId,
    name: signature.name,
    contentText: signature.contentText,
    contentHtml: signature.contentHtml,
    isDefault: signature.isDefault,
    createdAt: signature.createdAt,
    updatedAt: signature.updatedAt,
  }
}

export function serializeTemplate(template: MailTemplate) {
  return {
    id: template.id,
    userId: template.userId,
    name: template.name,
    category: template.category,
    subject: template.subject,
    bodyText: template.bodyText,
    bodyHtml: template.bodyHtml,
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
  }
}

export async function enforceDefaultSignature(userId: string, signatureId: string, accountId: string | null) {
  await prisma.mailSignature.updateMany({
    where: {
      userId,
      id: { not: signatureId },
      accountId,
      isDefault: true,
    },
    data: { isDefault: false },
  })
}
