import { lookup } from 'node:dns/promises'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { isIP, type LookupFunction } from 'node:net'
import type { Email, NotificationRule } from '@prisma/client'
import { prisma } from './prisma.js'

type NotificationEmail = Pick<Email,
  'id' | 'accountId' | 'subject' | 'fromName' | 'fromAddress' | 'to' | 'snippet' | 'date'
> & {
  account?: { email: string } | null
}

export function serializeNotificationRule(rule: NotificationRule) {
  return {
    id: rule.id,
    userId: rule.userId,
    name: rule.name,
    status: rule.status,
    accountId: rule.accountId,
    fromContains: rule.fromContains,
    subjectContains: rule.subjectContains,
    keyword: rule.keyword,
    browserEnabled: rule.browserEnabled,
    webhookUrl: rule.webhookUrl,
    createdAt: rule.createdAt,
    updatedAt: rule.updatedAt,
  }
}

export function serializeNotificationLog(log: {
  id: string
  ruleId: string
  userId: string
  emailId: string
  accountId: string
  channel: string
  status: string
  errorSummary: string | null
  createdAt: Date
  rule?: { name: string } | null
  email?: { subject: string, fromAddress: string } | null
}) {
  return {
    id: log.id,
    ruleId: log.ruleId,
    ruleName: log.rule?.name,
    userId: log.userId,
    emailId: log.emailId,
    emailSubject: log.email?.subject,
    emailFromAddress: log.email?.fromAddress,
    accountId: log.accountId,
    channel: log.channel,
    status: log.status,
    errorSummary: log.errorSummary,
    createdAt: log.createdAt,
  }
}

export async function triggerNotificationsForEmail(emailId: string) {
  const email = await prisma.email.findUnique({
    where: { id: emailId },
    select: {
      id: true,
      accountId: true,
      subject: true,
      fromName: true,
      fromAddress: true,
      to: true,
      snippet: true,
      date: true,
      account: { select: { email: true } },
    },
  })
  if (!email) return { matched: 0, delivered: 0 }

  const userIds = await getVisibleUserIds(email.accountId)
  if (!userIds.length) return { matched: 0, delivered: 0 }

  const rules = await prisma.notificationRule.findMany({
    where: {
      userId: { in: userIds },
      status: 'active',
    },
  })

  let matched = 0
  let delivered = 0
  for (const rule of rules) {
    if (!matchesNotificationRule(rule, email)) continue
    matched += 1
    if (rule.browserEnabled) {
      await writeNotificationLog(rule, email, 'browser', 'matched')
    }
    if (rule.webhookUrl) {
      const ok = await sendWebhook(rule, email)
      delivered += ok ? 1 : 0
    }
  }

  return { matched, delivered }
}

export function matchesNotificationRule(rule: NotificationRule, email: NotificationEmail) {
  if (rule.accountId && rule.accountId !== email.accountId) return false
  if (rule.fromContains && !contains(`${email.fromName ?? ''} ${email.fromAddress}`, rule.fromContains)) return false
  if (rule.subjectContains && !contains(email.subject, rule.subjectContains)) return false
  if (rule.keyword && !contains(`${email.subject} ${email.snippet ?? ''}`, rule.keyword)) return false
  return true
}

async function getVisibleUserIds(accountId: string) {
  const [admins, direct, groups] = await Promise.all([
    prisma.user.findMany({
      where: { role: 'admin', status: 'active' },
      select: { id: true },
    }),
    prisma.userMailboxPermission.findMany({
      where: { accountId, canRead: true, user: { status: 'active' } },
      select: { userId: true },
    }),
    prisma.userGroupMailboxPermission.findMany({
      where: {
        accountId,
        canRead: true,
        group: {
          status: 'active',
          members: {
            some: { user: { status: 'active' } },
          },
        },
      },
      select: {
        group: {
          select: {
            members: {
              select: { userId: true },
            },
          },
        },
      },
    }),
  ])

  return [...new Set([
    ...admins.map((user) => user.id),
    ...direct.map((permission) => permission.userId),
    ...groups.flatMap((permission) => permission.group.members.map((member) => member.userId)),
  ])]
}

function isPrivateOrReservedIp(address: string) {
  const ip = address.toLowerCase().trim()
  if (ip === '::1' || ip === '::' || ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd')) {
    return true
  }
  const v4 = ip.startsWith('::ffff:') ? ip.slice(7) : ip
  const parts = v4.split('.').map((part) => Number(part))
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return isIP(ip) !== 6
  }
  const [a, b] = parts
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  if (a >= 224) return true
  return false
}

async function postPinnedWebhook(rawUrl: string, payload: string) {
  const url = new URL(rawUrl)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Webhook 仅支持 HTTP/HTTPS 协议')
  }
  const resolved = await lookup(url.hostname, { all: true })
  if (!resolved.length || resolved.some((entry) => isPrivateOrReservedIp(entry.address))) {
    throw new Error('已阻止指向内网或保留地址的 Webhook 请求')
  }
  const pinned = resolved[0]!
  const family = isIP(pinned.address) as 4 | 6
  const pinnedLookup: LookupFunction = (_hostname, options, callback) => {
    if (typeof options === 'object' && options.all) {
      ;(callback as (error: NodeJS.ErrnoException | null, addresses: Array<{ address: string, family: number }>) => void)(null, [{ address: pinned.address, family }])
      return
    }
    ;(callback as (error: NodeJS.ErrnoException | null, addr: string, fam: number) => void)(null, pinned.address, family)
  }

  return await new Promise<number>((resolve, reject) => {
    const req = (url.protocol === 'https:' ? httpsRequest : httpRequest)(url, {
      method: 'POST',
      lookup: pinnedLookup,
      headers: {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(payload),
        host: url.host,
        'user-agent': 'LuminaMailWebhook/1.0',
      },
    }, (res) => {
      res.resume()
      resolve(res.statusCode ?? 0)
    })
    const timer = setTimeout(() => {
      req.destroy(new Error('Webhook 请求超时'))
    }, 8000)
    timer.unref?.()
    req.once('response', () => clearTimeout(timer))
    req.once('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
    req.end(payload)
  })
}

async function sendWebhook(rule: NotificationRule, email: NotificationEmail) {
  if (!rule.webhookUrl) return false
  try {
    const body = JSON.stringify({
      event: 'mail.new',
      rule: { id: rule.id, name: rule.name },
      email: {
        id: email.id,
        accountId: email.accountId,
        accountEmail: email.account?.email,
        subject: email.subject,
        fromName: email.fromName,
        fromAddress: email.fromAddress,
        snippet: email.snippet,
        date: email.date,
      },
    })
    const status = await postPinnedWebhook(rule.webhookUrl, body)
    if (status >= 300 && status < 400) {
      await writeNotificationLog(rule, email, 'webhook', 'failed', '已拒绝 Webhook 重定向')
      return false
    }
    if (status < 200 || status >= 300) {
      await writeNotificationLog(rule, email, 'webhook', 'failed', `HTTP ${status}`)
      return false
    }
    await writeNotificationLog(rule, email, 'webhook', 'sent')
    return true
  } catch (error) {
    await writeNotificationLog(rule, email, 'webhook', 'failed', error instanceof Error ? error.message : 'Webhook failed')
    return false
  }
}

async function writeNotificationLog(
  rule: NotificationRule,
  email: NotificationEmail,
  channel: string,
  status: string,
  errorSummary?: string,
) {
  await prisma.notificationLog.create({
    data: {
      ruleId: rule.id,
      userId: rule.userId,
      emailId: email.id,
      accountId: email.accountId,
      channel,
      status,
      errorSummary,
    },
  }).catch(() => undefined)
}

function contains(value: string, query: string) {
  return value.toLowerCase().includes(query.toLowerCase())
}
