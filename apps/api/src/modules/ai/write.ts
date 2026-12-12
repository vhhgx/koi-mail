import { aiScope } from './scope.js'
import type Router from '@koa/router'
import {
  extractJsonFromAiText,
  getAiConfigStored,
  runAiChat,
  truncateText,
} from '../../../../../server/utils/ai-service.js'
import { UNTRUSTED_CONTENT_GUARD, wrapUntrustedDocument } from './prompts.js'
import { asOptionalRecord } from '../../shared/request.js'
import { createHttpError, getUnknownErrorMessage } from '../../shared/errors.js'
import { requireUser } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAiWrite(router: Router) {
  router.post('/api/ai/compose', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asOptionalRecord(ctx.request.body)
    const mode = typeof body.mode === 'string' ? body.mode : 'compose'
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
    const userCfg = await getAiConfigStored(user.id, aiScope(user))
    const tone = typeof body.tone === 'string' && body.tone.trim() ? body.tone.trim() : userCfg.defaultReplyTone
    const targetLanguage = typeof body.targetLanguage === 'string' ? body.targetLanguage.trim() : '英文'
    const currentSubject = typeof body.subject === 'string' ? body.subject.trim() : ''
    const currentBody = typeof body.bodyText === 'string' ? body.bodyText.trim() : ''

    let systemPrompt = `你是专业邮件写作助手。严格返回 JSON 对象，不要包含额外解释。${userCfg.personalContext ? `\n发件人背景与偏好（起草时可自然代入）：${userCfg.personalContext}` : ''}${UNTRUSTED_CONTENT_GUARD}`
    let userPrompt = ''

    if (mode === 'compose') {
      if (!prompt) throw createHttpError(400, '请输入邮件写作要点', 'AI_PROMPT_REQUIRED')
      userPrompt = `请根据以下要点撰写一封邮件。\n语气风格：${tone}\n写作要点：${prompt}\n${currentSubject ? `已有主题参考：${currentSubject}\n` : ''}返回 JSON 格式：{"subject":"建议主题","text":"完整邮件正文（纯文本分段）","notes":"简短写作说明"}`
    } else if (mode === 'polish') {
      if (!currentBody) throw createHttpError(400, '当前正文为空，无法优化', 'AI_BODY_REQUIRED')
      userPrompt = `请优化以下邮件正文，使其更清晰得体。\n优化要求/语气：${prompt || tone}\n原主题：${currentSubject || '（无）'}\n${wrapUntrustedDocument('draft-body', truncateText(currentBody, 8000))}\n返回 JSON 格式：{"subject":"优化后主题（若无需改可留空）","text":"优化后的完整正文","notes":"主要修改点（1-3 句）"}`
    } else if (mode === 'english') {
      if (!currentBody) throw createHttpError(400, '当前正文为空，无法进行英文优化', 'AI_BODY_REQUIRED')
      userPrompt = `You are a native English business writing editor. Polish the following email into natural, idiomatic, professional English (if it is in Chinese or mixed, translate and polish it into native business English).\nTone: ${tone}\nExtra instruction: ${prompt || 'None'}\nSubject: ${currentSubject}\n${wrapUntrustedDocument('draft-body', truncateText(currentBody, 8000))}\nReturn JSON: {"subject":"Polished English subject","text":"Polished English email body","notes":"用中文列出 2-3 条关键优化点"}`
    } else if (mode === 'translate') {
      if (!currentBody) throw createHttpError(400, '当前正文为空，无法翻译', 'AI_BODY_REQUIRED')
      userPrompt = `请将以下邮件准确、自然地翻译为「${targetLanguage}」，保留原有的礼貌用语和分段结构。\n原主题：${currentSubject}\n${wrapUntrustedDocument('draft-body', truncateText(currentBody, 8000))}\n返回 JSON 格式：{"subject":"翻译后的主题","text":"翻译后的完整正文","notes":"翻译语言：${targetLanguage}"}`
    } else {
      throw createHttpError(400, '不支持的写作模式', 'AI_MODE_INVALID')
    }

    try {
      const raw = await runAiChat([
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ], { jsonMode: true, temperature: 0.4, ...aiScope(user) })

      const parsed = extractJsonFromAiText<{ subject?: string; text?: string; notes?: string }>(raw)
      const text = (parsed?.text || raw).trim()
      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user.id,
        actorEmail: user.email,
        action: `ai.compose.${mode}`,
        metadata: { mode, chars: text.length },
      })
      ctx.body = {
        result: {
          subject: parsed?.subject?.trim() || '',
          text,
          notes: parsed?.notes?.trim() || '',
        },
      }
    } catch (error) {
      throw createHttpError(400, getUnknownErrorMessage(error), 'AI_COMPOSE_FAILED')
    }
  })
}
