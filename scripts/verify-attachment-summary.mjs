import { readFileSync } from 'node:fs'

const api = readFileSync('apps/api/src/index.ts', 'utf8')
const settings = readFileSync('apps/web/src/components/settings/SettingsPanel.vue', 'utf8')

assertIncludes(api, "router.get('/api/admin/attachments/summary'", 'admin attachment summary route')
assertIncludes(api, 'await requireAdmin(ctx)', 'admin guard')
assertIncludes(api, 'prisma.mailAttachment.count()', 'total attachment count')
assertIncludes(api, "prisma.mailAttachment.count({ where: { OR: [{ content: { not: null } }, { contentPath: { not: null } }] } })", 'stored attachment count')
assertIncludes(api, "prisma.mailAttachment.count({ where: { contentType: 'application/pdf' } })", 'pdf attachment count')
assertIncludes(api, "prisma.mailAttachment.count({ where: { scanStatus: 'infected' } })", 'infected attachment count')
assertIncludes(api, "prisma.mailAttachment.count({ where: { scanStatus: 'skipped' } })", 'skipped attachment count')
assertIncludes(api, "prisma.mailAttachment.groupBy({\n      by: ['source']", 'attachment source grouping')
assertIncludes(api, 'prisma.mailAttachment.aggregate({ _sum: { size: true } })', 'attachment size aggregation')
assertIncludes(api, "prisma.auditLog.count({ where: buildAuditActionFilter(null, 'attachment_downloads') })", 'download audit count')
assertIncludes(api, 'recentDownloads: recentDownloads.map((log) => ({', 'recent download mapping')
assertIncludes(api, 'metadata: parseJsonObject(log.metadataJson)', 'download metadata parsing')

assertIncludes(settings, 'type AttachmentSummaryResponse = {', 'settings attachment summary type')
assertIncludes(settings, "useFetch<AttachmentSummaryResponse>('/api/admin/attachments/summary'", 'settings summary fetch')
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
