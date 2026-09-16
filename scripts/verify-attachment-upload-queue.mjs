import { readFileSync } from 'node:fs'

const compose = readFileSync('apps/web/src/composables/useCompose.ts', 'utf8')
  + readFileSync('apps/web/src/composables/compose-utils.ts', 'utf8')
const form = readFileSync('apps/web/src/components/compose/ComposeForm.vue', 'utf8')
const types = readFileSync('apps/web/src/types/mail.ts', 'utf8')
const pkg = readFileSync('package.json', 'utf8')

assertIncludes(pkg, '"verify:attachment-upload-queue": "node scripts/verify-attachment-upload-queue.mjs"', 'upload queue verify script')

assertIncludes(compose, 'const MAX_CONCURRENT_ATTACHMENT_UPLOADS = 2', 'upload concurrency limit')
assertIncludes(compose, 'type UploadProgressSnapshot = {', 'upload progress snapshot type')
assertIncludes(compose, 'speedBytesPerSecond: number', 'upload speed field')
assertIncludes(compose, 'remainingSeconds: number | null', 'upload eta field')
assertIncludes(compose, 'progress: error ? 0 : 0', 'queued attachments start at zero')
assertIncludes(compose, 'const uploadPendingAttachment = async (index: number) => {', 'queued upload worker task')
assertIncludes(compose, 'await runLimitedAttachmentUploads(pending.length, uploadPendingAttachment)', 'limited queue execution')
assertIncludes(compose, 'function updateAttachmentUploadProgress(index: number, snapshot: UploadProgressSnapshot)', 'shared progress updater')
assertIncludes(compose, 'uploadSpeedText: snapshot.speedBytesPerSecond > 0 ? formatUploadSpeed(snapshot.speedBytesPerSecond) :', 'speed text stored on attachment')
assertIncludes(compose, 'uploadEtaText: snapshot.remainingSeconds === null ?', 'eta text stored on attachment')
assertIncludes(compose, 'async function runLimitedAttachmentUploads(total: number, upload: (index: number) => Promise<void>)', 'limited queue helper')
assertIncludes(compose, 'Math.min(MAX_CONCURRENT_ATTACHMENT_UPLOADS, total)', 'worker count respects concurrency limit')
assertIncludes(compose, 'while (nextIndex < total)', 'queue drains all uploads')
assertIncludes(compose, 'function formatUploadSpeed(bytesPerSecond: number)', 'upload speed formatter')
assertIncludes(compose, 'function formatDuration(seconds: number)', 'eta formatter')
assertIncludes(compose, 'function uploadAttachmentFile(accountId: string, file: File, onProgress?: (progress: UploadProgressSnapshot) => void)', 'xhr reports rich progress')
assertIncludes(compose, 'const startedAt = typeof performance !==', 'upload timing starts with xhr')
assertIncludes(compose, 'const speedBytesPerSecond = event.loaded / elapsedSeconds', 'speed calculation')
assertIncludes(compose, 'remainingSeconds: speedBytesPerSecond > 0 ? remainingBytes / speedBytesPerSecond : null', 'eta calculation')

assertIncludes(types, 'uploadSpeedText?: string', 'typed speed text')
assertIncludes(types, 'uploadEtaText?: string', 'typed eta text')

assertIncludes(form, "attachment.status === 'uploading' && attachment.uploadSpeedText", 'speed text rendered while uploading')
assertIncludes(form, "attachment.status === 'uploading' && attachment.uploadEtaText", 'eta text rendered while uploading')
assertIncludes(form, '剩余 {{ attachment.uploadEtaText }}', 'remaining time copy')

console.log('attachment upload queue verification ok')

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}
