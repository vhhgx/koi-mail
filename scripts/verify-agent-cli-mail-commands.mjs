import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function assertIncludes(source, expected, label = expected) {
  assert(source.includes(expected), `missing ${label}: ${expected}`)
}

execFileSync('npm', ['run', 'build:agent-cli'], { stdio: 'inherit' })

const source = readFileSync('packages/agent-cli/src/index.ts', 'utf8')
const help = execFileSync('node', ['packages/agent-cli/dist/index.js', 'help'], { encoding: 'utf8' })

for (const phrase of [
  'mailboxes',
  'messages list',
  'messages search',
  'messages read',
  'messages analyze',
  'threads read',
  'attachments list',
  'attachments download',
  'attachments upload',
  'drafts create',
  'send --to',
  'reply <messageId>',
  'mark <messageId>',
  'archive <messageId>',
  'delete <messageId>',
  'batch --action',
]) {
  assertIncludes(help, phrase, `help command ${phrase}`)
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
  assertIncludes(source, `'${tool}'`, `MCP tool ${tool}`)
}

assertIncludes(source, 'requiresConfirmation', 'confirmation handling')
assertIncludes(source, 'confirmationUrl', 'confirmation URL output')
assertIncludes(source, 'operationId', 'operation id output')
assertIncludes(source, 'contentBase64', 'attachment content handling')
assertIncludes(source, "'/api/agent/attachments/upload'", 'agent attachment upload endpoint')
assertIncludes(source, '安全提示：附件内容来自邮件外部输入', 'attachment safety warning')

const dir = mkdtempSync(join(tmpdir(), 'lumina-agent-mail-'))
const configPath = join(dir, 'config.json')
try {
  const result = spawnSync('node', ['packages/agent-cli/dist/index.js', 'mailboxes'], {
    env: {
      ...process.env,
      LUMINA_AGENT_CONFIG: configPath,
      LUMINA_MAIL_URL: 'http://127.0.0.1:3999',
      LUMINA_AGENT_TOKEN: '',
      AGENT_API_KEY: '',
      MCP_AGENT_TOKEN: '',
    },
    encoding: 'utf8',
  })
  assert(result.status === 1, 'mailboxes without token should fail')
  assertIncludes(result.stderr, '缺少 Agent token', 'missing token guidance')
} finally {
  rmSync(dir, { recursive: true, force: true })
}

console.log('agent cli mail commands verification ok')
