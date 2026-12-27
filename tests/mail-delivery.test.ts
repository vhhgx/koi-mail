import { vi, it, expect, afterAll } from 'vitest'
import { randomUUID } from 'node:crypto'
import { prisma as p } from '../server/utils/prisma'
import { deleteConfirmedAgentMessage, updateAgentMessageState } from '../apps/api/src/modules/agents/messages'
import {
  recoverInterruptedDeliveries,
  sendMail,
  retrySentMessage,
  syncAccount,
  syncRemoteEmailState,
} from '../server/utils/real-mail'
import { runRetryJob } from '../server/utils/retry-runner'
import { enqueueRetryJob } from '../server/utils/retry-queue'
import { sentMessageInclude, serializeSentMessage } from '../server/utils/sent-messages'
import { replaceEmailAttachments, readStoredAttachmentContent } from '../server/utils/attachments'
import { runAttachmentRetentionCleanup } from '../server/utils/attachment-retention'
import { getCachedSystemSettings } from '../server/utils/system-settings'
const temp = await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { execFileSync } = await import('node:child_process')
  const dir = mkdtempSync(join(tmpdir(), 'koi-mail-test-'))
  vi.stubEnv('DATABASE_URL', 'file:' + join(dir, 'mail.db'))
  vi.stubEnv('ATTACHMENT_STORAGE_DIR', join(dir, 'files'))
  vi.stubEnv('KOI_ATTACHMENT_SCANNER', 'local')
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
    env: process.env,
    stdio: 'pipe',
  })
  return dir
})
afterAll(async () => {
  await p.$disconnect()
  const { rmSync } = await import('node:fs')
  rmSync(temp, { recursive: true, force: true })
  vi.unstubAllEnvs()
})
const fake = vi.hoisted(() => ({
  deliver: vi.fn(),
  flag: vi.fn(),
  removeFlag: vi.fn(),
  fetchHeaders: vi.fn(() => ({ uid: 7, flags: [] as string[], size: 110 })),
  move: vi.fn(),
  search: vi.fn(() => [7]),
  fetchBody: vi.fn(),
}))
vi.mock('../server/utils/url-safety', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../server/utils/url-safety')>()),
  safeHttpRequest: vi.fn(),
}))
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail: fake.deliver }) } }))
vi.mock('imapflow', () => ({
  ImapFlow: class {
    on() {}
    async connect() {}
    close() {}
    async list() {
      return []
    }
    async getMailboxLock() {
      return { release() {} }
    }
    folder = ''
    async mailboxOpen(folder: string) {
      this.folder = folder
      return { uidValidity: 2, uidNext: 8 }
    }
    async *fetch() {
      yield fake.fetchHeaders()
    }
    async search() {
      return fake.search()
    }
    async fetchOne() {
      return fake.fetchBody()
    }
    async append() {
      return true
    }
    async messageMove(...args: unknown[]) {
      return fake.move(...args)
    }
    async messageFlagsAdd(uid: string, flags: string[]) {
      return fake.flag(this.folder, uid, flags)
    }
    async messageFlagsRemove(uid: string, flags: string[]) {
      return fake.removeFlag(this.folder, uid, flags)
    }
  },
}))
async function account() {
  const a = await p.account.create({
    data: {
      email: randomUUID() + '@example.invalid',
      status: 'connected',
      provider: 'custom',
      host: 'imap.example.invalid',
      port: 993,
      username: 'tester',
      smtpHost: 'smtp.example.invalid',
      smtpPort: 465,
    },
  })
  return a.id
}
fake.move.mockImplementation(() => ({ uidValidity: 2, uidMap: new Map([[7, 82]]) }))
async function adminId() {
  return (
    await p.user.create({ data: { email: randomUUID() + '@example.invalid', role: 'admin', passwordHash: 'unused' } })
  ).id
}
const message = (accountId: string) => ({
  accountId,
  to: 'target@example.invalid',
  subject: 'test',
  bodyText: 'only a test',
})
const oldMessage = (accountId: string, folder = 'INBOX') => ({
  accountId,
  folder,
  remoteFolder: 'INBOX',
  uidValidity: '1',
  uid: 7,
  messageId: '<old@example.invalid>',
  subject: 'old title',
  fromAddress: 'old@example.invalid',
  to: 'test@example.invalid',
  date: new Date(),
  bodyText: 'old body',
})
fake.deliver.mockImplementation(async () => ({ messageId: '<' + randomUUID() + '@example.invalid>' }))
it('persists mixed RCPT replies and narrows the envelope after each partial submission', async () => {
  const accountId = await account()
  const input = { ...message(accountId), cc: 'copy@example.invalid', bcc: 'hidden@example.invalid' }
  const id = '<partial@example.invalid>'
  fake.deliver.mockClear()
  fake.deliver.mockResolvedValueOnce({
    messageId: id, accepted: [input.to], rejected: [input.cc, input.bcc],
    rejectedErrors: [{ recipient: input.cc, responseCode: 450, response: '450 try later' }],
  }).mockResolvedValueOnce({
    messageId: id, accepted: [input.cc],
    rejectedErrors: [{ recipient: input.bcc, responseCode: 550, message: 'no mailbox' }],
  }).mockResolvedValueOnce({ messageId: id, accepted: [input.bcc], rejected: [] })

  const first = await sendMail(input)
  expect(first).toMatchObject({ ok: false, partial: true, warning: expect.stringContaining(input.cc) })
  const where = { id: first.sentMessageId }
  const read = async () => serializeSentMessage(await p.sentMessage.findUniqueOrThrow({ where, include: sentMessageInclude }))
  expect(await read()).toMatchObject({
    status: 'partial', pendingRecipients: [input.cc, input.bcc],
    attempts: [{ status: 'partial', recipients: {
      accepted: [input.to], rejected: [input.cc, input.bcc],
      rejectedErrors: [{ recipient: input.cc, responseCode: 450, message: '450 try later' }],
    } }],
  })
  expect(await p.syncLog.count({ where: { accountId, mode: 'send', status: 'partial' } })).toBe(1)
  expect(await retrySentMessage(where.id)).toMatchObject({ ok: false, partial: true })
  expect(fake.deliver.mock.calls[1][0]).toMatchObject({
    to: input.to, cc: input.cc, bcc: input.bcc, envelope: { to: [input.cc, input.bcc] },
  })
  expect(await retrySentMessage(where.id)).toMatchObject({ ok: true, partial: false })
  expect(fake.deliver.mock.calls[2][0].envelope.to).toEqual([input.bcc])
  const final = await read()
  expect(final).toMatchObject({ status: 'sent', pendingRecipients: [] })
  expect(final.attempts).toHaveLength(3)
  expect(final.attempts).toContainEqual(expect.objectContaining({
    status: 'success', recipients: { accepted: [input.bcc], rejected: [], rejectedErrors: [] },
  }))
  await expect(retrySentMessage(where.id)).rejects.toThrow()
  expect(fake.deliver).toHaveBeenCalledTimes(3)
})

it.each(['resolve', 'reject'])('records all recipients rejected on SMTP %s without appending', async (kind) => {
  const accountId = await account()
  const input = message(accountId)
  const replies = { accepted: [], rejected: [input.to], rejectedErrors: [{ recipient: input.to, responseCode: 550 }] }
  if (kind === 'resolve') fake.deliver.mockResolvedValueOnce(replies)
  else fake.deliver.mockRejectedValueOnce(Object.assign(new Error('all rejected'), replies))
  await expect(sendMail(input)).rejects.toMatchObject({
    data: { code: 'SMTP_RECIPIENTS_REJECTED', details: { recipients: { accepted: [], rejected: [input.to] } } },
  })
  const saved = await p.sentMessage.findFirstOrThrow({ where: { accountId }, include: { attempts: true } })
  expect(saved).toMatchObject({ status: 'error', messageId: null, attempts: [{ status: 'error' }] })
  expect(JSON.parse(saved.attempts[0].recipientResultJson!)).toMatchObject(replies)
  expect(await p.retryJob.count({ where: { accountId, type: 'mail.appendSent' } })).toBe(0)
})

it('keeps earlier acceptances out of queued retries after a rejected retry and failed IMAP append', async () => {
  const accountId = await account()
  await p.account.update({ where: { id: accountId }, data: { host: null } })
  const input = { ...message(accountId), senderUserId: await adminId(), cc: 'later@example.invalid' }
  fake.deliver.mockClear()
  fake.deliver.mockResolvedValueOnce({
    messageId: '<mixed@example.invalid>', accepted: [input.to], rejected: [input.cc],
  }).mockRejectedValueOnce(Object.assign(new Error('all rejected'), { rejected: [input.cc] }))
  const first = await sendMail(input)
  const appendJob = await p.retryJob.findFirstOrThrow({ where: { accountId, type: 'mail.appendSent' } })
  await expect(runRetryJob(appendJob.id)).rejects.toThrow()
  expect(fake.deliver).toHaveBeenCalledTimes(1)
  await expect(retrySentMessage(first.sentMessageId)).rejects.toThrow()
  expect(await p.sentMessage.findUniqueOrThrow({ where: { id: first.sentMessageId } })).toMatchObject({
    status: 'partial', pendingRecipientsJson: JSON.stringify([input.cc]),
  })
  const job = await p.retryJob.findFirstOrThrow({ where: { accountId, type: 'mail.send' } })
  await runRetryJob(job.id)
  expect(fake.deliver.mock.calls.slice(1).map(([mail]) => mail.envelope.to)).toEqual([[input.cc], [input.cc]])
})

it('post-delivery write failure', async () => {
  const accountId = await account()
  fake.deliver.mockClear()
  await p.$executeRawUnsafe(
    "CREATE TRIGGER fail_once BEFORE UPDATE ON Account WHEN NEW.status='connected' AND NEW.id='" +
      accountId +
      "' BEGIN SELECT RAISE(ABORT,'simulated local failure'); END",
  )
  try {
    expect((await sendMail(message(accountId))).ok).toBe(true)
  } finally {
    await p.$executeRawUnsafe('DROP TRIGGER fail_once')
  }
  expect(await p.retryJob.count({ where: { accountId, type: 'mail.send' } })).toBe(0)
  expect(await p.sentMessage.count({ where: { accountId, status: 'sent' } })).toBe(1)
  expect(fake.deliver).toHaveBeenCalledTimes(1)
})
it('same failed message retried concurrently', async () => {
  const accountId = await account()
  const m = await p.sentMessage.create({
    data: { ...message(accountId), status: 'error', senderUserId: await adminId() },
  })
  const j = await enqueueRetryJob({ type: 'mail.send', accountId, dedupeKey: 'mail.send:' + m.id, targetId: m.id })
  fake.deliver.mockClear()
  let unlock!: () => void
  const block = new Promise<void>((resolve) => {
    unlock = resolve
  })
  fake.deliver.mockImplementationOnce(async () => {
    await block
    return { messageId: '<first@example.invalid>' }
  })
  const first = runRetryJob(j.id)
  await vi.waitFor(() => expect(fake.deliver).toHaveBeenCalledTimes(1))
  try {
    await expect(retrySentMessage(m.id)).rejects.toThrow()
  } finally {
    unlock()
    await first
  }
  expect(fake.deliver).toHaveBeenCalledTimes(1)
})
it('append-only failure', async () => {
  const accountId = await account()
  await p.account.update({ where: { id: accountId }, data: { host: null } })
  const sent = await sendMail(message(accountId))
  const job = await p.retryJob.findFirstOrThrow({ where: { accountId, type: 'mail.appendSent' } })
  await expect(runRetryJob(job.id)).rejects.toThrow()
  expect((await p.retryJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe('pending')
  expect((await p.sentMessage.findUniqueOrThrow({ where: { id: sent.sentMessageId } })).status).toBe('sent-local')
})
it('uid validity reset', async () => {
  const accountId = await account()
  await p.syncCursor.create({ data: { accountId, folder: 'INBOX', lastUid: 7, uidValidity: '1' } })
  const m = await p.email.create({ data: oldMessage(accountId) })
  fake.fetchBody.mockReturnValueOnce({
    source: Buffer.from(
      'From: new@example.invalid\r\nSubject: new title\r\nMessage-ID: <new@example.invalid>\r\n\r\nnew body',
    ),
  })
  const r = await syncAccount(accountId)
  expect(r.ok).toBe(true)
  const mixed = await p.email.findUniqueOrThrow({ where: { id: m.id } })
  expect(mixed.subject).toBe('old title')
  expect(mixed.bodyText).toBe('old body')
  expect(await p.email.count({ where: { accountId, subject: 'new title', uidValidity: '2' } })).toBe(1)
})
it('missing body keeps cursor', async () => {
  const accountId = await account()
  fake.fetchBody.mockReturnValueOnce(false)
  const r = await syncAccount(accountId)
  expect(r.ok).toBe(false)
  expect(await p.syncCursor.count({ where: { accountId } })).toBe(0)
})
it('move then flag', async () => {
  const accountId = await account()
  const m = await p.email.create({ data: { ...oldMessage(accountId, 'Archive'), uidValidity: '2' } })
  expect((await syncRemoteEmailState(m.id, { sourceFolder: 'INBOX', folder: 'Archive' })).ok).toBe(true)
  await syncRemoteEmailState(m.id, { isFlagged: true })
  expect(fake.flag.mock.calls[0][1]).toBe('82')
})
it('retries a rejected IMAP flag write and preserves the agent changes through an archive sync', async () => {
  const accountId = await account()
  const { id } = await p.email.create({ data: { ...oldMessage(accountId), uidValidity: '2', isNew: true } })
  const flags = { isRead: true, isFlagged: true }
  fake.flag.mockClear().mockReturnValueOnce(false)
  expect(await updateAgentMessageState(id, accountId, flags)).toMatchObject({
    ok: false, error: expect.stringContaining('\\Seen'),
  })
  const job = await p.retryJob.findFirstOrThrow({ where: { type: 'mail.remoteState', targetId: id } })
  expect(job.status).toBe('pending')
  expect(JSON.parse(job.payloadJson!)).toEqual(flags)
  fake.flag.mockClear()
  expect(await runRetryJob(job.id)).toMatchObject({ job: { status: 'success' } })

  expect(await updateAgentMessageState(id, accountId, { folder: 'Archive' })).toMatchObject({ ok: true, folder: 'Archive' })
  expect(await deleteConfirmedAgentMessage(id, accountId, 'Archive')).toMatchObject({ ok: true })
  expect(fake.flag.mock.calls).toEqual([
    ['INBOX', '7', ['\\Seen']],
    ['INBOX', '7', ['\\Flagged']],
    ['Archive', '82', ['\\Deleted']],
  ])

  // MOVE preserves the source flags. Replay only what the IMAP client actually stored.
  fake.fetchHeaders.mockReturnValueOnce({ uid: 82, flags: fake.flag.mock.calls.flatMap(call => call[2]), size: 110 })
  fake.fetchBody.mockReturnValueOnce({ source: Buffer.from('Message-ID: <old@example.invalid>\r\n\r\nold body') })
  expect(await syncAccount(accountId, 'manual', { folder: 'Archive' })).toMatchObject({
    ok: true, lastUid: 82, newCount: 0,
  })
  expect(await p.email.findUniqueOrThrow({ where: { id } })).toMatchObject({
    ...flags, isDeleted: true, isNew: false, folder: 'Archive', remoteFolder: 'Archive', uid: 82,
  })

  const reset = { isRead: false, isFlagged: false, isDeleted: false }
  expect(await updateAgentMessageState(id, accountId, reset)).toMatchObject({ ok: true })
  expect(fake.removeFlag.mock.calls).toEqual([
    ['Archive', '82', ['\\Seen']],
    ['Archive', '82', ['\\Flagged']],
    ['Archive', '82', ['\\Deleted']],
  ])
})
it('scheduled delivery requires the original actor', async () => {
  const accountId = await account()
  const owner = await p.user.create({ data: { email: randomUUID() + '@example.invalid', passwordHash: 'unused' } })
  const m = await p.sentMessage.create({
    data: { ...message(accountId), status: 'scheduled', scheduledAt: new Date(), scheduledByUserId: owner.id },
  })
  await p.user.delete({ where: { id: owner.id } })
  const due = await p.sentMessage.findFirstOrThrow({
    where: { id: m.id, status: 'scheduled', scheduledAt: { lte: new Date() } },
  })
  expect(due.scheduledByUserId).toBeNull()
  await expect(retrySentMessage(m.id, { scheduled: true })).rejects.toThrow()
})
it('attachment retention', async () => {
  const accountId = await account()
  const m = await p.email.create({ data: oldMessage(accountId) })
  const size = 9 * 1024 * 1024
  await replaceEmailAttachments(m.id, accountId, [
    { content: Buffer.alloc(size), filename: 'f.txt', contentType: 'text/plain', size },
  ])
  const r = await runAttachmentRetentionCleanup({
    now: new Date(Date.now() + 86400000 * 45),
    settings: {
      ...getCachedSystemSettings(),
      maxAttachmentDownloadBytes: 5000000,
      oversizedAttachmentContentTtlDays: 30,
    },
  })
  const record = await p.mailAttachment.findFirstOrThrow({ where: { emailId: m.id } })
  expect(record.contentPath).toBeNull()
  expect(r.oversizedIncomingContent.count).toBe(1)
  expect(await readStoredAttachmentContent(record)).toBeNull()
})
it('retry for a scheduled message', async () => {
  const accountId = await account()
  const m = await p.sentMessage.create({
    data: { ...message(accountId), status: 'scheduled', scheduledAt: new Date(Date.now() + 86400000) },
  })
  fake.deliver.mockClear()
  await expect(retrySentMessage(m.id)).rejects.toThrow()
  await expect(retrySentMessage(m.id, { scheduled: true })).rejects.toThrow()
  expect(fake.deliver).not.toHaveBeenCalled()
})
it('retry a reply', async () => {
  const accountId = await account()
  fake.deliver.mockClear()
  fake.deliver.mockRejectedValueOnce(Object.assign(new Error('temporary smtp failure'), { command: 'DATA', responseCode: 451 }))
  await expect(
    sendMail({
      ...message(accountId),
      senderUserId: await adminId(),
      attachments: [
        {
          filename: 'sample.txt',
          contentType: 'text/plain',
          content: Buffer.from('hello'),
          size: 5,
          contentBase64: 'aGVsbG8=',
        },
      ],
      inReplyTo: '<thread@example.invalid>',
      references: ['<thread@example.invalid>'],
    }),
  ).rejects.toThrow()
  const job = await p.retryJob.findFirstOrThrow({ where: { accountId, type: 'mail.send' } })
  await runRetryJob(job.id)
  expect(fake.deliver.mock.calls[1][0].attachments).toEqual(fake.deliver.mock.calls[0][0].attachments)
  expect(fake.deliver.mock.calls[1][0].inReplyTo).toBe('<thread@example.invalid>')
  expect(fake.deliver.mock.calls[1][0].references).toEqual(['<thread@example.invalid>'])
})
it('includes OAuth accounts without a password in the shared sync filter', async () => {
  const { syncableAccounts } = await import('../server/utils/real-mail')
  const id = await account()
  await p.account.update({ where: { id }, data: { authType: 'oauth', password: null } })
  expect(await p.account.count({ where: { id, ...syncableAccounts } })).toBe(1)
})
it('closes reminders after an inbox reply', async () => {
  const accountId = await account()
  const sent = await p.sentMessage.create({
    data: { ...message(accountId), messageId: '<start@example.invalid>', followUpStatus: 'pending' },
  })
  fake.fetchBody.mockReturnValueOnce({
    source: Buffer.from(
      'From: new@example.invalid\r\nSubject: reply\r\nMessage-ID: <reply@example.invalid>\r\nIn-Reply-To: <start@example.invalid>\r\n\r\nreply',
    ),
  })
  expect((await syncAccount(accountId)).ok).toBe(true)
  expect((await p.sentMessage.findUniqueOrThrow({ where: { id: sent.id } })).followUpStatus).toBe('replied')
})

it('retries a rejected scheduled submission and preserves one attempt per delivery', async () => {
  const accountId = await account()
  const owner = await adminId()
  const m = await p.sentMessage.create({
    data: {
      ...message(accountId),
      scheduledAt: new Date(),
      status: 'scheduled',
      scheduledByUserId: owner,
      followUpDelayMs: 60000,
      inReplyTo: '<ref@example.invalid>',
      referencesJson: '["<ref@example.invalid>"]',
    },
  })
  fake.deliver.mockClear()
  const reject = Object.assign(new Error('temporary error'), { responseCode: 450 })
  fake.deliver.mockRejectedValueOnce(reject).mockRejectedValueOnce(reject)
  await expect(retrySentMessage(m.id, { scheduled: true })).rejects.toThrow()
  const job = await p.retryJob.findFirstOrThrow({ where: { targetId: m.id, type: 'mail.send' } })
  await expect(runRetryJob(job.id)).rejects.toThrow()
  expect((await p.retryJob.findUniqueOrThrow({ where: { id: job.id } })).attemptCount).toBe(1)
  await runRetryJob(job.id)
  const delivered = await p.sentMessage.findUniqueOrThrow({ where: { id: m.id }, include: { attempts: true } })
  expect(delivered.attempts).toHaveLength(3)
  expect(delivered.followUpAt!.getTime() - delivered.sentAt.getTime()).toBe(60000)
  expect(fake.deliver.mock.calls[2][0].inReplyTo).toBe('<ref@example.invalid>')
})
it.each([
  Object.assign(new Error('timeout'), { code: 'ETIMEDOUT', command: 'DATA' }),
  new Error('no SMTP result'),
])('does not resend after ambiguous delivery or a worker crash: %s', async (failure) => {
  const accountId = await account()
  fake.deliver.mockClear()
  fake.deliver.mockRejectedValueOnce(failure)
  await expect(sendMail(message(accountId))).rejects.toThrow()
  const m = await p.sentMessage.findFirstOrThrow({ where: { accountId } })
  expect(m.status).toBe('unknown')
  await expect(retrySentMessage(m.id)).rejects.toThrow()
  await p.sentMessage.create({ data: { ...message(accountId), status: 'sending', deliveryStartedAt: new Date(0) } })
  await recoverInterruptedDeliveries()
  expect(await p.sentMessage.count({ where: { accountId, status: 'unknown' } })).toBe(2)
  expect(await p.retryJob.count({ where: { accountId } })).toBe(0)
  expect(fake.deliver).toHaveBeenCalledTimes(1)
})
it('recovers a partial append and refuses an unrestricted retry if its envelope is lost', async () => {
  const accountId = await account()
  const cc = 'retry@example.invalid'
  const saved = await p.sentMessage.create({ data: {
    ...message(accountId), cc, status: 'appending', messageId: '<before-crash@example.invalid>',
    deliveryStartedAt: new Date(0), pendingRecipientsJson: JSON.stringify([cc]),
  } })
  fake.deliver.mockClear()
  await recoverInterruptedDeliveries()
  const where = { id: saved.id }
  expect(await p.sentMessage.findUniqueOrThrow({ where })).toMatchObject({ status: 'partial' })
  await p.sentMessage.update({ where, data: { pendingRecipientsJson: null } })
  await expect(retrySentMessage(saved.id)).rejects.toMatchObject({ data: { code: 'SENT_RECIPIENTS_UNKNOWN' } })
  expect(fake.deliver).not.toHaveBeenCalled()
})

it('pauses automatic submission if the sender or agent grant is missing', async () => {
  const accountId = await account()
  fake.deliver.mockClear()
  for (const sender of [{}, { senderUserId: await adminId(), senderAgentAppId: 'removed' }]) {
    const m = await p.sentMessage.create({ data: { ...message(accountId), status: 'error', ...sender } })
    await expect(retrySentMessage(m.id, { jobType: 'mail.send' })).rejects.toThrow()
  }
  expect(fake.deliver).not.toHaveBeenCalled()
})
it('keeps the original folder if MOVE failed and suspends flags without a UID mapping', async () => {
  for (const moved of [false, {}]) {
    const accountId = await account()
    const m = await p.email.create({ data: { ...oldMessage(accountId, 'Archive'), uidValidity: '2' } })
    fake.move.mockReturnValueOnce(moved)
    fake.flag.mockClear()
    const result = await syncRemoteEmailState(m.id, { folder: 'Archive', sourceFolder: 'INBOX' })
    expect(result.ok).toBe(Boolean(moved))
    const stored = await p.email.findUniqueOrThrow({ where: { id: m.id } })
    expect(stored.folder).toBe(moved ? 'Archive' : 'INBOX')
    if (moved) {
      expect(stored.remoteFolder).toBeNull()
      expect((await syncRemoteEmailState(m.id, { isFlagged: true })).ok).toBe(false)
      expect(fake.flag).not.toHaveBeenCalled()
    }
  }
})
it('skips an expunged message only after a successful empty UID search', async () => {
  const accountId = await account()
  fake.fetchBody.mockReturnValueOnce(false)
  fake.search.mockReturnValueOnce([])
  expect((await syncAccount(accountId)).ok).toBe(true)
  expect((await p.syncCursor.findFirstOrThrow({ where: { accountId } })).lastUid).toBe(7)
})

it('migrates a matching Lumina fingerprint, rejects a wrong key and restores a v1 backup', async () => {
  const { assertMailSecretConsistency } = await import('../server/utils/mail-secret-check')
  const { encryptSecret, getMailSecretFingerprint } = await import('../server/utils/crypto')
  const { importUserData } = await import('../server/utils/data-transfer')
  const { createHash } = await import('node:crypto')
  const secret = randomUUID()
  vi.stubEnv('MAIL_SECRET', secret)
  vi.stubEnv('NODE_ENV', 'production')
  const id = await account()
  await p.account.update({ where: { id }, data: { password: encryptSecret('fixture') } })
  const key = '__internal.mailSecretFingerprint'
  const value = createHash('sha256')
    .update('lumina-mail-secret-fingerprint:v1:' + secret)
    .digest('hex')
  await p.systemSetting.create({ data: { key, value } })
  expect((await assertMailSecretConsistency()).status).toBe('ok')
  expect((await p.systemSetting.findUniqueOrThrow({ where: { key } })).value).toBe(getMailSecretFingerprint())
  vi.stubEnv('MAIL_SECRET', randomUUID())
  await expect(assertMailSecretConsistency()).rejects.toThrow('fingerprint mismatch')
  vi.stubEnv('NODE_ENV', 'test')
  vi.stubEnv('MAIL_SECRET', secret)
  const user = await p.user.findUniqueOrThrow({ where: { id: await adminId() } })
  const email = 'old@example.invalid'
  const payload = {
    app: 'lumina-mail',
    schemaVersion: 1,
    data: { accounts: [{ email, provider: 'custom', host: 'imap.example.invalid' }] },
  }
  expect((await importUserData({ user, payload })).modules.accounts?.created).toBe(1)
  expect(await p.account.findUnique({ where: { email } })).toBeNull()
  await importUserData({ user, payload, dryRun: false })
  expect((await p.account.findUniqueOrThrow({ where: { email } })).host).toBe('imap.example.invalid')
})

it('uses the saved API key only for the configured AI endpoint', async () => {
  const { saveAiConfig, testAiConnection, fetchAvailableAiModels } = await import('../server/utils/ai-service')
  const { safeHttpRequest } = await import('../server/utils/url-safety')
  const userId = await adminId()
  const key = randomUUID()
  await saveAiConfig({ baseUrl: 'https://first.example.invalid/v1', apiKey: key, model: 'test' }, userId)
  const request = vi.mocked(safeHttpRequest)
  request.mockResolvedValue({
    status: 200,
    body: '{"data":[{"id":"test"}]}',
    privateTarget: false,
    contentType: 'application/json',
  })
  await testAiConnection({}, userId)
  expect(request.mock.lastCall?.[1]?.headers).toMatchObject({ authorization: 'Bearer ' + key })
  const other = { baseUrl: 'https://other.example.invalid/v1' }
  await testAiConnection(other, userId)
  expect(request.mock.lastCall?.[1]?.headers).not.toHaveProperty('authorization')
  await fetchAvailableAiModels(other, userId)
  expect(request.mock.lastCall?.[1]?.headers).not.toHaveProperty('authorization')
})

it('permits a retry after a confirmed pre-delivery connection failure', async () => {
  const accountId = await account()
  fake.deliver.mockRejectedValueOnce(Object.assign(new Error('connection failed'), { command: 'CONN' }))
  await expect(sendMail(message(accountId))).rejects.toThrow('connection failed')
  const m = await p.sentMessage.findFirstOrThrow({ where: { accountId } })
  expect(m.status).toBe('error')
  expect(await p.retryJob.count({ where: { accountId, targetId: m.id, type: 'mail.send' } })).toBe(1)
})
