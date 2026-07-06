import { readFileSync } from 'node:fs'

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}

const mailDetail = readFileSync('apps/web/src/components/mail/MailDetail.vue', 'utf8')
const attachmentApi = readFileSync('server/api/attachments/[id].get.ts', 'utf8')
const koa = readFileSync('apps/api/src/index.ts', 'utf8')

assertIncludes(mailDetail, 'const previewAttachment = ref<MailAttachmentItem | null>(null)', 'preview attachment state')
assertIncludes(mailDetail, 'function openPreviewAttachment(attachment: MailAttachmentItem)', 'open preview action')
assertIncludes(mailDetail, 'function previewAttachmentUrl(attachment: MailAttachmentItem | null)', 'preview url helper')
assertIncludes(mailDetail, '<Dialog :open="Boolean(previewAttachment)"', 'preview dialog')
assertIncludes(mailDetail, '<iframe', 'inline preview iframe')
assertIncludes(mailDetail, ':src="previewAttachmentUrl(previewAttachment)"', 'iframe preview source')
assertIncludes(mailDetail, '@load="previewLoading = false"', 'preview loading state')
assertIncludes(mailDetail, '下载原文件', 'fallback download button')
assertIncludes(mailDetail, '@click="openPreviewAttachment(attachment)"', 'preview button opens dialog')

assertIncludes(attachmentApi, "query.preview === '1' || query.preview === 'true'", 'module preview query')
assertIncludes(attachmentApi, 'buildInlineContentDisposition(attachment.filename)', 'module inline content disposition')
assertIncludes(attachmentApi, "setHeader(event, 'x-lumina-attachment-preview'", 'module preview safety header')
assertIncludes(koa, "const wantsPreview = ctx.query.preview === '1' || ctx.query.preview === 'true'", 'koa preview query')
assertIncludes(koa, 'buildInlineContentDisposition(attachment.filename)', 'koa inline content disposition')
assertIncludes(koa, "ctx.set('x-lumina-attachment-preview'", 'koa preview safety header')

console.log('mail attachment preview verification ok')
