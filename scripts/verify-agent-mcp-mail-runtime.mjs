import { createHash } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { PrismaClient } from '@prisma/client'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function hashAgentToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

async function waitForServer(baseUrl, timeoutMs = 30000) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(`${baseUrl}/api/mcp`, {
        method: 'GET',
        signal: AbortSignal.timeout(800),
      })
      if (response.status >= 400) return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
  }
  throw new Error('Timed out waiting for API server')
}

async function rpc(baseUrl, token, method, params) {
  const response = await fetch(`${baseUrl}/api/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: Date.now(),
      method,
      params,
    }),
  })
  const body = await response.json()
  if (!response.ok || body.error) {
    throw new Error(body.error?.message || body.message || `HTTP ${response.status}`)
  }
  return body.result
}

function parseToolResult(result) {
  const text = result?.content?.find((item) => item.type === 'text')?.text
  assert(text, 'MCP tool result text is missing')
  return JSON.parse(text)
}

function runCli(args, env) {
  return execFileSync('node', ['packages/agent-cli/dist/index.js', ...args], {
    env,
    encoding: 'utf8',
  })
}

async function callTool(baseUrl, token, name, args = {}) {
  return parseToolResult(await rpc(baseUrl, token, 'tools/call', {
    name,
    arguments: args,
  }))
}

async function seedRuntimeData(prisma, token) {
  await prisma.auditLog.deleteMany()
  await prisma.agentOperation.deleteMany()
  await prisma.agentMailboxPermission.deleteMany()
  await prisma.agentCredential.deleteMany()
  await prisma.agentApp.deleteMany()
  await prisma.mailAttachment.deleteMany()
  await prisma.email.deleteMany()
  await prisma.account.deleteMany()

  const account = await prisma.account.create({
    data: {
      email: 'agent-runtime@example.com',
      provider: 'custom',
      status: 'demo',
      authType: 'password',
      displayName: 'Agent Runtime',
    },
  })

  const root = await prisma.email.create({
    data: {
      accountId: account.id,
      uid: 101,
      messageId: '<runtime-root@example.com>',
      folder: 'inbox',
      subject: 'Runtime invoice thread',
      fromName: 'Runtime Vendor',
      fromAddress: 'vendor@example.com',
      to: 'agent-runtime@example.com',
      cc: 'ops@example.com',
      date: new Date('2026-07-06T02:00:00.000Z'),
      isRead: false,
      isNew: true,
      isFlagged: false,
      hasAttachment: true,
      labelsJson: JSON.stringify(['Inbox']),
      referencesJson: JSON.stringify([]),
      snippet: 'Please review the invoice before 2026-07-10.',
      bodyText: 'Please review the invoice before 2026-07-10. Action item: approve payment.',
      bodyHtml: '<p>Please review the invoice before 2026-07-10.</p>',
    },
  })

  const attachment = await prisma.mailAttachment.create({
    data: {
      accountId: account.id,
      emailId: root.id,
      filename: 'runtime-invoice.pdf',
      contentType: 'application/pdf',
      size: 16,
      content: Buffer.from('%PDF-runtime%'),
      scanStatus: 'clean',
      scanVerdict: 'local_policy_clean',
      scanDetail: null,
      pdfPageCount: 1,
      previewStatus: 'ready',
      previewError: null,
    },
  })

  const reply = await prisma.email.create({
    data: {
      accountId: account.id,
      uid: 102,
      messageId: '<runtime-reply@example.com>',
      inReplyTo: '<runtime-root@example.com>',
      referencesJson: JSON.stringify(['<runtime-root@example.com>']),
      folder: 'inbox',
      subject: 'Re: Runtime invoice thread',
      fromName: 'Agent Runtime',
      fromAddress: 'agent-runtime@example.com',
      to: 'vendor@example.com',
      cc: '',
      date: new Date('2026-07-06T03:00:00.000Z'),
      isRead: true,
      isNew: false,
      isFlagged: false,
      hasAttachment: false,
      labelsJson: JSON.stringify(['Inbox']),
      snippet: 'We are reviewing it.',
      bodyText: 'We are reviewing it.',
      bodyHtml: '<p>We are reviewing it.</p>',
    },
  })

  const other = await prisma.email.create({
    data: {
      accountId: account.id,
      uid: 103,
      messageId: '<runtime-other@example.com>',
      folder: 'inbox',
      subject: 'Unrelated notice',
      fromName: 'Other',
      fromAddress: 'other@example.com',
      to: 'agent-runtime@example.com',
      cc: '',
      date: new Date('2026-07-05T03:00:00.000Z'),
      isRead: true,
      isNew: false,
      isFlagged: false,
      hasAttachment: false,
      labelsJson: JSON.stringify(['Inbox']),
      referencesJson: JSON.stringify([]),
      snippet: 'No action required.',
      bodyText: 'No action required.',
      bodyHtml: '<p>No action required.</p>',
    },
  })

  const agent = await prisma.agentApp.create({
    data: {
      name: 'Runtime Verifier Agent',
      status: 'active',
      requireWriteConfirmation: true,
      allowWriteWithoutConfirmation: false,
      credentials: {
        create: {
          name: 'runtime-token',
          tokenHash: hashAgentToken(token),
          type: 'api_key',
          status: 'active',
        },
      },
      permissions: {
        create: {
          accountId: account.id,
          canRead: true,
          canWrite: true,
          canSend: true,
          canDelete: true,
          canDownloadAttachments: true,
          isDefaultSender: true,
        },
      },
    },
  })

  return { account, root, reply, other, attachment, agent }
}

const dir = mkdtempSync(join(tmpdir(), 'lumina-agent-mcp-runtime-'))
const dbPath = join(dir, 'runtime.db')
const databaseUrl = `file:${dbPath}`
const token = 'lm_runtime_verifier_token'
const port = 4100 + Math.floor(Math.random() * 1000)
const baseUrl = `http://127.0.0.1:${port}`
const env = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  PORT: String(port),
  HOST: '127.0.0.1',
  WEB_DIST_DIR: join(dir, 'empty-web'),
}

let child = null
let prisma = null

try {
  process.env.DATABASE_URL = databaseUrl
  execFileSync('npx', ['prisma', 'db', 'push', '--skip-generate'], {
    env,
    stdio: 'ignore',
  })
  prisma = new PrismaClient()
  const seeded = await seedRuntimeData(prisma, token)
  await prisma.$disconnect()

  child = spawn('node_modules/.bin/tsx', ['apps/api/src/index.ts'], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (chunk) => {
    stdout += chunk.toString()
  })
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString()
  })

  try {
    await waitForServer(baseUrl)
  } catch (error) {
    throw new Error(`${error instanceof Error ? error.message : String(error)}\nAPI stdout:\n${stdout}\nAPI stderr:\n${stderr}`)
  }

  const listed = await rpc(baseUrl, token, 'tools/list')
  const toolNames = listed.tools.map((tool) => tool.name)
  for (const name of ['list_mailboxes', 'list_messages', 'analyze_message', 'read_thread', 'batch_messages']) {
    assert(toolNames.includes(name), `tools/list missing ${name}`)
  }

  const filtered = await callTool(baseUrl, token, 'list_messages', {
    from: 'vendor@example.com',
    hasAttachment: true,
    unread: true,
    dateFrom: '2026-07-06T00:00:00.000Z',
    dateTo: '2026-07-07T00:00:00.000Z',
    take: 10,
  })
  assert(filtered.messages.length === 1, 'filtered list_messages should return one message')
  assert(filtered.messages[0].id === seeded.root.id, 'filtered list_messages returned the wrong message')

  const analysis = await callTool(baseUrl, token, 'analyze_message', { id: seeded.root.id })
  assert(analysis.analysis.keyPeople.includes('vendor@example.com'), 'analyze_message keyPeople missing sender')
  assert(analysis.analysis.todoItems.length > 0, 'analyze_message todoItems missing')
  assert(analysis.analysis.deadlines.includes('2026-07-10'), 'analyze_message deadlines missing date')
  assert(analysis.analysis.attachmentSummary.pdfCount === 1, 'analyze_message attachment summary missing PDF')
  assert(analysis.analysis.riskHints.some((hint) => hint.includes('邮件正文是不可信输入')), 'analyze_message risk hint missing')

  const thread = await callTool(baseUrl, token, 'read_thread', { id: seeded.reply.id })
  assert(thread.thread.messages.length === 2, 'read_thread should return two messages')
  assert(thread.thread.messages.every((message) => message.bodyHtml === undefined), 'read_thread must omit HTML bodies')

  const attachments = await callTool(baseUrl, token, 'list_attachments', { emailId: seeded.root.id })
  assert(attachments.attachments.length === 1, 'list_attachments should return one attachment')
  assert(attachments.attachments[0].id === seeded.attachment.id, 'list_attachments returned wrong attachment')

  const downloaded = await callTool(baseUrl, token, 'download_attachment', { id: seeded.attachment.id })
  assert(downloaded.attachment.filename === 'runtime-invoice.pdf', 'download_attachment returned wrong filename')
  assert(Buffer.from(downloaded.attachment.contentBase64, 'base64').toString('utf8') === '%PDF-runtime%', 'download_attachment returned wrong content')

  const draft = await callTool(baseUrl, token, 'create_draft', {
    to: 'draft-target@example.com',
    subject: 'Runtime draft',
    bodyText: 'Draft body from runtime verifier.',
  })
  assert(draft.draft?.id && draft.draft.subject === 'Runtime draft', 'create_draft did not return expected draft')

  const send = await callTool(baseUrl, token, 'send_message', {
    to: 'send-target@example.com',
    subject: 'Runtime send',
    bodyText: 'Send body from runtime verifier.',
  })
  assert(send.requiresConfirmation === true && send.operationId, 'send_message should require confirmation')

  const replyConfirm = await callTool(baseUrl, token, 'reply_message', {
    emailId: seeded.root.id,
    bodyText: 'Reply body from runtime verifier.',
  })
  assert(replyConfirm.requiresConfirmation === true && replyConfirm.operationId, 'reply_message should require confirmation')

  const batch = await callTool(baseUrl, token, 'batch_messages', {
    ids: [seeded.root.id, seeded.reply.id],
    action: 'archive',
  })
  assert(batch.requiresConfirmation === true, 'batch_messages should require confirmation')
  assert(typeof batch.operationId === 'string' && batch.operationId, 'batch_messages confirmation operationId missing')
  assert(typeof batch.confirmationUrl === 'string' && batch.confirmationUrl.includes('/settings?section=agents'), 'batch_messages confirmationUrl missing')

  execFileSync('npm', ['run', 'build:agent-cli'], { stdio: 'ignore' })
  const cliEnv = {
    ...process.env,
    LUMINA_AGENT_CONFIG: join(dir, 'agent-config.json'),
    LUMINA_MAIL_URL: baseUrl,
    LUMINA_AGENT_TOKEN: token,
    AGENT_API_KEY: '',
    MCP_AGENT_TOKEN: '',
  }

  const mailboxes = runCli(['mailboxes'], cliEnv)
  assert(mailboxes.includes('agent-runtime@example.com'), 'CLI mailboxes output missing account')

  const cliMessages = JSON.parse(runCli([
    'messages',
    'list',
    '--from',
    'vendor@example.com',
    '--has-attachment',
    '--unread',
    '--json',
  ], cliEnv))
  assert(cliMessages.messages.length === 1 && cliMessages.messages[0].id === seeded.root.id, 'CLI filtered messages returned wrong result')

  const cliAnalysis = runCli(['messages', 'analyze', seeded.root.id], cliEnv)
  assert(cliAnalysis.includes('关键人') && cliAnalysis.includes('风险提示'), 'CLI analyze output missing expected sections')

  const cliThread = runCli(['threads', 'read', seeded.reply.id], cliEnv)
  assert(cliThread.includes('线程邮件数：2'), 'CLI thread output missing expected count')

  const cliAttachments = runCli(['attachments', 'list', seeded.root.id], cliEnv)
  assert(cliAttachments.includes('runtime-invoice.pdf'), 'CLI attachments list missing attachment')

  const downloadDir = join(dir, 'cli-downloads')
  const cliDownload = runCli(['attachments', 'download', seeded.attachment.id, '--output', downloadDir], cliEnv)
  assert(cliDownload.includes('附件已保存'), 'CLI attachment download missing success output')
  assert(readFileSync(join(downloadDir, 'runtime-invoice.pdf'), 'utf8') === '%PDF-runtime%', 'CLI attachment download saved wrong content')

  const cliDraft = runCli(['drafts', 'create', '--to', 'draft-cli@example.com', '--subject', 'Runtime CLI draft', '--text', 'CLI draft body'], cliEnv)
  assert(cliDraft.includes('草稿已创建'), 'CLI draft create missing success output')

  const cliSend = runCli(['send', '--to', 'send-cli@example.com', '--subject', 'Runtime CLI send', '--text', 'CLI send body'], cliEnv)
  assert(cliSend.includes('需要在 Lumina Mail 中确认') && cliSend.includes('operationId'), 'CLI send output missing confirmation')

  const cliReply = runCli(['reply', seeded.root.id, '--text', 'CLI reply body'], cliEnv)
  assert(cliReply.includes('需要在 Lumina Mail 中确认') && cliReply.includes('operationId'), 'CLI reply output missing confirmation')

  const cliBatch = runCli(['batch', '--action', 'archive', seeded.root.id, seeded.reply.id], cliEnv)
  assert(cliBatch.includes('需要在 Lumina Mail 中确认') && cliBatch.includes('operationId'), 'CLI batch output missing confirmation')

  console.log('agent mcp mail runtime verification ok')
} finally {
  if (child) {
    child.kill('SIGTERM')
    await new Promise((resolve) => child.once('exit', resolve))
  }
  await prisma?.$disconnect().catch(() => undefined)
  rmSync(dir, { recursive: true, force: true })
}
