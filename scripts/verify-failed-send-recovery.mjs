import { readFileSync } from 'node:fs'

const compose = readFileSync('apps/web/src/composables/useCompose.ts', 'utf8')
const sentList = readFileSync('apps/web/src/components/compose/SentList.vue', 'utf8')
const composePage = readFileSync('apps/web/src/pages/compose.vue', 'utf8')
const types = readFileSync('apps/web/src/types/mail.ts', 'utf8')
const realMail = readFileSync('server/utils/real-mail.ts', 'utf8')
const attachments = readFileSync('server/utils/attachments.ts', 'utf8')
const sentUtils = readFileSync('server/utils/sent-messages.ts', 'utf8')

assertIncludes(types, 'cc?: string | null', 'sent message cc field')
assertIncludes(types, 'bcc?: string | null', 'sent message bcc field')
assertIncludes(types, 'bodyText?: string | null', 'sent message plain body field')
assertIncludes(types, 'bodyHtml?: string | null', 'sent message html body field')
assertIncludes(types, 'messageId?: string | null', 'sent message id field')
assertIncludes(types, 'pdfCount?: number', 'sent message pdf count field')
assertIncludes(types, 'retryCount?: number', 'sent message retry count field')
assertIncludes(types, 'attempts?: Array<{', 'sent message attempts field')

assertIncludes(compose, 'function editSentMessage(message: SentMessageItem)', 'edit sent message action')
assertIncludes(compose, 'composeAccountId.value = message.accountId', 'restore compose account id')
assertIncludes(compose, 'selectedAccountId.value = message.accountId', 'restore selected account id')
assertIncludes(compose, 'to: message.to', 'restore recipients')
assertIncludes(compose, 'cc: message.cc ??', 'restore cc')
assertIncludes(compose, 'bcc: message.bcc ??', 'restore bcc')
assertIncludes(compose, 'subject: message.subject', 'restore subject')
assertIncludes(compose, 'bodyText: message.bodyText ??', 'restore plain body')
assertIncludes(compose, 'bodyHtml: message.bodyHtml ??', 'restore html body')
assertIncludes(compose, 'attachments: message.attachments?.map(mapStoredAttachmentToCompose) ?? []', 'restore stored attachments')
assertIncludes(compose, 'pdfPageCount?: number | null', 'restore pdf metadata type')
assertIncludes(compose, 'retryableAttachmentFiles.clear()', 'clear stale retry file cache')
assertIncludes(compose, "initializedQueryKey.value = `sent:${message.id}`", 'mark sent edit state')
assertIncludes(compose, "operationNotice.value = '已载入发送记录，可修改后重新发送'", 'edit notice')
assertIncludes(compose, 'editSentMessage,', 'composable returns edit action')

assertIncludes(sentList, 'FilePenLine', 'edit icon import')
assertIncludes(sentList, 'edit: [message: SentMessageItem]', 'sent list edit emit')
assertIncludes(sentList, "message.status !== 'sent'", 'only failed/local records expose actions')
assertIncludes(sentList, "@click=\"emit('edit', message)\"", 'edit click handler')
assertIncludes(sentList, '<span>重新编辑</span>', 'edit button label')

assertIncludes(composePage, 'editSentMessage,', 'compose page receives edit action')
assertIncludes(composePage, '@edit="editSentMessage"', 'compose page wires edit action')

assertIncludes(realMail, 'await replaceSentAttachments(sentMessageId, account.id, deliveryInput.attachments ?? [])', 'successful send stores sent attachments')
assertIncludes(realMail, 'await replaceSentAttachments(failedSentMessageId, account.id, input.attachments ?? [])', 'failed send stores sent attachments')
assertIncludes(realMail, 'include: { attachments: true }', 'retry loads original attachments')
assertIncludes(realMail, 'attachments: attachmentRecordsToOutgoing(message.attachments)', 'retry reuses original attachments')
assertIncludes(realMail, "mode: 'retry-append'", 'append-only retry writes attempt')
assertIncludes(realMail, "mode: options.sentMessageId ? 'retry-send' : 'initial-send'", 'send retry writes attempt')
assertIncludes(realMail, "type: 'mail.send'", 'failed send enqueues retry job')
assertIncludes(realMail, 'attachmentCount: input.attachments?.length ?? 0', 'failed send retry summary includes attachments')
assertIncludes(realMail, "if (message.status === 'sent')", 'retry refuses already sent records')
assertIncludes(realMail, "if (message.status === 'sent-local' && message.messageId)", 'retry supports append-only recovery')
assertIncludes(attachments, 'export async function replaceSentAttachments', 'sent attachment replacement helper')
assertIncludes(attachments, "source: 'outgoing'", 'sent attachments stored as outgoing')
assertIncludes(attachments, 'export function attachmentRecordsToOutgoing', 'sent attachment outgoing converter')
assertIncludes(attachments, 'assertAttachmentScanAllowsUse(record)', 'retry blocks infected attachments')
assertIncludes(attachments, "record.scanStatus === 'infected'", 'infected attachment scan gate')
assertIncludes(sentUtils, 'pdfCount: attachmentMetadata.filter', 'serialized sent record keeps pdf count')
assertIncludes(sentUtils, 'attempts: message.attempts.map(serializeAttempt)', 'serialized sent record keeps attempts')

console.log('failed send recovery verification ok')

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}
