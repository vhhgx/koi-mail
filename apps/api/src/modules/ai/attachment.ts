import { aiScope } from './scope.js'
import type Router from '@koa/router'
import { UNTRUSTED_CONTENT_GUARD, wrapUntrustedDocument } from './prompts.js'
import { asOptionalRecord } from '../../shared/request.js'
import { createHttpError, getUnknownErrorMessage } from '../../shared/errors.js'
import { extractAttachmentTextForAi, runAiChat, truncateText } from '../../../../../server/utils/ai-service.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAccountPermission } from '../../shared/permissions.js'
import { requireUser } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAiAttachment(router: Router) {
  router.post('/api/ai/attachment/:id/analyze', async (ctx) => {
    const id = String(ctx.params.id || '')
    const user = await requireUser(ctx)
    const attachment = await prisma.mailAttachment.findUnique({ where: { id } })
    if (!attachment) throw createHttpError(404, '附件不存在', 'ATTACHMENT_NOT_FOUND')
    await requireAccountPermission(ctx, attachment.accountId, 'canRead')

    const body = asOptionalRecord(ctx.request.body)
    const action = typeof body.action === 'string' ? body.action : 'summary'
    const question = typeof body.question === 'string' ? body.question.trim() : ''
    const emailContext = typeof body.emailContext === 'string' ? body.emailContext.trim() : ''
    const history = Array.isArray(body.history)
      ? body.history
          .filter((item): item is { role: 'user' | 'assistant'; content: string } =>
            Boolean(item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string'))
          .slice(-8)
      : []

    try {
      const extracted = await extractAttachmentTextForAi(attachment)
      let answer = ''

      if (action === 'summary') {
        answer = await runAiChat([
          { role: 'system', content: `你是专业的文档分析助手。请用清晰的中文分点总结该附件的核心内容、关键数据与结论。${UNTRUSTED_CONTENT_GUARD}` },
          { role: 'user', content: `文件名：${attachment.filename}\n${wrapUntrustedDocument('attachment', extracted.text)}` },
        ], { temperature: 0.2, ...aiScope(user) })
      } else if (action === 'check') {
        answer = await runAiChat([
          { role: 'system', content: `你是严格的文档审核助手。请检查该附件中是否存在：1) 明显错别字或数据矛盾；2) 敏感信息泄露风险（密码/密钥/隐私号码/内部价格等）；3) 若提供了邮件正文，核对附件内容与邮件正文描述是否一致。请用清晰的中文分条列出检查结果与建议。${UNTRUSTED_CONTENT_GUARD}` },
          { role: 'user', content: `文件名：${attachment.filename}\n${emailContext ? `${wrapUntrustedDocument('email-body', truncateText(emailContext, 3000))}\n\n` : ''}${wrapUntrustedDocument('attachment', extracted.text)}` },
        ], { temperature: 0.2, ...aiScope(user) })
      } else if (action === 'qa') {
        if (!question) throw createHttpError(400, '请输入要询问的问题', 'AI_QUESTION_REQUIRED')
        answer = await runAiChat([
          { role: 'system', content: `你是专业的文档问答助手，严格基于用户消息中提供的附件内容回答问题；如果文档中没有提及，请明确说明。${UNTRUSTED_CONTENT_GUARD}` },
          { role: 'user', content: `文件名：${attachment.filename}\n${wrapUntrustedDocument('attachment', extracted.text)}` },
          ...history,
          { role: 'user', content: question },
        ], { temperature: 0.3, ...aiScope(user) })
      } else {
        throw createHttpError(400, '不支持的附件分析动作', 'AI_ACTION_INVALID')
      }

      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user.id,
        actorEmail: user.email,
        action: `ai.attachment.${action}`,
        targetType: 'attachment',
        targetId: attachment.id,
        accountId: attachment.accountId,
      })

      ctx.body = {
        result: {
          filename: attachment.filename,
          action,
          answer: answer.trim(),
          truncated: extracted.truncated,
          note: extracted.note || '',
        },
      }
    } catch (error) {
      throw createHttpError(400, getUnknownErrorMessage(error), 'AI_ATTACHMENT_ANALYZE_FAILED')
    }
  })
}
