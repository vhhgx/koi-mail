import { readApiSource } from './api-source.mjs'
import { readFileSync } from 'node:fs'

const api = readApiSource()
const settings = readFileSync('apps/web/src/components/settings/SettingsPanel.vue', 'utf8')

assertIncludes(api, "router.get('/api/admin/attachments/summary'", 'admin attachment summary route')
assertIncludes(api, 'await requireAdmin(ctx)', 'admin guard')
assertIncludes(api, 'const account = mailboxScope(admin)', 'visible mailbox scope')
assertIncludes(api, 'AND: [await visibleAuditScope(ctx)]', 'visible download audit scope')
assertIncludes(api, 'prisma.mailAttachment.count({ where: { account } })', 'total attachment count')
assertIncludes(api, "prisma.mailAttachment.count({ where: { account, OR: [{ content: { not: null } }, { contentPath: { not: null } }] } })", 'stored attachment count')
assertIncludes(api, "prisma.mailAttachment.count({ where: { account, contentType: 'application/pdf' } })", 'pdf attachment count')
assertIncludes(api, "prisma.mailAttachment.count({ where: { account, scanStatus: 'infected' } })", 'infected attachment count')
assertIncludes(api, "prisma.mailAttachment.count({ where: { account, scanStatus: 'skipped' } })", 'skipped attachment count')
assertIncludes(api, "prisma.mailAttachment.groupBy({\n        where: { account },\n        by: ['source']", 'attachment source grouping')
assertIncludes(api, 'prisma.mailAttachment.aggregate({ where: { account }, _sum: { size: true } })', 'attachment size aggregation')
assertIncludes(api, "prisma.auditLog.count({ where: downloads })", 'download audit count')
assertIncludes(api, 'recentDownloads: recentDownloads.map((log) => ({', 'recent download mapping')
assertIncludes(api, 'metadata: parseJsonObject(log.metadataJson)', 'download metadata parsing')

assertIncludes(settings, 'type AttachmentSummaryResponse = {', 'settings attachment summary type')
assertIncludes(settings, "$fetch<AttachmentSummaryResponse>('/api/admin/attachments/summary'", 'settings summary fetch')
assertIncludes(settings, 'const attachmentSummary = computed(() => attachmentSummaryData.value.summary)', 'summary computed binding')
assertIncludes(settings, 'await refreshAttachmentSummary()', 'cleanup refreshes summary')
assertIncludes(settings, 'attachmentSummary.total', 'total attachments card')
assertIncludes(settings, 'attachmentSummary.stored', 'stored attachments card')
assertIncludes(settings, 'attachmentSummary.pdf', 'pdf attachments card')
assertIncludes(settings, 'attachmentSummary.infected', 'risk attachments card')
assertIncludes(settings, 'attachmentSummary.downloadCount', 'download audit card')
assertIncludes(settings, 'attachmentSummaryData.bySource', 'source grouping badges')
assertIncludes(settings, 'attachmentSummaryData.recentDownloads', 'recent downloads list')
assertIncludes(settings, 'attachmentSourceLabel(item.source)', 'localized source label')
assertIncludes(settings, 'attachmentDownloadDetail(log)', 'download detail renderer')
assertIncludes(settings, '@click="refreshAttachmentSummary()"', 'manual summary refresh')

console.log('attachment summary verification ok')

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}
