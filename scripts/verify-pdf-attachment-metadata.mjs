import { readApiSource } from './api-source.mjs'
import { readFileSync } from 'node:fs'

function assertIncludes(source, needle, label) {
  if (!source.includes(needle)) {
    throw new Error(`Missing ${label}: ${needle}`)
  }
}

const schema = readFileSync('prisma/schema.prisma', 'utf8')
const attachments = readFileSync('server/utils/attachments.ts', 'utf8')
const api = readApiSource()
const types = readFileSync('apps/web/src/types/mail.ts', 'utf8')
const compose = readFileSync('apps/web/src/components/compose/ComposeForm.vue', 'utf8')
const detail = readFileSync('apps/web/src/components/mail/MailDetail.vue', 'utf8')

assertIncludes(schema, 'pdfPageCount   Int?', 'pdf page count schema field')
assertIncludes(schema, 'previewStatus  String?', 'preview status schema field')
assertIncludes(schema, 'previewError   String?', 'preview error schema field')

assertIncludes(attachments, 'export function inspectAttachmentPreview', 'shared preview metadata helper')
assertIncludes(attachments, 'function extractPdfPageCount', 'shared pdf page parser')
assertIncludes(attachments, 'pdfPageCount: record.pdfPageCount', 'shared metadata maps pdf page count')
assertIncludes(attachments, 'previewStatus: record.previewStatus', 'shared metadata maps preview status')
assertIncludes(attachments, 'previewError: record.previewError', 'shared metadata maps preview error')

assertIncludes(api, 'function inspectAttachmentPreviewLocal', 'koa preview metadata helper')
assertIncludes(api, 'pdfPageCount: typeof attachment.pdfPageCount ===', 'koa maps pdf page count')
assertIncludes(api, 'previewStatus: typeof attachment.previewStatus ===', 'koa maps preview status')

assertIncludes(types, 'pdfPageCount?: number | null', 'web types include pdf page count')
assertIncludes(types, 'previewStatus?: string | null', 'web types include preview status')
assertIncludes(types, 'previewError?: string | null', 'web types include preview error')

assertIncludes(compose, 'attachmentPreviewLabel(attachment)', 'compose displays preview metadata')
assertIncludes(compose, "attachment.previewStatus !== 'error'", 'compose blocks failed preview link')
assertIncludes(detail, 'const attachmentGroups = computed', 'mail detail groups attachments')
assertIncludes(detail, '{{ attachmentPreviewLabel(attachment) }}', 'mail detail displays pdf metadata badge')
assertIncludes(detail, 'attachment.previewError', 'mail detail displays preview error')

console.log('pdf attachment metadata verification ok')
