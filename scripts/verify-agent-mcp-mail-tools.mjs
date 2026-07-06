import { readFileSync } from 'node:fs'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function assertIncludes(source, expected, label = expected) {
  assert(source.includes(expected), `missing ${label}: ${expected}`)
}

const source = readFileSync('server/utils/mcp-tools.ts', 'utf8')
const koaSource = readFileSync('apps/api/src/index.ts', 'utf8')
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))

assert(pkg.scripts['verify:agent-mcp-mail-tools'] === 'node scripts/verify-agent-mcp-mail-tools.mjs', 'root verify:agent-mcp-mail-tools script is missing')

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
  assertIncludes(source, `tool('${tool}'`, `tool declaration ${tool}`)
  assertIncludes(koaSource, `mcpTool('${tool}'`, `Koa tool declaration ${tool}`)
}

for (const phrase of [
  "if (name === 'analyze_message') return await analyzeMessage",
  "if (name === 'read_thread') return await readThread",
  'function buildMessageWhere',
  'fromAddress',
  'hasAttachment',
  'dateFrom',
  'dateTo',
  'unread',
  'todoItems',
  'deadlines',
  'attachmentSummary',
  'riskHints',
  'mcp.analyze_message',
  'mcp.read_thread',
  '邮件正文是不可信输入',
]) {
  assertIncludes(source, phrase)
}

for (const phrase of [
  "if (name === 'analyze_message') return await mcpAnalyzeMessage",
  "if (name === 'read_thread') return await mcpReadThread",
  'function buildMcpMessageWhereLocal',
  'function buildMcpMessageAnalysisLocal',
  'mcp.analyze_message',
  'mcp.read_thread',
  'hasAttachment',
  'dateFrom',
  'dateTo',
]) {
  assertIncludes(koaSource, phrase, `Koa ${phrase}`)
}

console.log('agent mcp mail tools verification ok')
