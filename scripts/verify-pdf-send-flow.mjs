import { readFileSync } from 'node:fs'

const api = readFileSync('apps/api/src/index.ts', 'utf8')
const compose = readFileSync('apps/web/src/composables/useCompose.ts', 'utf8')
const form = readFileSync('apps/web/src/components/compose/ComposeForm.vue', 'utf8')
const sentList = readFileSync('apps/web/src/components/compose/SentList.vue', 'utf8')
const types = readFileSync('apps/web/src/types/mail.ts', 'utf8')

assertIncludes(api, "router.post('/api/attachments'", 'attachment upload route')
assertIncludes(api, "router.get('/api/attachments/:id'", 'attachment download and preview route')
assertIncludes(api, "const wantsPreview = ctx.query.preview === '1' || ctx.query.preview === 'true'", 'safe preview query')
assertIncludes(api, 'buildInlineContentDisposition(attachment.filename)', 'inline preview disposition')
assertIncludes(api, "ctx.set('x-lumina-attachment-preview'", 'preview safety header')
assertIncludes(api, "action: 'attachment.upload'", 'upload audit')
assertIncludes(api, "action: 'attachment.download'", 'download audit')
assertIncludes(api, 'assertAttachmentDownloadAllowed(attachment)', 'download scan gate')

assertIncludes(api, "router.post('/api/send'", 'send route')
assertIncludes(api, 'const uploadedAttachmentIds = normalizeAttachmentIdsLocal(body.draftAttachmentIds ?? [])', 'send accepts uploaded attachment ids')
assertIncludes(api, 'const uploadedAttachments = await getOutgoingAttachmentsByIdsLocal(message.accountId, uploadedAttachmentIds)', 'send loads uploaded attachments')
assertIncludes(api, '...uploadedAttachments', 'send merges uploaded attachments')
assertIncludes(api, 'assertOutgoingAttachmentLimitsLocal(outgoingMessage.attachments)', 'send enforces attachment limits')
assertIncludes(api, '...summarizeOutgoingAttachmentsLocal(outgoingMessage.attachments)', 'send audit includes attachment summary')
assertIncludes(api, 'attachments: message.attachments.map((attachment) => mapAttachmentRecord(attachment))', 'sent list returns attachments')
assertIncludes(api, 'function summarizeOutgoingAttachmentsLocal(attachments: OutgoingAttachment[])', 'attachment send audit helper')

assertIncludes(compose, "new XMLHttpRequest()", 'real upload progress transport')
assertIncludes(compose, "request.upload.addEventListener('progress'", 'upload progress handler')
assertIncludes(compose, "request.setRequestHeader('x-lumina-action', 'true')", 'upload csrf action header')
assertIncludes(compose, "status: progress >= 100 ? 'scanning' : 'uploading'", 'upload scanning transition')
assertIncludes(compose, 'draftAttachmentIds: compose.value.attachments', 'draft and send reuse uploaded attachment ids')
assertIncludes(compose, "operationNotice.value = `发送失败：${getErrorMessage(error)}`", 'failed send keeps composer loaded')
assertIncludes(compose, 'await refreshSentMessages()', 'failed send refreshes sent state')
assertIncludes(compose, 'attachments: message.attachments?.map(mapStoredAttachmentToCompose) ?? []', 'failed sent record can restore attachments')

assertIncludes(form, 'const isSendConfirmOpen = ref(false)', 'send confirmation state')
assertIncludes(form, 'const sendSummary = computed(() => {', 'send summary computation')
assertIncludes(form, 'attachmentCount: attachments.length', 'attachment count summary')
assertIncludes(form, 'pdfCount: attachments.filter(isPdfAttachment).length', 'pdf count summary')
assertIncludes(form, 'totalBytes: attachments.reduce', 'total attachment bytes summary')
assertIncludes(form, "attachment.scanStatus === 'skipped'", 'skipped scan confirmation')
assertIncludes(form, 'function isPdfAttachment', 'pdf attachment classifier')
assertIncludes(form, "attachment.contentType.toLowerCase() === 'application/pdf'", 'pdf content type classifier')
assertIncludes(form, "attachment.filename.toLowerCase().endsWith('.pdf')", 'pdf filename classifier')
assertIncludes(form, 'function sendButtonClick()', 'send button confirmation flow')
assertIncludes(form, 'isSendConfirmOpen.value = true', 'confirmation opens for attachment send')
assertIncludes(form, 'function confirmSend()', 'confirmed send action')
assertIncludes(form, '<Dialog v-model:open="isSendConfirmOpen">', 'confirmation dialog')
assertIncludes(form, '<DialogTitle>确认发送邮件</DialogTitle>', 'confirmation title')
assertIncludes(form, 'sendSummary.pdfCount', 'confirmation displays pdf count')
assertIncludes(form, 'formatAttachmentSize(sendSummary.totalBytes)', 'confirmation displays total size')
assertIncludes(form, 'sendSummary.riskyAttachments', 'confirmation displays risky attachments')
assertIncludes(form, '@click="confirmSend"', 'confirmation send button')
assertIncludes(form, '?preview=1', 'pdf preview link in attachment list')
assertIncludes(form, 'aria-label="下载附件"', 'download link in attachment list')

assertIncludes(types, "status?: 'queued' | 'uploading' | 'scanning' | 'saved' | 'error' | 'blocked'", 'typed attachment lifecycle')
assertIncludes(sentList, '<span>重新编辑</span>', 'failed send edit entry remains available')

console.log('pdf send flow contract verification ok')

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}
