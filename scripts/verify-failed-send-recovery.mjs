import { readFileSync } from 'node:fs'

const compose = readFileSync('apps/web/src/composables/useCompose.ts', 'utf8')
const sentList = readFileSync('apps/web/src/components/compose/SentList.vue', 'utf8')
const composePage = readFileSync('apps/web/src/pages/compose.vue', 'utf8')
const types = readFileSync('apps/web/src/types/mail.ts', 'utf8')

assertIncludes(types, 'cc?: string | null', 'sent message cc field')
assertIncludes(types, 'bcc?: string | null', 'sent message bcc field')
assertIncludes(types, 'bodyText?: string | null', 'sent message plain body field')
assertIncludes(types, 'bodyHtml?: string | null', 'sent message html body field')
assertIncludes(types, 'messageId?: string | null', 'sent message id field')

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

console.log('failed send recovery verification ok')

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}
