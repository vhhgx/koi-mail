import { readFileSync } from 'node:fs'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

const audit = readFileSync('docs/0721-项目功能审计与开发报告.md', 'utf8')
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
for (const phrase of [
  '审计范围与方法',
  '已完成模块',
  '本轮实现明细',
  '待完成与边界',
  '账号级同步策略',
  'OAuth 重新授权',
  'Agent 幂等与新域名确认',
  'IDEMPOTENCY_KEY_REUSED',
  '首次新收件域名',
  '远程图片持久缓存',
  '工程类型检查',
  '依赖安全',
  '当前没有已知的未完成开发项',
  '真实生产域名与真实邮箱长稳验证',
  'npm run typecheck',
  'npm run verify:release-readiness',
]) {
  assert(audit.includes(phrase), `project audit is missing: ${phrase}`)
}
for (const script of ['typecheck', 'verify:sync-policy-runtime', 'verify:route-code-splitting', 'verify:project-audit']) {
  assert(pkg.scripts[script], `package script is missing: ${script}`)
}

console.log('project audit verification ok')
