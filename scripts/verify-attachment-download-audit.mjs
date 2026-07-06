import { readFileSync } from 'node:fs'

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}

const moduleRoute = readFileSync('server/api/emails/[id]/attachments/download-all.get.ts', 'utf8')
const moduleAudit = readFileSync('server/api/admin/audit.get.ts', 'utf8')
const koa = readFileSync('apps/api/src/index.ts', 'utf8')
const pkg = readFileSync('package.json', 'utf8')

assertIncludes(pkg, '"verify:attachment-download-audit": "node scripts/verify-attachment-download-audit.mjs"', 'attachment download audit script')

assertIncludes(moduleRoute, 'await auditSuccess(event, {', 'module audit success')
assertIncludes(moduleRoute, "action: packaged.skipped.length ? 'attachment.download_all.partial' : 'attachment.download_all'", 'module download all success action')
assertIncludes(moduleRoute, 'await auditFailure(event, {', 'module audit failure')
assertIncludes(moduleRoute, "action: 'attachment.download_all'", 'module download all failure action')
assertIncludes(moduleRoute, 'packagedCount: packaged.packaged.length', 'module packaged count metadata')
assertIncludes(moduleRoute, 'skippedCount: packaged.skipped.length', 'module skipped count metadata')

assertIncludes(koa, 'await writeAuditLog(ctx, {', 'koa audit log')
assertIncludes(koa, "action: packaged.skipped.length ? 'attachment.download_all.partial' : 'attachment.download_all'", 'koa download all success action')
assertIncludes(koa, "action: 'attachment.download_all'", 'koa download all failure action')

assertIncludes(moduleAudit, "'attachment.download_all'", 'module audit category includes download all')
assertIncludes(moduleAudit, "'attachment.download_all.partial'", 'module audit category includes partial download all')
assertIncludes(koa, "'attachment.download_all'", 'koa audit category includes download all')
assertIncludes(koa, "'attachment.download_all.partial'", 'koa audit category includes partial download all')

console.log('attachment download audit verification ok')
