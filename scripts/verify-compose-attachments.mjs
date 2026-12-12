import { readApiSource } from './api-source.mjs'
import { readFileSync } from 'node:fs'

const api = readApiSource()
const compose = readFileSync('apps/web/src/composables/useCompose.ts', 'utf8')
  + readFileSync('apps/web/src/composables/compose-utils.ts', 'utf8')
const form = readFileSync('apps/web/src/components/compose/ComposeForm.vue', 'utf8')
const editor = readFileSync('apps/web/src/components/compose/RichTextEditor.vue', 'utf8')
const attachments = readFileSync('server/utils/attachments.ts', 'utf8')
const types = readFileSync('apps/web/src/types/mail.ts', 'utf8')

assertIncludes(api, 'const MAX_ATTACHMENT_COUNT = 20', 'api attachment count limit')
assertIncludes(api, 'const MAX_ATTACHMENT_BYTES = 100 * 1024 * 1024', 'api per-file limit')
assertIncludes(api, 'const MAX_TOTAL_ATTACHMENT_BYTES = 200 * 1024 * 1024', 'api total limit')
assertIncludes(attachments, 'export const MAX_ATTACHMENT_COUNT = 20', 'shared attachment count limit')
assertIncludes(attachments, 'export const MAX_ATTACHMENT_BYTES = 100 * 1024 * 1024', 'shared per-file limit')
assertIncludes(attachments, 'export const MAX_TOTAL_ATTACHMENT_BYTES = 200 * 1024 * 1024', 'shared total limit')
assertIncludes(api, 'syncDraftAttachmentsLocal(draft.id, draft.accountId, body)', 'draft create attaches uploaded files')
assertIncludes(api, 'syncDraftAttachmentsLocal(draft.id, draft.accountId, body)', 'draft patch attaches uploaded files')
assertIncludes(api, 'getOutgoingAttachmentsByIdsLocal(message.accountId, uploadedAttachmentIds)', 'send merges draft attachment ids')
assertIncludes(api, 'attachments: [', 'send builds merged attachment list')
assertIncludes(compose, "COMPOSE_RECOVERY_KEY = 'koi-compose-recovery-v1'", 'compose local recovery key')
assertIncludes(compose, 'saveDraft({ silent: true, updateRoute: false })', 'silent server autosave')
assertIncludes(compose, 'new XMLHttpRequest()', 'xhr attachment upload')
assertIncludes(compose, "request.upload.addEventListener('progress'", 'real upload progress')
assertIncludes(compose, "request.setRequestHeader('x-koi-action', 'true')", 'xhr action header')
assertIncludes(compose, "status: snapshot.progress >= 100 ? 'scanning' : 'uploading'", 'upload scanning transition')
assertIncludes(compose, 'const MAX_CONCURRENT_ATTACHMENT_UPLOADS = 2', 'upload concurrency limit')
assertIncludes(compose, 'await runLimitedAttachmentUploads(pending.length, uploadPendingAttachment)', 'queued attachment uploads')
assertIncludes(compose, 'uploadSpeedText: snapshot.speedBytesPerSecond', 'upload speed tracking')
assertIncludes(compose, 'uploadEtaText: snapshot.remainingSeconds', 'upload eta tracking')
assertIncludes(compose, 'async function replaceAttachment(index: number, file: File)', 'saved attachment replacement action')
assertIncludes(compose, 'operationNotice.value = `附件 ${uploaded.filename} 已替换`', 'replacement success notice')
assertIncludes(types, "status?: 'queued' | 'uploading' | 'scanning' | 'saved' | 'error' | 'blocked'", 'typed durable attachment statuses')
assertIncludes(types, 'uploadSpeedText?: string', 'typed upload speed')
assertIncludes(types, 'uploadEtaText?: string', 'typed upload eta')
assertIncludes(form, '最多 20 个，单个不超过 100MB，总大小不超过 200MB', 'attachment limit copy')
assertIncludes(form, '?preview=1', 'compose attachment preview link')
assertIncludes(form, 'replaceAttachment: [index: number, file: File]', 'replace attachment emit')
assertIncludes(form, 'function replaceAttachmentInput(index: number, event: Event)', 'replace attachment file input handler')
assertIncludes(form, 'aria-label="重新上传附件"', 'saved attachment replace control')
assertIncludes(form, "attachment.status === 'uploading' && attachment.uploadSpeedText", 'upload speed display')
assertIncludes(form, "attachment.status === 'uploading' && attachment.uploadEtaText", 'upload eta display')
assertIncludes(editor, 'toggleHeading({ level: 1 })', 'rich text heading support')
assertIncludes(editor, 'setHorizontalRule', 'rich text horizontal rule support')
assertIncludes(compose, 'contentBase64: undefined', 'local recovery strips base64 attachment content')

console.log('compose attachments verification ok')

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}
