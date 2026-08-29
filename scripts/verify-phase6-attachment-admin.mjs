import { readFileSync } from 'node:fs'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function assertIncludes(source, expected, label = expected) {
  assert(source.includes(expected), `missing ${label}: ${expected}`)
}

const pkg = readFileSync('package.json', 'utf8')
const koa = readFileSync('apps/api/src/index.ts', 'utf8')
const h3Summary = readFileSync('server/api/admin/attachments/summary.get.ts', 'utf8')
const h3Cleanup = readFileSync('server/api/admin/attachments/cleanup.post.ts', 'utf8')
const h3CleanupReport = readFileSync('server/api/admin/attachments/cleanup-report.post.ts', 'utf8')
const h3Rescan = readFileSync('server/api/admin/attachments/rescan.post.ts', 'utf8')
const settingsPanel = readFileSync('apps/web/src/components/settings/SettingsPanel.vue', 'utf8')
const systemSettings = readFileSync('apps/web/src/pages/admin/system-settings.vue', 'utf8')
const audit = readFileSync('server/api/admin/audit.get.ts', 'utf8')

assertIncludes(pkg, '"verify:phase6-attachment-admin": "node scripts/verify-phase6-attachment-admin.mjs"', 'package script')

for (const source of [koa, h3Summary]) {
  assertIncludes(source, 'mailAttachment.count()', 'attachment total count')
  assertIncludes(source, "scanStatus: 'infected'", 'infected count')
  assertIncludes(source, "scanStatus: 'skipped'", 'skipped count')
  assertIncludes(source, "scanStatus: 'pending'", 'pending count')
  assertIncludes(source, "scanVerdict: 'external_scan_failed'", 'external scan failure count')
  assertIncludes(source, "scanVerdict: 'content_unavailable'", 'content unavailable count')
  assertIncludes(source, 'scannedAt: null', 'unscanned count')
  assertIncludes(source, "contentType: 'application/pdf'", 'pdf count')
  assertIncludes(source, "by: ['source']", 'group by source')
  assertIncludes(source, "by: ['scanStatus']", 'group by scan status')
  assertIncludes(source, "by: ['scanVerdict']", 'group by scan verdict')
  assertIncludes(source, 'byScanStatus', 'scan status breakdown')
  assertIncludes(source, 'byScanVerdict', 'scan verdict breakdown')
  assertIncludes(source, 'downloadCount', 'download audit count')
  assertIncludes(source, 'recentDownloads', 'recent download list')
  assertIncludes(source, 'scanner:', 'scanner status field')
  assertIncludes(source, 'ClamAV', 'ClamAV status detail')
  assertIncludes(source, "'attachment.download_all.partial'", 'download-all partial audit category')
  assertIncludes(source, "'mcp.download_attachment'", 'MCP download audit category')
}

assertIncludes(koa, "router.get('/api/admin/attachments/summary'", 'Koa attachment summary route')
assertIncludes(koa, "router.post('/api/admin/attachments/cleanup'", 'Koa attachment cleanup route')
assertIncludes(koa, "router.post('/api/admin/attachments/cleanup-report'", 'Koa attachment cleanup report route')
assertIncludes(koa, "router.post('/api/admin/attachments/rescan'", 'Koa attachment rescan route')
assertIncludes(koa, 'buildAttachmentCleanupReportLocal(result)', 'Koa cleanup report builder')
assertIncludes(koa, "action: dryRun ? 'admin.attachments.cleanup.report.preview' : 'admin.attachments.cleanup.report'", 'Koa cleanup report audit')
assertIncludes(koa, 'runAdminAttachmentRescanLocal(input)', 'Koa rescan helper')
assertIncludes(koa, "action: 'admin.attachments.rescan'", 'Koa rescan audit')
assertIncludes(h3Cleanup, 'runAttachmentRetentionCleanup({ dryRun })', 'H3 cleanup dry-run')
assertIncludes(h3Cleanup, "action: dryRun ? 'admin.attachments.cleanup.preview' : 'admin.attachments.cleanup'", 'H3 cleanup audit')
assertIncludes(h3CleanupReport, 'runAttachmentRetentionCleanup({ dryRun })', 'H3 cleanup report cleanup run')
assertIncludes(h3CleanupReport, 'buildAttachmentCleanupReport(result)', 'H3 cleanup report builder')
assertIncludes(h3CleanupReport, "action: dryRun ? 'admin.attachments.cleanup.report.preview' : 'admin.attachments.cleanup.report'", 'H3 cleanup report audit')
assertIncludes(h3CleanupReport, 'Content-Disposition', 'H3 cleanup report download header')
assertIncludes(h3Rescan, 'runAdminAttachmentRescan(input)', 'H3 rescan helper')
assertIncludes(h3Rescan, "action: 'admin.attachments.rescan'", 'H3 rescan audit')
assertIncludes(h3Rescan, "statuses: ['pending', 'skipped']", 'H3 default rescan statuses')
assertIncludes(h3Rescan, 'scanAttachmentContent', 'H3 rescan uses scanner')
assertIncludes(h3Rescan, 'inspectAttachmentPreview', 'H3 rescan updates preview metadata')

for (const phrase of [
  '/api/admin/attachments/summary',
  'attachmentSummary',
  '附件总数',
  '扫描风险',
  '下载审计',
  'ClamAV 状态',
  '未扫描记录',
  '外部扫描失败',
  '内容不可用',
  'byScanStatus',
  'byScanVerdict',
  'attachmentScanStatusLabel',
  'attachmentScanVerdictLabel',
  'attachmentScanner',
  'attachmentScannerLabel',
  '最近附件下载',
  'attachmentSummaryData.bySource',
  'runAttachmentCleanup(true)',
  'runAttachmentCleanup(false)',
  'exportAttachmentCleanupReport',
  '/api/admin/attachments/cleanup-report',
  '导出清理报告',
  'rescanAttachmentById',
  'rescanAttachmentsByStatus',
  '/api/admin/attachments/rescan',
  '手动重新扫描',
  '批量重新扫描',
]) {
  assertIncludes(settingsPanel, phrase, `settings panel ${phrase}`)
}

for (const phrase of [
  '/api/admin/attachments/cleanup',
  '预览清理',
  '执行清理',
]) {
  assertIncludes(systemSettings, phrase, `system settings page ${phrase}`)
}

assertIncludes(audit, "category === 'attachment_downloads'", 'audit attachment category')
assertIncludes(audit, "'attachment.download_all.partial'", 'audit includes download-all partial')
assertIncludes(audit, "'agent.attachment.download.pending'", 'audit includes agent pending download')

console.log('phase6 attachment admin verification ok')
