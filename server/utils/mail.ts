import type { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { sanitizeEmailHtml } from './html-sanitizer'
import { deserializeCidImages, deserializeRemoteImages } from './email-images'
import { attachmentRecordsToMetadata } from './attachments'

export type MailAccount = Prisma.AccountGetPayload<{
  select: {
    id: true
    email: true
    provider: true
    displayName: true
    createdAt: true
    updatedAt: true
  }
}>

export type MailListItem = Prisma.EmailGetPayload<{
  select: {
    id: true
    accountId: true
    subject: true
    fromName: true
    fromAddress: true
    date: true
    isRead: true
    isFlagged: true
    isDeleted: true
    hasAttachment: true
    snippet: true
    labelsJson: true
    folder: true
  }
}>

export type MailDetail = Prisma.EmailGetPayload<{
  include: {
    account: {
      select: {
        id: true
        email: true
        provider: true
        displayName: true
      }
    }
  }
}>

type SeedEmailInput = Omit<Prisma.EmailCreateManyInput, 'accountId' | 'labelsJson'> & {
  labels: string[]
  attachments?: Array<{
    filename?: string
    contentType?: string
    size?: number
  }>
}

const seedAccounts = [
  {
    email: 'alex@lumina.dev',
    provider: 'gmail',
    displayName: 'Alex Chen',
    authType: 'password',
    status: 'demo',
    host: 'imap.gmail.com',
    port: 993,
    tls: true,
    username: 'alex@lumina.dev',
    password: 'encrypted-demo-token',
  },
  {
    email: 'work@company.com',
    provider: 'outlook',
    displayName: 'Work',
    authType: 'password',
    status: 'demo',
    host: 'outlook.office365.com',
    port: 993,
    tls: true,
    username: 'work@company.com',
    password: 'encrypted-demo-token',
  },
] satisfies Prisma.AccountCreateInput[]

const seedEmails: Record<string, SeedEmailInput[]> = {
  'alex@lumina.dev': [
    {
      uid: 1001,
      messageId: '<seed-1001@lumina.dev>',
      folder: 'inbox',
      subject: 'Dependabot alert: tailwindcss upgrade available',
      fromName: 'GitHub',
      fromAddress: 'noreply@github.com',
      to: 'alex@lumina.dev',
      cc: '',
      date: new Date('2026-06-25T02:42:00Z'),
      isRead: false,
      isNew: true,
      isFlagged: true,
      hasAttachment: false,
      snippet: 'A new version of tailwindcss is available for your repository.',
      bodyText:
        'Dependabot found a new release of tailwindcss. Review the changelog and update when ready.',
      bodyHtml:
        '<p>Dependabot found a new release of <strong>tailwindcss</strong>.</p><p>Review the changelog and update when ready.</p>',
      labels: ['Inbox', 'Important'],
    },
    {
      uid: 1002,
      messageId: '<seed-1002@lumina.dev>',
      folder: 'inbox',
      subject: 'Your deployment is ready',
      fromName: 'Vercel',
      fromAddress: 'notify@vercel.com',
      to: 'alex@lumina.dev',
      cc: '',
      date: new Date('2026-06-25T01:15:00Z'),
      isRead: true,
      isNew: false,
      isFlagged: false,
      hasAttachment: false,
      snippet: 'lumina-mail-prod completed successfully.',
      bodyText: 'Your production deployment completed successfully.',
      bodyHtml: '<p>Your production deployment completed successfully.</p>',
      labels: ['Inbox'],
    },
    {
      uid: 1003,
      messageId: '<seed-1003@lumina.dev>',
      folder: 'inbox',
      subject: 'Weekly summary from Linear',
      fromName: 'Linear',
      fromAddress: 'updates@linear.app',
      to: 'alex@lumina.dev',
      cc: '',
      date: new Date('2026-06-24T09:00:00Z'),
      isRead: true,
      isNew: false,
      isFlagged: false,
      hasAttachment: false,
      snippet: 'Here is what happened in your workspace this week.',
      bodyText: 'Here is what happened in your workspace this week.',
      bodyHtml: '<p>Here is what happened in your workspace this week.</p>',
      labels: ['Inbox'],
    },
  ],
  'work@company.com': [
    {
      uid: 2001,
      messageId: '<seed-2001@lumina.dev>',
      folder: 'inbox',
      subject: 'Meeting notes for Friday review',
      fromName: 'Product Ops',
      fromAddress: 'ops@company.com',
      to: 'work@company.com',
      cc: 'team@company.com',
      date: new Date('2026-06-25T03:20:00Z'),
      isRead: false,
      isNew: true,
      isFlagged: false,
      hasAttachment: true,
      snippet: 'Attached are the notes and action items from the review.',
      bodyText: 'Attached are the notes and action items from the review.',
      bodyHtml: '<p>Attached are the notes and action items from the review.</p>',
      labels: ['Inbox', 'Meetings'],
      attachments: [
        { filename: 'friday-review-notes.pdf', contentType: 'application/pdf', size: 248_320 },
        { filename: 'action-items.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size: 41_984 },
      ],
    },
    {
      uid: 2002,
      messageId: '<seed-2002@lumina.dev>',
      folder: 'inbox',
      subject: 'Password rotation reminder',
      fromName: 'Security',
      fromAddress: 'security@company.com',
      to: 'work@company.com',
      cc: '',
      date: new Date('2026-06-24T12:30:00Z'),
      isRead: true,
      isNew: false,
      isFlagged: true,
      hasAttachment: false,
      snippet: 'Rotate your credentials before the end of the month.',
      bodyText: 'Rotate your credentials before the end of the month.',
      bodyHtml: '<p>Rotate your credentials before the end of the month.</p>',
      labels: ['Inbox', 'Security'],
    },
    {
      uid: 2003,
      messageId: '<seed-2003@lumina.dev>',
      folder: 'archive',
      subject: 'Quarterly planning doc',
      fromName: 'Finance',
      fromAddress: 'finance@company.com',
      to: 'work@company.com',
      cc: '',
      date: new Date('2026-06-22T08:05:00Z'),
      isRead: true,
      isNew: false,
      isFlagged: false,
      hasAttachment: true,
      snippet: 'The quarterly planning doc has been published.',
      bodyText: 'The quarterly planning doc has been published.',
      bodyHtml: '<p>The quarterly planning doc has been published.</p>',
      labels: ['Archive'],
      attachments: [
        { filename: 'quarterly-planning.docx', contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 87_552 },
      ],
    },
  ],
}

function serializeLabels(labels: string[]) {
  return JSON.stringify(labels)
}

export function deserializeLabels(labelsJson: string | null | undefined) {
  if (!labelsJson) {
    return []
  }

  try {
    const parsed = JSON.parse(labelsJson)
    return Array.isArray(parsed) ? parsed.filter((label) => typeof label === 'string') : []
  } catch {
    return []
  }
}

export function deserializeAttachments(attachmentsJson: string | null | undefined) {
  if (!attachmentsJson) {
    return []
  }

  try {
    const parsed = JSON.parse(attachmentsJson)
    return Array.isArray(parsed)
      ? parsed
          .filter((item) => item && typeof item === 'object')
          .map((item) => ({
            id: typeof item.id === 'string' ? item.id : undefined,
            filename: typeof item.filename === 'string' ? item.filename : '',
            contentType: typeof item.contentType === 'string' ? item.contentType : '',
            size: typeof item.size === 'number' ? item.size : null,
            downloadable: typeof item.downloadable === 'boolean' ? item.downloadable : Boolean(item.id),
            downloadUnavailableReason: typeof item.downloadUnavailableReason === 'string'
              ? item.downloadUnavailableReason
              : typeof item.downloadable === 'boolean' && !item.downloadable
                ? '内容不可用'
                : null,
          }))
      : []
  } catch {
    return []
  }
}

function serializeAttachments(attachments: SeedEmailInput['attachments']) {
  return JSON.stringify(attachments ?? [])
}

export function mapEmailRecord<T extends {
  labelsJson: string | null | undefined
  attachmentsJson?: string | null | undefined
  remoteImagesJson?: string | null | undefined
  cidImagesJson?: string | null | undefined
}>(email: T) {
  const attachmentRecords = 'attachments' in email && Array.isArray(email.attachments)
    ? attachmentRecordsToMetadata(email.attachments)
    : null

  return {
    ...email,
    ...('bodyHtml' in email && typeof email.bodyHtml === 'string' ? { bodyHtml: sanitizeEmailHtml(email.bodyHtml) } : {}),
    labels: deserializeLabels(email.labelsJson),
    attachments: attachmentRecords ?? deserializeAttachments(email.attachmentsJson),
    remoteImages: deserializeRemoteImages(email.remoteImagesJson),
    cidImages: deserializeCidImages(email.cidImagesJson).map(({ dataUrl: _dataUrl, ...image }) => image),
  }
}

export async function ensureSeedData() {
  await prisma.account.updateMany({
    where: { password: 'encrypted-demo-token' },
    data: {
      status: 'demo',
      lastError: null,
    },
  })

  await prisma.email.updateMany({
    where: {
      isRead: true,
      isNew: true,
    },
    data: {
      isNew: false,
    },
  })
  await ensureSeedAttachmentMetadata()

  const accountCount = await prisma.account.count()

  if (accountCount > 0) {
    return
  }

  for (const accountInput of seedAccounts) {
    const account = await prisma.account.create({
      data: accountInput,
    })

    const emails = seedEmails[account.email] ?? []
    if (!emails.length) {
      continue
    }

    await prisma.email.createMany({
      data: emails.map((email) => {
        const { labels, attachments, ...emailData } = email

        return {
          ...emailData,
          labelsJson: serializeLabels(labels),
          attachmentsJson: serializeAttachments(attachments),
          accountId: account.id,
        }
      }),
    })
  }
}

async function ensureSeedAttachmentMetadata() {
  for (const emails of Object.values(seedEmails)) {
    for (const email of emails) {
      if (!email.attachments?.length) {
        continue
      }

      await prisma.email.updateMany({
        where: { messageId: email.messageId },
        data: {
          hasAttachment: true,
          attachmentsJson: serializeAttachments(email.attachments),
        },
      })
    }
  }
}
