import { createHash } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
  const { response, body } = await rpcResponse(baseUrl, token, method, params)
  if (!response.ok || body.error) {
    throw new Error(body.error?.message || body.message || `HTTP ${response.status}`)
  }
  return body.result
}

async function rpcResponse(baseUrl, token, method, params, options = {}) {
  const response = await fetch(`${baseUrl}/api/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      ...(options.idempotencyKey ? { 'idempotency-key': options.idempotencyKey } : {}),
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: options.id ?? Date.now(),
      method,
      params,
    }, null, options.indent),
  })
  const body = await response.json()
  return { response, body }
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

const dir = mkdtempSync(join(tmpdir(), 'koi-agent-mcp-runtime-'))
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
  writeFileSync(dbPath, '', { flag: 'a' })
  execFileSync('npx', ['prisma', 'db', 'push', '--skip-generate'], {
    env,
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

  const idempotencyKey = 'runtime-create-draft-0001'
  const idempotentParams = {
    name: 'create_draft',
    arguments: {
      to: 'idempotent@example.com',
      subject: 'Idempotent runtime draft',
      bodyText: 'This draft must only be created once.',
    },
  }
  const firstIdempotent = await rpcResponse(baseUrl, token, 'tools/call', idempotentParams, { idempotencyKey, id: 1001 })
  assert(firstIdempotent.response.ok && firstIdempotent.body.id === 1001, 'initial MCP request failed or returned the wrong id')
  const firstDraft = parseToolResult(firstIdempotent.body.result).draft
  assert(firstDraft?.id, 'initial MCP request returned no draft id')
  for (const retry of [{ id: 1002 }, { id: 7 }, { id: 'retry-0001' }, { id: 1001, indent: 2 }]) {
    const replay = await rpcResponse(baseUrl, token, 'tools/call', idempotentParams, { idempotencyKey, ...retry })
    const label = `MCP retry ${JSON.stringify(retry)}`
    assert(replay.response.ok, `${label} returned HTTP ${replay.response.status}`)
    assert(replay.response.headers.get('x-idempotent-replay') === 'true', `${label} was not replayed`)
    assert(replay.body.id === retry.id, `${label} returned the wrong JSON-RPC id`)
    assert(parseToolResult(replay.body.result).draft.id === firstDraft.id, `${label} returned a different draft`)
  }

  const conflictingSubject = 'Idempotent runtime edits'
  const conflicting = await rpcResponse(baseUrl, token, 'tools/call', {
    ...idempotentParams,
    arguments: { ...idempotentParams.arguments, subject: conflictingSubject },
  }, { idempotencyKey, id: 1001 })
  assert(conflicting.response.status === 409, 'reusing an idempotency key for a different request should return 409')
  assert(conflicting.body.error?.code === 'IDEMPOTENCY_KEY_REUSED', 'idempotency conflict error code is wrong')

  prisma = new PrismaClient()
  assert(await prisma.draftMessage.count({ where: { subject: idempotentParams.arguments.subject } }) === 1, 'idempotent request created duplicate drafts')
  assert(await prisma.draftMessage.count({ where: { subject: conflictingSubject } }) === 0, 'conflicting MCP request created a draft')
  await prisma.$disconnect()
  prisma = null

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
  assert(!('payload' in replyConfirm.operation) && replyConfirm.confirmationUrl, 'MCP should return a compact confirmation')

  async function agentPost(path, args, status = 200) {
    const response = await fetch(baseUrl + '/api/agent/' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify(args),
    })
    const body = await response.json()
    assert(response.status === status, 'Agent ' + path + ' returned ' + response.status + ' ' + (body.error?.message ?? ''))
    return body
  }
  const message = { to: 'send-target@example.com', subject: 'REST send', bodyText: 'Testing pending delivery' }
  const restDraft = await agentPost('drafts', message)
  assert(restDraft.draft.subject === message.subject && restDraft.accountResolution.accountId === seeded.account.id, 'Agent draft')
  const restSend = await agentPost('send', message)
  assert(restSend.requiresConfirmation && restSend.operation.payload.subject === message.subject, 'Agent pending send')
  const replyPath = 'messages/' + seeded.root.id + '/reply'
  const restReply = await agentPost(replyPath, { bodyText: 'REST reply' })
  assert(restReply.requiresConfirmation && restReply.operation.payload.inReplyTo === seeded.root.messageId, 'Agent pending reply')
  const pending = await agentPost('send', { operationId: restSend.operation.id }, 400)
  assert(pending.error.code === 'AGENT_SEND_NOT_CONFIRMED', 'Pending operation must not send')
  const mismatch = await agentPost(replyPath, { operationId: restSend.operation.id }, 403)
  assert(mismatch.error.code === 'AGENT_SEND_CONFIRMATION_MISMATCH', 'Reply and send confirmations must be distinct')

  prisma = new PrismaClient()
  await prisma.agentApp.update({
    where: { id: seeded.agent.id },
    data: { requireWriteConfirmation: false, allowWriteWithoutConfirmation: true },
  })
  await prisma.systemSetting.upsert({
    where: { key: 'allowAgentAutoExecute' },
    create: { key: 'allowAgentAutoExecute', value: 'true' },
    update: { value: 'true' },
  })
  await prisma.sentMessage.create({
    data: {
      accountId: seeded.account.id,
      to: 'known@known-domain.example',
      subject: 'Known recipient history',
      bodyText: 'History marker',
      status: 'sent',
    },
  })
  await prisma.$disconnect()
  prisma = null

  const newDomain = await callTool(baseUrl, token, 'send_message', {
    to: 'new@never-contacted.example',
    subject: 'New domain policy',
    bodyText: 'This must require confirmation.',
  })
  assert(newDomain.requiresConfirmation === true, 'first send to a new recipient domain should require confirmation')
  prisma = new PrismaClient()
  const newDomainOperation = await prisma.agentOperation.findUnique({ where: { id: newDomain.operationId } })
  const newDomainSummary = JSON.parse(newDomainOperation?.summaryJson || '{}')
  assert(newDomainSummary.risks?.some((risk) => risk.includes('never-contacted.example')), 'new-domain confirmation summary is missing the domain risk')
  await prisma.$disconnect()
  prisma = null

  let knownDomainError = ''
  try {
    await callTool(baseUrl, token, 'send_message', {
      to: 'again@known-domain.example',
      subject: 'Known domain policy',
      bodyText: 'This should pass the new-domain gate.',
    })
  } catch (error) {
    knownDomainError = error instanceof Error ? error.message : String(error)
  }
  assert(
    knownDomainError.includes('Demo account does not send') || knownDomainError.includes('演示邮箱不能发送真实邮件'),
    `known recipient domain was unexpectedly blocked: ${knownDomainError}`,
  )

  const { getRemoteImageCacheState, recordRemoteImageFailure, storeRemoteImageSuccess } = await import('../dist/api/server/utils/remote-image-cache.js')
  await storeRemoteImageSuccess('https://images.example.test/logo.png', 'image/png', Buffer.from('cached-image'))
  const freshImage = await getRemoteImageCacheState('https://images.example.test/logo.png')
  assert(freshImage.state === 'fresh' && freshImage.content.toString() === 'cached-image', 'remote image fresh cache failed')
  prisma = new PrismaClient()
  await prisma.remoteImageCache.update({
    where: { urlHash: createHash('sha256').update('https://images.example.test/logo.png').digest('hex') },
    data: { expiresAt: new Date(Date.now() - 1000) },
  })
  await prisma.$disconnect()
  prisma = null
  await recordRemoteImageFailure('https://images.example.test/logo.png', new Error('source unavailable'))
  const staleImage = await getRemoteImageCacheState('https://images.example.test/logo.png')
  assert(staleImage.state === 'stale-backoff' && staleImage.content.toString() === 'cached-image', 'remote image stale fallback failed')
  await recordRemoteImageFailure('https://images.example.test/missing.png', new Error('source unavailable'))
  const failedImage = await getRemoteImageCacheState('https://images.example.test/missing.png')
  assert(failedImage.state === 'backoff', 'remote image failure backoff was not persisted')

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
    KOI_AGENT_CONFIG: join(dir, 'agent-config.json'),
    KOI_MAIL_URL: baseUrl,
    KOI_AGENT_TOKEN: token,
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

  const uploadPath = join(dir, 'cli-upload.txt')
  writeFileSync(uploadPath, 'uploaded attachment content')
  const cliUploaded = JSON.parse(runCli(['attachments', 'upload', '--account', seeded.account.id, uploadPath, '--json'], cliEnv))
  assert(cliUploaded.attachment?.id, 'CLI attachment upload did not return an attachment id')
  assert(cliUploaded.attachment.filename === 'cli-upload.txt', 'CLI attachment upload returned wrong filename')

  const cliDraft = JSON.parse(runCli([
    'drafts',
    'create',
    '--to',
    'draft-cli@example.com',
    '--subject',
    'Runtime CLI draft',
    '--text',
    'CLI draft body',
    '--attachment-id',
    cliUploaded.attachment.id,
    '--json',
  ], cliEnv))
  assert(cliDraft.draft?.id && cliDraft.draft.subject === 'Runtime CLI draft', 'CLI draft create returned wrong draft')
  assert(cliDraft.draft.attachments?.some((attachment) => attachment.id === cliUploaded.attachment.id), 'CLI draft create did not attach uploaded attachment id')

  const cliSend = runCli(['send', '--to', 'send-cli@example.com', '--subject', 'Runtime CLI send', '--text', 'CLI send body', '--attachment-id', cliUploaded.attachment.id], cliEnv)
  assert(cliSend.includes('需要在 Koi Mail 中确认') && cliSend.includes('operationId'), 'CLI send output missing confirmation')

  const cliReply = runCli(['reply', seeded.root.id, '--text', 'CLI reply body'], cliEnv)
  assert(cliReply.includes('需要在 Koi Mail 中确认') && cliReply.includes('operationId'), 'CLI reply output missing confirmation')

  const cliBatch = runCli(['batch', '--action', 'archive', seeded.root.id, seeded.reply.id], cliEnv)
  assert(cliBatch.includes('需要在 Koi Mail 中确认') && cliBatch.includes('operationId'), 'CLI batch output missing confirmation')

  console.log('agent mcp mail runtime verification ok')
} finally {
  if (child) {
    child.kill('SIGTERM')
    await new Promise((resolve) => child.once('exit', resolve))
  }
  await prisma?.$disconnect().catch(() => undefined)
  rmSync(dir, { recursive: true, force: true })
}
