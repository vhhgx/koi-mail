import { readFileSync } from 'node:fs'

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}

const mailDetail = readFileSync('apps/web/src/components/mail/MailDetail.vue', 'utf8')
  + readFileSync('apps/web/src/components/mail/mail-attachment-utils.ts', 'utf8')

assertIncludes(mailDetail, 'const pendingDownload = ref<{', 'pending download state')
assertIncludes(mailDetail, 'const LARGE_ATTACHMENT_CONFIRM_BYTES = 10 * 1024 * 1024', 'large attachment threshold')
assertIncludes(mailDetail, 'function attachmentNeedsDownloadConfirmation', 'confirmation predicate')
assertIncludes(mailDetail, "attachment.scanStatus === 'skipped'", 'skipped scan confirmation')
assertIncludes(mailDetail, "attachmentRisk(attachment.filename || '附件', attachment.contentType || '')", 'risky attachment confirmation')
assertIncludes(mailDetail, 'function attachmentDownloadConfirmationReasons', 'confirmation reasons')
assertIncludes(mailDetail, 'function prepareAttachmentDownload', 'single download preparation')
assertIncludes(mailDetail, 'function confirmPendingDownload', 'confirm download action')
assertIncludes(mailDetail, '<Dialog :open="Boolean(pendingDownload)"', 'confirmation dialog')
assertIncludes(mailDetail, '确认下载附件', 'confirmation title')
assertIncludes(mailDetail, '确认下载', 'confirmation button')
assertIncludes(mailDetail, 'function downloadBlob', 'controlled blob download')
assertIncludes(mailDetail, "credentials: 'include'", 'authenticated fetch download')
assertIncludes(mailDetail, 'attachmentActionError.value = getDownloadErrorMessage(error)', 'download error feedback')

console.log('attachment download confirmation verification ok')
