import { readFileSync } from 'node:fs'

const form = readFileSync('apps/web/src/components/compose/ComposeForm.vue', 'utf8')
const pkg = readFileSync('package.json', 'utf8')

assertIncludes(pkg, '"verify:attachment-send-blockers": "node scripts/verify-attachment-send-blockers.mjs"', 'send blocker verify script')

assertIncludes(form, 'const hasBlockingAttachments = computed(() =>', 'blocking attachment computed')
assertIncludes(form, 'const blockingAttachmentReason = computed(() => {', 'blocking reason computed')
assertIncludes(form, "attachment.status === 'queued'", 'queued attachments counted')
assertIncludes(form, "attachment.status === 'uploading'", 'uploading attachments counted')
assertIncludes(form, "attachment.status === 'scanning'", 'scanning attachments counted')
assertIncludes(form, "attachment.status === 'error'", 'failed attachments counted')
assertIncludes(form, "attachment.status === 'blocked'", 'blocked attachments counted')
assertIncludes(form, '个附件被安全扫描拦截，请移除后再发送', 'blocked copy')
assertIncludes(form, '个附件上传失败，请重试或移除', 'failed copy')
assertIncludes(form, '个附件正在上传，请等待完成', 'uploading copy')
assertIncludes(form, '个附件等待上传，请等待队列完成', 'queued copy')
assertIncludes(form, '个附件正在扫描，请稍后发送', 'scanning copy')

assertIncludes(form, 'v-if="blockingAttachmentReason"', 'blocking reason rendered')
assertIncludes(form, '{{ blockingAttachmentReason }}', 'blocking reason text displayed')
assertIncludes(form, ':title="blockingAttachmentReason || undefined"', 'disabled send button exposes reason title')
assertIncludes(form, ':disabled="!canSubmit"', 'send button remains blocked')

console.log('attachment send blockers verification ok')

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}
