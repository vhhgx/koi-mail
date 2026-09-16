import { existsSync, readFileSync, readdirSync } from 'node:fs'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function assertIncludes(source, expected, label = expected) {
  assert(source.includes(expected), `missing ${label}: ${expected}`)
}

function read(path) {
  assert(existsSync(path), `${path} is missing`)
  return readFileSync(path, 'utf8')
}

const rootPkg = JSON.parse(read('package.json'))
const agentPkg = JSON.parse(read('packages/agent-cli/package.json'))
const readiness = read('docs/0707-运行态部署与AgentCLI发布收敛清单.md')
const phase5Plan = read('docs/0706-Phase5与Agent邮箱产品化开发计划.md')
const progress = read('docs/0704-邮件客户端当前进度与剩余任务.md')
const readme = read('README.md')
const deployment = read('docs/BACKUP_AND_DEPLOYMENT.md')
const envExample = read('.env.example')
const agentPackageVerifier = read('scripts/verify-agent-cli-package.mjs')
const agentMcpVerifier = read('scripts/verify-agent-mcp-mail-runtime.mjs')
const agentCliVerifier = read('scripts/verify-agent-cli-mail-commands.mjs')
const agentSkillVerifier = read('scripts/verify-lumina-mail-agent-skill.mjs')
const attachmentSummaryVerifier = read('scripts/verify-attachment-summary.mjs')
const attachmentDownloadVerifier = read('scripts/verify-attachment-download-runtime.mjs')
const pdfSendVerifier = read('scripts/verify-pdf-send-flow.mjs')
const browserVerifier = read('scripts/verify-browser-operational.mjs')
const releaseVerifier = read('scripts/verify-release-readiness.mjs')
const productionOptionalVerifier = read('scripts/verify-production-optional.mjs')
const realMailVerifier = read('scripts/verify-real-mail.mjs')
const completionAuditVerifier = read('scripts/verify-completion-audit.mjs')
const completionAudit = read('docs/0707-Phase5-Agent邮箱完成审计.md')

assert(rootPkg.scripts['verify:operational-readiness'] === 'node scripts/verify-operational-readiness.mjs', 'root verify:operational-readiness script is missing')
assert(rootPkg.scripts['verify:browser-operational'] === 'node scripts/verify-browser-operational.mjs', 'root verify:browser-operational script is missing')
assert(rootPkg.scripts['verify:release-readiness'] === 'node scripts/verify-release-readiness.mjs', 'root verify:release-readiness script is missing')
assert(rootPkg.scripts['verify:production-optional'] === 'node scripts/verify-production-optional.mjs', 'root verify:production-optional script is missing')
assert(rootPkg.scripts['verify:completion-audit'] === 'node scripts/verify-completion-audit.mjs', 'root verify:completion-audit script is missing')

for (const phrase of [
  '运行态部署与 Agent CLI 发布收敛清单',
  '必备部署参数',
  'ClamAV 接入策略',
  '附件保留与清理策略',
  'Agent CLI npm 发布前检查清单',
  '生产观测项',
  '回滚与事故处理',
  'verify:operational-readiness',
  'verify:browser-operational',
  'verify:release-readiness',
  'verify:production-optional',
  'verify:completion-audit',
]) {
  assertIncludes(readiness, phrase, `readiness doc ${phrase}`)
}

for (const envName of [
  'DATABASE_URL',
  'MAIL_SECRET',
  'APP_BASE_URL',
  'MAIL_SYNC_INTERVAL_MS',
  'DISABLE_MAIL_SCHEDULER',
  'DISABLE_MAIL_IDLE_WATCHERS',
  'LUMINA_ATTACHMENT_SCANNER',
  'LUMINA_CLAMAV_HOST',
  'LUMINA_CLAMAV_PORT',
  'LUMINA_CLAMAV_TIMEOUT_MS',
  'LUMINA_CLAMAV_FAIL_CLOSED',
]) {
  assertIncludes(envExample, `${envName}=`, `.env.example ${envName}`)
  assertIncludes(readiness, envName, `readiness doc env ${envName}`)
}

for (const phrase of [
  'docs/0707-运行态部署与AgentCLI发布收敛清单.md',
  'docs/BACKUP_AND_DEPLOYMENT.md',
  'ClamAV',
  'cleanup-report',
  'Agent CLI npm 发布前检查',
]) {
  assertIncludes(readme, phrase, `README ${phrase}`)
}

for (const phrase of [
  '0707-运行态部署与AgentCLI发布收敛清单.md',
  'verify:operational-readiness',
  'verify:agent-mcp-mail-runtime',
  'verify:attachment-summary',
  'verify:attachment-download-runtime',
  'verify:pdf-send-flow',
  'verify:release-readiness',
  'verify:browser-operational',
  'verify:production-optional',
  'verify:completion-audit',
  'LUMINA_ATTACHMENT_SCANNER=clamav',
]) {
  assertIncludes(deployment, phrase, `deployment ${phrase}`)
}

for (const phrase of [
  '运行态验证和部署收敛',
  'ClamAV/env 配置说明',
  'Agent CLI 发布前检查清单',
  '生产观测项',
  'verify:browser-operational',
  'verify:release-readiness',
  'verify:production-optional',
  'verify:completion-audit',
]) {
  assertIncludes(phase5Plan, phrase, `phase plan ${phrase}`)
}

assertIncludes(progress, '运行态验证与部署收敛', 'progress current remaining')

assert(agentPkg.name === '@lumina-mail/agent', 'Agent package name is wrong')
assert(agentPkg.bin?.['lumina-agent'] === 'dist/index.js', 'Agent package bin is wrong')
assert(agentPkg.engines?.node === '>=20', 'Agent package Node engine is wrong')
assert(Array.isArray(agentPkg.files) && agentPkg.files.includes('dist'), 'Agent package files must include dist')
assert(agentPkg.scripts?.prepack === 'npm run build', 'Agent package prepack must build')

for (const phrase of [
  'npm pack',
  'dist/index.js',
  'mode: 0o600',
  'secret-tool',
  'security',
]) {
  assertIncludes(agentPackageVerifier, phrase, `agent package verifier ${phrase}`)
}

for (const phrase of [
  'verify:agent-cli-login',
  'verify:agent-cli-mail-commands',
  'verify:agent-mcp-mail-runtime',
  'verify:lumina-mail-agent-skill',
]) {
  assert(rootPkg.scripts[phrase], `root script is missing: ${phrase}`)
}

for (const phrase of [
  "router.get('/api/admin/attachments/summary'",
]) {
  assertIncludes(attachmentSummaryVerifier, phrase, `attachment summary verifier ${phrase}`)
}

assertIncludes(agentMcpVerifier, "'tools/call'", 'Agent MCP runtime tool call')
assertIncludes(agentCliVerifier, 'lumina-agent', 'Agent CLI verifier command')
assertIncludes(agentSkillVerifier, 'safety', 'Agent Skill safety contract')
assertIncludes(attachmentDownloadVerifier, 'download-all partial audit', 'attachment download audit coverage')
assertIncludes(pdfSendVerifier, "router.post('/api/send'", 'PDF send route coverage')

for (const phrase of [
  '--headless=new',
  '/api/admin/attachments/summary',
  'byScanStatus',
  'byScanVerdict',
  'attachment-cleanup-preview-',
  'agent-auth/device/start',
  '确认授权',
  'Browser.setDownloadBehavior',
]) {
  assertIncludes(browserVerifier, phrase, `browser verifier ${phrase}`)
}

for (const phrase of [
  'verify:production-static',
  'verify:browser-operational',
  'verify:agent-mcp-mail-runtime',
  'verify:agent-cli-login',
  'verify:agent-cli-mail-commands',
  'verify:lumina-mail-agent-skill',
  'verify:attachment-summary',
  'verify:attachment-download-runtime',
  'verify:pdf-send-flow',
  'verify:operational-readiness',
  'verify:completion-audit',
  'verify:agent-cli-package',
]) {
  assertIncludes(releaseVerifier, phrase, `release verifier ${phrase}`)
}

for (const phrase of [
  'RUN_PRODUCTION_OPTIONAL',
  'VERIFY_PRODUCTION_URL',
  'RUN_REAL_MAIL',
  'verify:real-mail',
  '/api/health',
]) {
  assertIncludes(productionOptionalVerifier, phrase, `production optional verifier ${phrase}`)
}

for (const phrase of [
  'LOGIN_EMAIL',
  'LOGIN_PASSWORD',
  'LUMINA_SESSION_COOKIE',
  'x-lumina-action',
]) {
  assertIncludes(realMailVerifier, phrase, `real mail verifier ${phrase}`)
}

for (const phrase of [
  '0706 最终验收标准逐项审计',
  '无阻塞开发项',
  'verify:release-readiness',
  'verify:production-optional',
]) {
  assertIncludes(completionAudit, phrase, `completion audit doc ${phrase}`)
  assertIncludes(completionAuditVerifier, phrase, `completion audit verifier ${phrase}`)
}

for (const file of ['README.md', ...readdirSync('docs').filter((name) => name.endsWith('.md')).map((name) => `docs/${name}`)]) {
  const source = read(file)
  for (const match of source.matchAll(/npm run ([\w:-]+)/g)) {
    assert(rootPkg.scripts[match[1]], `${file} references missing npm script: ${match[1]}`)
  }
}

console.log('operational readiness verification ok')
