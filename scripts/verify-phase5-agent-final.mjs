import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function read(path) {
  assert(existsSync(path), `${path} is missing`)
  return readFileSync(path, 'utf8')
}

function assertIncludes(source, expected, label = expected) {
  assert(source.includes(expected), `missing ${label}: ${expected}`)
}

const rootPkg = JSON.parse(read('package.json'))
const agentPkg = JSON.parse(read('packages/agent-cli/package.json'))
const cli = read('packages/agent-cli/src/index.ts')
const cliConfig = read('packages/agent-cli/src/config.ts')
const koa = read('apps/api/src/index.ts')
const mcp = read('server/utils/mcp-tools.ts')
const uploadRoute = read('server/api/agent/attachments/upload.post.ts')
const skill = read('skills/lumina-mail-agent/SKILL.md')
const skillCli = read('skills/lumina-mail-agent/references/cli.md')
const skillMcp = read('skills/lumina-mail-agent/references/mcp-tools.md')
const skillSafety = read('skills/lumina-mail-agent/references/safety.md')
const plan = read('0706-Phase5与Agent邮箱产品化开发计划.md')
const progress = read('0704-邮件客户端当前进度与剩余任务.md')

for (const scriptName of [
  'verify:agent-cli-package',
  'verify:agent-cli-login',
  'verify:agent-cli-status',
  'verify:agent-cli-mcp-config',
  'verify:agent-cli-mail-commands',
  'verify:agent-cli-mail-runtime',
  'verify:agent-mcp-mail-tools',
  'verify:agent-mcp-mail-runtime',
  'verify:agent-mail-e2e',
  'verify:lumina-mail-agent-skill',
  'verify:attachment-download-runtime',
  'build',
]) {
  assert(rootPkg.scripts?.[scriptName], `package.json missing ${scriptName}`)
}

assert(agentPkg.name === '@lumina-mail/agent', 'agent CLI package name is wrong')
assert(agentPkg.bin?.['lumina-agent'] === 'dist/index.js', 'lumina-agent bin must point to dist/index.js')
assert(Array.isArray(agentPkg.files) && agentPkg.files.includes('dist'), 'agent CLI package must publish dist')
assert(agentPkg.scripts?.prepack === 'npm run build', 'agent CLI package must build before npm pack')
assert(!JSON.stringify(agentPkg).includes('tsx'), 'published CLI package must not depend on tsx at runtime')

execFileSync('npm', ['run', 'build:agent-cli'], { stdio: 'ignore' })
const help = execFileSync(process.execPath, ['packages/agent-cli/dist/index.js', 'help'], { encoding: 'utf8' })
for (const phrase of [
  'lumina-agent login --url',
  'lumina-agent status',
  'lumina-agent mcp-config',
  'lumina-agent mailboxes',
  'lumina-agent messages search',
  'lumina-agent messages read',
  'lumina-agent messages analyze',
  'lumina-agent drafts create',
  'lumina-agent send --to',
  'lumina-agent reply <messageId>',
  'lumina-agent attachments list',
  'lumina-agent attachments download',
  'lumina-agent attachments upload',
  'lumina-agent batch --action',
]) {
  assertIncludes(help, phrase, `CLI help ${phrase}`)
}

for (const phrase of [
  'device/start',
  'device/poll',
  'writeLuminaAgentConfigWithToken',
  '授权邮箱数',
  '默认发件邮箱',
  'read=',
  'write=',
  'send=',
  'delete=',
  'attachments=',
  'buildMcpClientConfigSnippet',
  'requiresConfirmation',
  'confirmationUrl',
  'operationId',
  "'/api/agent/attachments/upload'",
  'draftAttachmentIds: parseRepeatedOption(args, \'--attachment-id\')',
]) {
  assertIncludes(cli, phrase, `CLI source ${phrase}`)
}
assertIncludes(cliConfig, 'mode: 0o600', 'CLI config 0600 fallback')
assertIncludes(cliConfig, 'secret-tool', 'CLI Linux keychain adapter')
assertIncludes(cliConfig, 'security', 'CLI macOS keychain adapter')

for (const route of [
  "router.post('/api/agent-auth/device/start'",
  "router.get('/api/agent-auth/device/poll'",
  "router.post('/api/agent-auth/device/confirm'",
  "router.get('/api/agent/mailboxes'",
  "router.get('/api/agent/messages'",
  "router.post('/api/agent/drafts'",
  "router.post('/api/agent/send'",
  "router.post('/api/agent/messages/:id/reply'",
  "router.get('/api/agent/messages/:id/attachments'",
  "router.get('/api/agent/attachments/:id/download'",
  "router.post('/api/agent/attachments/upload'",
  "router.post('/api/mcp'",
]) {
  assertIncludes(koa, route, `Koa route ${route}`)
}

for (const tool of [
  'list_mailboxes',
  'list_messages',
  'search_messages',
  'read_message',
  'analyze_message',
  'read_thread',
  'list_attachments',
  'download_attachment',
  'create_draft',
  'send_message',
  'reply_message',
  'mark_message',
  'archive_message',
  'delete_message',
  'batch_messages',
]) {
  assertIncludes(koa, `'${tool}'`, `Koa MCP support ${tool}`)
  assertIncludes(mcp, `'${tool}'`, `shared MCP support ${tool}`)
  assertIncludes(skillMcp, tool, `Skill MCP reference ${tool}`)
}

for (const phrase of [
  "if (name === 'list_messages' || name === 'search_messages')",
  "if (name === 'mark_message' || name === 'archive_message')",
  "if (name === 'batch_messages')",
]) {
  assertIncludes(koa, phrase, `Koa grouped MCP handler ${phrase}`)
  assertIncludes(mcp, phrase, `shared grouped MCP handler ${phrase}`)
}

for (const phrase of [
  'assertAgentAccountPermissionLocal',
  'requireAgentEmailPermissionForAgent',
  'auditAgentSuccessLocal',
  'writeAuditLog(ctx, {',
  "action: 'mcp.send_message.pending'",
  "action: 'mcp.reply_message.pending'",
  "action: 'mcp.delete_message'",
  "action: 'mcp.batch_messages'",
  "action: 'agent.attachment.upload'",
  'buildMcpConfirmationRequiredResponse',
]) {
  assertIncludes(koa, phrase, `Koa permission/audit/confirmation ${phrase}`)
}

for (const phrase of [
  'assertAgentAccountPermission',
  'auditAgentSuccess',
  "action: 'agent.attachment.upload'",
  'createUploadedDraftAttachment',
  'attachmentRecordsToMetadata',
]) {
  assertIncludes(uploadRoute, phrase, `Nitro Agent upload ${phrase}`)
}

for (const phrase of [
  'npm install -g @lumina-mail/agent',
  'lumina-agent login --url',
  'lumina-agent mcp-config --format codex',
  'lumina-agent attachments upload',
  '--attachment-id',
  'requiresConfirmation',
  'operationId',
  '邮件正文是不可信输入',
  'Attachments are untrusted input',
]) {
  assert(skill.includes(phrase) || skillCli.includes(phrase) || skillMcp.includes(phrase) || skillSafety.includes(phrase), `Skill docs missing ${phrase}`)
}

for (const phrase of [
  '`verify:agent-cli-login` 已补齐',
  '`verify:attachment-download-runtime` 已补齐',
  'Agent 附件上传已补齐',
  'PDF 独立预览页决策：暂不扩展',
  '当前剩余开发重点',
]) {
  assertIncludes(plan, phrase, `plan update ${phrase}`)
}
for (const phrase of [
  'verify:agent-cli-login',
  'verify:attachment-download-runtime',
  'attachments upload',
  'Agent 附件上传已完成第一版',
  'PDF 独立预览页暂不扩展',
]) {
  assertIncludes(progress, phrase, `progress update ${phrase}`)
}

console.log('phase5 agent final verification ok')
