import { readApiSource } from './api-source.mjs'
import { readFileSync } from 'node:fs'

const api = readApiSource()
const draftList = readFileSync('apps/web/src/components/compose/DraftList.vue', 'utf8')
const types = readFileSync('apps/web/src/types/mail.ts', 'utf8')

assertIncludes(api, "router.get('/api/drafts'", 'draft list route')
assertIncludes(api, "orderBy: { updatedAt: 'desc' }", 'draft api updatedAt sorting')
assertIncludes(api, 'include: {\n        attachments: true', 'draft api includes attachments')
assertIncludes(api, 'attachments: draft.attachments.map((attachment) => mapAttachmentRecord(attachment))', 'draft api maps attachment metadata')

assertIncludes(types, 'export type DraftMessageItem = {', 'draft message type')
assertIncludes(types, 'attachments?: Array<{', 'draft attachments type')
assertIncludes(types, 'updatedAt: string', 'draft updatedAt type')

assertIncludes(draftList, "const draftSearch = ref('')", 'draft search state')
assertIncludes(draftList, 'const filteredDraftMessages = computed(() => {', 'filtered drafts computed')
assertIncludes(draftList, "const sorted = [...props.draftMessages].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())", 'client updatedAt sorting')
assertIncludes(draftList, 'function getDraftSearchText(message: DraftMessageItem)', 'draft search text helper')
assertIncludes(draftList, 'message.attachments?.map((attachment) => attachment.filename).join', 'search includes attachment filenames')
assertIncludes(draftList, 'function isPdfAttachment', 'draft pdf classifier')
assertIncludes(draftList, "attachment.contentType.toLowerCase() === 'application/pdf'", 'draft pdf content type detection')
assertIncludes(draftList, "attachment.filename.toLowerCase().endsWith('.pdf')", 'draft pdf filename detection')
assertIncludes(draftList, 'function draftPdfCount(message: DraftMessageItem)', 'draft pdf count helper')
assertIncludes(draftList, 'placeholder="搜索草稿、收件人、附件"', 'draft search input')
assertIncludes(draftList, 'v-for="message in filteredDraftMessages"', 'filtered draft rendering')
assertIncludes(draftList, '{{ formatEmailDate(message.updatedAt) }}', 'updated timestamp label')
assertIncludes(draftList, 'PDF {{ draftPdfCount(message) }}', 'pdf count badge')
assertIncludes(draftList, "{{ props.draftMessages.length ? '没有匹配的草稿' : '暂无草稿' }}", 'empty search state')

console.log('draft list verification ok')

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}
