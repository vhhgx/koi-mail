// Streamed to Node inside the runner by verify-docker-production-runtime.sh.
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'
import { PrismaClient } from '@prisma/client'

const phase = process.argv[2]
const host = '127.0.0.1'
const origin = 'http://127.0.0.1:3000'
const mailbox = 'sender@example.test'
const recipient = 'sink@example.test'
const secret = randomBytes(24).toString('hex')
const db = new PrismaClient()
let cookie = ''
let stage = 'environment'

// Only emit fixed check names and numeric HTTP statuses. In particular, never
// stringify a Prisma exception, failed assertion value, or protocol transcript.
class CheckFailure extends Error {}
function check(condition, label) {
  if (!condition) throw new CheckFailure(label)
}

async function api(path, body, expected = 200) {
  const response = await fetch(origin + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { cookie, 'X-Koi-Action': 'true', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(25000),
  })
  check(response.status === expected, 'HTTP ' + response.status + ', expected ' + expected)
  const session = response.headers.getSetCookie().find(value => value.startsWith('koi_session='))
  if (session) cookie = session.split(';')[0]
  return response.json()
}

async function verifyStartup() {
  stage = 'default CMD / health'
  const deadline = Date.now() + 60000
  while (true) {
    const health = await fetch(origin + '/api/health', { signal: AbortSignal.timeout(2000) }).catch(() => null)
    if (health?.ok && (await health.json()).ok === true) break
    check(Date.now() < deadline, 'health timeout')
    await sleep(500)
  }
  stage = 'Web root'
  const page = await fetch(origin + '/', { redirect: 'error', signal: AbortSignal.timeout(5000) })
  check(page.ok && page.headers.get('content-type')?.includes('text/html')
    && (await page.text()).includes('id="app"'), 'missing Web app')

  stage = 'migration history'
  const names = (await readdir('prisma/migrations', { withFileTypes: true }))
    .filter(entry => entry.isDirectory()).map(entry => entry.name).sort()
  const rows = await db.$queryRaw`
    SELECT id, migration_name, checksum, CAST(finished_at AS TEXT) AS finished,
           rolled_back_at IS NULL AS active
    FROM _prisma_migrations ORDER BY migration_name
  `
  check(names.length > 0 && rows.length === names.length && rows.every((row, i) =>
    row.migration_name === names[i] && row.finished && row.active), 'incomplete migration set')
  const history = JSON.stringify(rows.map(row => [row.id, row.migration_name, row.checksum, row.finished]))
  const snapshot = '/data/runtime-probe-history.json'
  const admin = { email: 'probe@example.test', password: process.env.PROBE_PASSWORD }
  if (phase === 'fresh') {
    check(await db.user.count() === 0 && await db.account.count() === 0, 'expected empty database')
    await writeFile(snapshot, history, { flag: 'wx' })
    stage = 'initial setup'
    const setup = await api('setup', { ...admin, setupToken: process.env.KOI_SETUP_TOKEN })
    check(setup.user?.role === 'admin' && cookie, 'missing admin session')
  } else {
    check(history === await readFile(snapshot, 'utf8'), 'migration history changed on restart')
    stage = 'login after restart'
    const login = await api('auth/login', admin)
    check(login.user?.role === 'admin' && cookie, 'persisted admin login failed')
  }
  console.log('[runtime] %s: health, Web, %d migrations and authentication passed', phase, rows.length)
}

// Loopback-only fixtures. No forwarding, DNS lookups, or published ports.
const accepted = []
const archived = []
let rejectRecipient = false
let rejectAppend = false
let rejectedAppends = 0
let rejectedRecipients = 0

function validPlain(token) {
  const [, user, password] = Buffer.from(token, 'base64').toString().split('\0')
  return user === mailbox && password === secret
}

function smtp(reply) {
  let authenticated = false
  let data = null
  let destination = false
  reply('220 fixture ESMTP')
  return line => {
    if (data) {
      if (line !== '.') return data.push(line)
      accepted.push(data.join('\r\n'))
      data = null
      destination = false
      return reply('250 queued')
    }
    if (/^EHLO /i.test(line)) return reply('250-fixture\r\n250 AUTH PLAIN')
    if (/^QUIT/i.test(line)) return reply('221 closing')
    if (/^AUTH PLAIN /i.test(line)) {
      authenticated = validPlain(line.split(' ')[2])
      return reply(authenticated ? '235 authenticated' : '535 invalid credentials')
    }
    if (!authenticated) return reply('530 authentication required')
    if (line === 'MAIL FROM:<' + mailbox + '>') return reply('250 sender ok')
    if (line === 'RCPT TO:<' + recipient + '>') {
      if (rejectRecipient) {
        rejectedRecipients++
        return reply('550 recipient rejected')
      }
      destination = true
      return reply('250 recipient ok')
    }
    if (line === 'DATA' && destination) {
      data = []
      return reply('354 send data')
    }
    reply('550 unexpected command')
  }
}

const incoming = [
  'From: source@example.test', 'To: ' + mailbox, 'Date: ' + new Date().toUTCString(),
  'Message-ID: <probe@example.test>', 'Subject: runtime-inbox',
  'Content-Type: text/plain; charset=utf-8', '', 'runtime-incoming-body', '',
].join('\r\n')

function imap(reply, readLiteral) {
  let authenticated = false
  let pendingAuth
  reply('* OK fixture ready')
  return line => {
    const [tag, verb, ...args] = line.split(' ')
    const ok = (text = 'done') => reply(tag + ' OK ' + text)
    if (pendingAuth) {
      authenticated = validPlain(line)
      reply(pendingAuth + (authenticated ? ' OK authenticated' : ' NO denied'))
      pendingAuth = undefined
      return
    }
    if (verb === 'CAPABILITY') {
      reply('* CAPABILITY IMAP4rev1 AUTH=PLAIN SASL-IR UIDPLUS')
      return ok()
    }
    if (verb === 'LOGOUT') {
      reply('* BYE closing')
      return ok()
    }
    if (verb === 'AUTHENTICATE' && args[0] === 'PLAIN' && !args[1]) {
      pendingAuth = tag
      return reply('+ ')
    }
    if (verb === 'LOGIN' || verb === 'AUTHENTICATE') {
      authenticated = verb === 'LOGIN'
        ? args.join(' ').replaceAll('"', '') === mailbox + ' ' + secret
        : validPlain(args[1] || '')
      return authenticated ? ok() : reply(tag + ' NO denied')
    }
    if (!authenticated) return reply(tag + ' NO authentication required')
    const command = verb === 'UID' ? args[0] : verb
    switch (command) {
      case 'LIST':
      case 'LSUB':
        if (args.at(-1) === '""') reply('* LIST (\\Noselect) "/" ""')
        else {
          reply('* ' + command + ' (\\HasNoChildren) "/" "INBOX"')
          reply('* ' + command + ' (\\Sent \\HasNoChildren) "/" "Sent"')
        }
        break
      case 'SELECT':
      case 'EXAMINE':
        reply('* FLAGS (\\Seen)\r\n* 1 EXISTS\r\n* 0 RECENT')
        reply('* OK [UIDVALIDITY 77] stable\r\n* OK [UIDNEXT 2] next')
        return ok('[READ-WRITE] selected')
      case 'SEARCH':
        reply('* SEARCH 1')
        break
      case 'FETCH':
        if (/BODY(?:\.PEEK)?\[\]/i.test(line)) {
          reply('* 1 FETCH (UID 1 BODY[] {' + incoming.length + '}\r\n' + incoming + ')')
        } else {
          reply('* 1 FETCH (UID 1 FLAGS () RFC822.SIZE ' + incoming.length +
            ' ENVELOPE (NIL "runtime-inbox" NIL NIL NIL NIL NIL NIL NIL "<probe@example.test>"))')
        }
        break
      case 'APPEND': {
        const size = line.match(/\{(\d+)\}$/)
        if (!size || args[0].replaceAll('"', '') !== 'Sent') return reply(tag + ' NO invalid append')
        readLiteral(Number(size[1]), raw => {
          if (rejectAppend) {
            rejectedAppends++
            return reply(tag + ' NO archive unavailable')
          }
          archived.push(raw)
          ok('[APPENDUID 77 ' + archived.length + '] stored')
        })
        return reply('+ ready')
      }
      case 'NOOP':
      case 'CLOSE':
        break
      default:
        return reply(tag + ' BAD unexpected command')
    }
    ok()
  }
}

const servers = []
const sockets = new Set()
async function listen(protocol) {
  const server = createServer(socket => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    socket.on('error', () => socket.destroy())
    // latin1 keeps byte offsets intact when an APPEND literal spans TCP chunks.
    socket.setEncoding('latin1')
    let buffer = ''
    let literal
    const onLine = protocol(
      line => socket.write(line + '\r\n', 'latin1'),
      (size, consume) => { literal = { size, consume } },
    )
    socket.on('data', chunk => {
      buffer += chunk
      while (buffer.length) {
        if (literal) {
          const { size, consume } = literal
          if (buffer.length < size + 2) return
          consume(buffer.slice(0, size))
          buffer = buffer.slice(size + 2)
          literal = undefined
        } else {
          const end = buffer.indexOf('\r\n')
          if (end === -1) return
          onLine(buffer.slice(0, end))
          buffer = buffer.slice(end + 2)
        }
      }
    })
  })
  server.listen(0, host)
  await once(server, 'listening')
  servers.push(server)
  return server.address().port
}

async function verifyInbox() {
  stage = 'account creation'
  const { account } = await api('accounts', {
    email: mailbox, provider: 'custom', password: secret, idleEnabled: false, syncEnabled: true,
    host, port: await listen(imap), tls: false,
    smtpHost: host, smtpPort: await listen(smtp), smtpTls: false,
  })
  check(account?.id && account.status === 'connected', 'missing password account')
  const path = 'accounts/' + account.id
  stage = 'account operations bridge'
  const test = await api(path + '/test', {})
  check(test.ok && !test.skipped, 'IMAP connection test failed')
  stage = 'sync bridge'
  const sync = await api(path + '/sync', { folder: 'INBOX' })
  check(sync.ok && sync.newCount === 1, 'expected one new message')
  const inbox = await db.email.findMany({ where: { accountId: account.id } })
  check(inbox.length === 1 && inbox[0].subject === 'runtime-inbox' && inbox[0].uid === 1
    && inbox[0].remoteFolder === 'INBOX' && inbox[0].bodyText?.includes('runtime-incoming-body'),
    'synced message missing or malformed')
  stage = 'rules bridge'
  const rules = await api('rules/run', {})
  check(rules.scanned === 1 && rules.applied === 0, 'unexpected rule scan')
  console.log('[runtime] account operations, IMAP sync, persisted body and rules passed')
  return account.id
}

async function verifyMail(accountId) {
  const send = (subject, status) => api('send', {
    accountId, to: recipient, subject, bodyText: 'body-' + subject,
  }, status)

  async function message(subject, status) {
    const rows = await db.sentMessage.findMany({ where: { accountId, subject } })
    check(rows.length === 1 && rows[0].status === status, 'expected one ' + status + ' message')
    return rows[0]
  }

  async function job(targetId, type, status) {
    const rows = await db.retryJob.findMany({ where: { accountId, targetId, type } })
    check(rows.length === 1 && rows[0].status === status, 'expected one ' + status + ' ' + type + ' job')
    return rows[0]
  }

  async function verifyDelivered(subject, id, count) {
    const sent = await message(subject, 'sent')
    check(sent.id === id && sent.messageId, 'sent record identity mismatch')
    check(accepted.length === count && archived.length === count, 'duplicate or missing delivery')
    for (const raw of [accepted.at(-1), archived.at(-1)]) {
      check(raw.includes(sent.messageId) && raw.includes('body-' + subject), 'wrong SMTP or archive content')
    }
  }

  stage = 'send bridge'
  const first = await send('normal')
  check(first.ok && first.remoteAppend?.ok, 'normal send failed')
  await verifyDelivered('normal', first.sentMessageId, 1)

  stage = 'SMTP rejection'
  rejectRecipient = true
  const failed = await send('retry-send', 422)
  rejectRecipient = false
  check(failed.error?.code === 'SMTP_RECIPIENTS_REJECTED' && rejectedRecipients === 1
    && accepted.length === 1 && archived.length === 1, 'rejection did not prevent delivery')
  const error = await message('retry-send', 'error')
  const sendJob = await job(error.id, 'mail.send', 'pending')
  stage = 'sent retry bridge'
  const retry = await api('sent/' + error.id + '/retry', {})
  check(retry.result?.ok && retry.message?.id === error.id, 'send retry failed')
  stage = 'repeat sent retry'
  const replay = await api('sent/' + error.id + '/retry', {}, 400)
  check(replay.error?.code === 'SENT_MESSAGE_ALREADY_SENT', 'completed send was retryable')
  await verifyDelivered('retry-send', error.id, 2)
  check((await job(error.id, 'mail.send', 'success')).id === sendJob.id, 'send job replaced')
  console.log('[runtime] SMTP delivery, rejection and single redelivery passed')

  stage = 'IMAP APPEND rejection'
  rejectAppend = true
  const local = await send('retry-archive')
  rejectAppend = false
  check(local.ok && local.remoteAppend?.ok === false && rejectedAppends === 1
    && accepted.length === 3 && archived.length === 2, 'expected SMTP success and APPEND failure')
  const copy = await message('retry-archive', 'sent-local')
  const appendJob = await job(copy.id, 'mail.appendSent', 'pending')
  stage = 'admin retry bridge'
  const runPath = 'admin/retry-jobs/' + appendJob.id + '/run'
  const run = await api(runPath, {})
  check(run.ok && run.result?.appendOnly && run.result?.ok && run.job?.id === appendJob.id,
    'archive-only retry failed')
  stage = 'repeat archive job'
  check((await api(runPath, {})).skipped === true, 'completed archive job ran twice')
  await verifyDelivered('retry-archive', copy.id, 3)
  check((await job(copy.id, 'mail.appendSent', 'success')).id === appendJob.id, 'append job replaced')
  check(await db.retryJob.count({ where: { accountId } }) === 2, 'unexpected retry jobs')
  console.log('[runtime] APPEND recovery passed, 2 successful jobs, 3 SMTP deliveries, 3 archived')
}

try {
  check(['fresh', 'restart'].includes(phase) && process.env.PROBE_PASSWORD && process.env.KOI_SETUP_TOKEN
    && process.env.DATABASE_URL === 'file:/data/koi.db' && process.getuid() !== 0,
    'use the Docker runtime wrapper with the non-root production image')
  await verifyStartup()
  if (phase === 'restart') await verifyMail(await verifyInbox())
} catch (error) {
  console.error('[runtime] %s failed: %s', stage, error instanceof CheckFailure ? error.message : 'unexpected error')
  process.exitCode = 1
} finally {
  for (const server of servers) server.close()
  for (const socket of sockets) socket.destroy()
  await db.$disconnect()
}
