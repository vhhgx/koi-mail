import { readFileSync } from 'node:fs'

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}

const zip = readFileSync('server/utils/zip.ts', 'utf8')
const moduleRoute = readFileSync('server/api/emails/[id]/attachments/download-all.get.ts', 'utf8')
const koa = readFileSync('apps/api/src/index.ts', 'utf8')
const mailDetail = readFileSync('apps/web/src/components/mail/MailDetail.vue', 'utf8')
const pkg = readFileSync('package.json', 'utf8')

assertIncludes(pkg, '"verify:download-all-attachments": "node scripts/verify-download-all-attachments.mjs"', 'download all verify script')

assertIncludes(zip, 'export function buildStoredZip', 'zip builder')
assertIncludes(zip, 'export function uniqueZipEntryName', 'unique zip names')

assertIncludes(moduleRoute, 'buildStoredZip(packaged.entries)', 'module builds zip')
assertIncludes(moduleRoute, 'manifest.json', 'module manifest')
assertIncludes(moduleRoute, 'skipped', 'module skipped attachments')
assertIncludes(moduleRoute, "setHeader(event, 'content-type', 'application/zip')", 'module zip content type')
assertIncludes(moduleRoute, "action: packaged.skipped.length ? 'attachment.download_all.partial' : 'attachment.download_all'", 'module audit success action')

assertIncludes(koa, "router.get('/api/emails/:id/attachments/download-all'", 'koa route')
assertIncludes(koa, 'buildDownloadAllAttachmentsPackage(email.attachments, MAX_ATTACHMENT_DOWNLOAD_BYTES)', 'koa package helper')
assertIncludes(koa, 'buildStoredZip(packaged.entries)', 'koa builds zip')
assertIncludes(koa, "ctx.set('content-type', 'application/zip')", 'koa zip content type')

assertIncludes(mailDetail, '下载全部', 'download all button text')
assertIncludes(mailDetail, 'function prepareDownloadAll()', 'download all action')
assertIncludes(mailDetail, 'function downloadAllAttachments()', 'download all fetch action')
assertIncludes(mailDetail, "`/api/emails/${props.selectedEmail.id}/attachments/download-all`", 'download all endpoint')

console.log('download all attachments verification ok')
