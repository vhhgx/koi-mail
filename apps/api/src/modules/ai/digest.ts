import type Koa from 'koa'
import type { AuthUser } from '../../shared/session.js'
import { aiScope } from './scope.js'
import type Router from '@koa/router'
import {
  extractJsonFromAiText,
  runAiChat,
  stripHtmlToText,
  truncateText,
} from '../../../../../server/utils/ai-service.js'
import { UNTRUSTED_CONTENT_GUARD, wrapUntrustedDocument } from './prompts.js'
import { asOptionalRecord } from '../../shared/request.js'
import { createHttpError, getUnknownErrorMessage } from '../../shared/errors.js'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAccountPermission } from '../../shared/permissions.js'
import { requireUser } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAiDigest(router: Router) {
  router.post('/api/ai/digest', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asOptionalRecord(ctx.request.body)
    const { emails, fromExact, range, customFocus } = await loadDigestEmails(ctx, user, body)
    const perEmailChars = Math.max(300, Math.floor(18_000 / emails.length))
    const digestCorpus = emails.map((e, idx) => {
      const content = e.bodyText?.trim() || stripHtmlToText(e.bodyHtml) || e.snippet || ''
      return `[${idx + 1}] 时间: ${e.date.toISOString().slice(0, 16)} | 发件人: ${e.fromName || e.fromAddress} <${e.fromAddress}> | 状态: ${e.isRead ? '已读' : '未读'}\n主题: ${e.subject}\n内容: ${truncateText(content, perEmailChars)}`
    }).join('\n\n---\n\n')

    const scopeTitle = typeof body.title === 'string' && body.title.trim()
      ? body.title.trim()
      : fromExact
        ? `与 ${fromExact} 的往来邮件整理`
        : range === 'today'
          ? '今日邮件工作回顾'
          : range === 'week'
            ? '本周邮件工作回顾'
            : range === 'month'
              ? '近 30 天邮件工作回顾'
              : `多封邮件要点整理（${emails.length} 封）`

    try {
      const raw = await runAiChat([
        {
          role: 'system',
          content: `你是资深项目与邮件信息整理专家。请将多封邮件聚合提炼成清晰的中文结构化要点与待办清单。严格返回 JSON：{"overview":"整体概况（2-3句）","keyPoints":[{"topic":"主题分类","summary":"要点说明"}],"checklist":[{"text":"具体待办事项","owner":"涉及人/发件人（可选）","due":"截止时间（可选）"}],"keyFacts":["关键数字/金额/日期/单号/链接"],"openRisks":["未回复问题或潜在风险"]}${UNTRUSTED_CONTENT_GUARD}`,
        },
        {
          role: 'user',
          content: `整理主题：${scopeTitle}\n${customFocus ? `重点关注：${customFocus}\n` : ''}共 ${emails.length} 封邮件：\n\n${wrapUntrustedDocument('email-corpus', digestCorpus)}`,
        },
      ], { jsonMode: true, temperature: 0.3, ...aiScope(user) })

      const result = formatDigest(raw, scopeTitle, emails.length)
      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user.id,
        actorEmail: user.email,
        action: 'ai.digest',
        metadata: { emailCount: emails.length, fromExact: fromExact || undefined, range: range || undefined },
      })

      ctx.body = { result }
    } catch (error) {
      throw createHttpError(400, getUnknownErrorMessage(error), 'AI_DIGEST_FAILED')
    }
  })
}

async function loadDigestEmails(ctx: Koa.Context, user: AuthUser, body: Record<string, unknown>) {
  const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canRead')
  if (authorizedAccountIds && !authorizedAccountIds.length) {
    throw createHttpError(403, '当前账号没有可读取的邮箱', 'NO_AUTHORIZED_ACCOUNTS')
  }

  const emailIds = Array.isArray(body.emailIds)
    ? body.emailIds.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())).slice(0, 40)
    : []
  const fromExact = typeof body.fromExact === 'string' ? body.fromExact.trim().toLowerCase() : ''
  const accountId = typeof body.accountId === 'string' && body.accountId !== 'all' ? body.accountId.trim() : ''
  const range = typeof body.range === 'string' ? body.range : ''
  const customFocus = typeof body.focus === 'string' ? body.focus.trim() : ''

  if (accountId) {
    await requireAccountPermission(ctx, accountId, 'canRead')
  }

  const where: Record<string, unknown> = {
    isDeleted: false,
    ...(accountId
      ? { accountId }
      : authorizedAccountIds
        ? { accountId: { in: authorizedAccountIds } }
        : {}),
  }

  if (emailIds.length) {
    where.id = { in: emailIds }
  } else {
    if (fromExact) {
      where.fromAddress = { equals: fromExact }
    }
    if (range === 'today') {
      const start = new Date()
      start.setHours(0, 0, 0, 0)
      where.date = { gte: start }
    } else if (range === 'week') {
      where.date = { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) }
    } else if (range === 'month') {
      where.date = { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) }
    }
  }

  const emails = await prisma.email.findMany({
    where,
    orderBy: [{ date: 'desc' }],
    take: emailIds.length ? 40 : 30,
    select: {
      id: true,
      subject: true,
      fromName: true,
      fromAddress: true,
      to: true,
      date: true,
      isRead: true,
      snippet: true,
      bodyText: true,
      bodyHtml: true,
    },
  })

  if (!emails.length) {
    throw createHttpError(400, '当前范围内没有可整理的邮件', 'AI_DIGEST_EMPTY')
  }
  return { emails, fromExact, range, customFocus }
}

function formatDigest(raw: string, scopeTitle: string, emailCount: number) {
  const parsed = extractJsonFromAiText<{
    overview?: string
    keyPoints?: Array<{ topic?: string; summary?: string }>
    checklist?: Array<{ text?: string; owner?: string; due?: string }>
    keyFacts?: string[]
    openRisks?: string[]
  }>(raw)

  const overview = parsed?.overview?.trim() || raw.trim()
  const keyPoints = Array.isArray(parsed?.keyPoints)
    ? parsed.keyPoints.filter((p) => p?.summary).map((p) => ({ topic: p.topic || '要点', summary: p.summary || '' }))
    : []
  const checklist = Array.isArray(parsed?.checklist)
    ? parsed.checklist.filter((c) => c?.text).map((c) => ({ text: c.text || '', owner: c.owner || '', due: c.due || '' }))
    : []
  const keyFacts = Array.isArray(parsed?.keyFacts) ? parsed.keyFacts.filter(Boolean) : []
  const openRisks = Array.isArray(parsed?.openRisks) ? parsed.openRisks.filter(Boolean) : []

  const mdLines = [
    `# ${scopeTitle}`,
    '',
    `> 覆盖 ${emailCount} 封邮件`,
    '',
    '## 整体概况',
    overview,
  ]
  if (keyPoints.length) {
    mdLines.push('', '## 核心要点', ...keyPoints.map((p) => `- **${p.topic}**：${p.summary}`))
  }
  if (checklist.length) {
    mdLines.push('', '## 待办清单', ...checklist.map((c) => `- [ ] ${c.text}${c.owner ? `（${c.owner}）` : ''}${c.due ? ` [截止：${c.due}]` : ''}`))
  }
  if (keyFacts.length) {
    mdLines.push('', '## 关键信息', ...keyFacts.map((f) => `- ${f}`))
  }
  if (openRisks.length) {
    mdLines.push('', '## 待跟进 / 风险', ...openRisks.map((r) => `- ${r}`))
  }

  return {
    title: scopeTitle,
    emailCount,
    overview,
    keyPoints,
    checklist,
    keyFacts,
    openRisks,
    markdown: mdLines.join('\n'),
  }
}
