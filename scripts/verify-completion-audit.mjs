import { readFileSync } from 'node:fs'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function assertIncludes(source, expected, label = expected) {
  assert(source.includes(expected), `missing ${label}: ${expected}`)
}

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const audit = readFileSync('docs/0707-Phase5-Agent邮箱完成审计.md', 'utf8')
const plan = readFileSync('docs/0706-Phase5与Agent邮箱产品化开发计划.md', 'utf8')
const progress = readFileSync('docs/0704-邮件客户端当前进度与剩余任务.md', 'utf8')
const readiness = readFileSync('docs/0707-运行态部署与AgentCLI发布收敛清单.md', 'utf8')

assert(pkg.scripts['verify:completion-audit'] === 'node scripts/verify-completion-audit.mjs', 'root verify:completion-audit script is missing')

for (const phrase of [
  'Phase 5 与 Agent 邮箱完成审计',
  '审计结论',
  '0706 最终验收标准逐项审计',
  '用户可以通过 npm 安装 `lumina-agent`',
  '用户可以用 `lumina-agent login` 完成浏览器授权',
  '授权时可以选择邮箱和权限',
  'CLI 能显示授权邮箱、默认发件邮箱和权限状态',
  'CLI 能生成 Codex/Claude MCP 配置',
  'Agent 能通过 MCP 或 CLI 搜索、读取、分析邮件',
  'Agent 能创建草稿、发送邮件、回复邮件',
  'Agent 能列出和下载附件',
  '高风险操作必须进入确认流程',
  'Skill 能教 Agent 正确使用 CLI/MCP',
  '所有 Agent 操作都有权限检查和审计记录',
  'Phase 5 审计',
  'Agent 邮箱产品化审计',
  'Phase 6 与运行态审计',
  '无阻塞开发项',
]) {
  assertIncludes(audit, phrase, `completion audit ${phrase}`)
}

for (const command of [
  'npm run verify:release-readiness',
  'npm run verify:production-optional',
  'npm run verify:agent-cli-package',
  'npm run verify:agent-cli-login',
  'npm run verify:agent-mcp-mail-runtime',
  'npm run verify:agent-cli-mail-commands',
  'npm run verify:lumina-mail-agent-skill',
  'npm run verify:attachment-summary',
  'npm run verify:attachment-download-runtime',
  'npm run verify:pdf-send-flow',
  'npm run verify:operational-readiness',
  'npm run verify:browser-operational',
  'npm run verify:attachment-download-runtime',
]) {
  assertIncludes(audit, command, `completion audit command ${command}`)
}

for (const phrase of [
  '最终验收标准',
  '已补完成审计',
  'verify:production-optional',
]) {
  assertIncludes(plan, phrase, `plan completion status ${phrase}`)
}

for (const phrase of [
  '最终完成审计已新增',
  'verify:production-optional',
]) {
  assertIncludes(progress, phrase, `progress completion status ${phrase}`)
}

assertIncludes(readiness, 'verify:production-optional', 'readiness production optional')

console.log('completion audit verification ok')
