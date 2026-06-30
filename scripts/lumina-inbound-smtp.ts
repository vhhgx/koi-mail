#!/usr/bin/env tsx
import { createServer, type Socket } from 'node:net'
import { stderr, stdout, exit } from 'node:process'
import { forwardRawEmail, readForwardOptions, readOptionMap, type ForwardOptions } from './lumina-forward-common'

type SmtpOptions = {
  host: string
  port: number
  authToken: string | null
  maxMessageBytes: number
  forward: ForwardOptions
}

type SessionState = {
  socket: Socket
  authed: boolean
  mailFrom: string | null
  rcptTo: string[]
  dataMode: boolean
  dataLines: string[]
}

async function main() {
  const args = process.argv.slice(2)
  if (args.includes('--help') || args.includes('-h')) {
    printHelp()
    exit(0)
  }

  const options = parseOptions(args, process.env)
  const server = createServer((socket) => handleConnection(socket, options))
  server.on('error', (error) => {
    stderr.write(`SMTP server error: ${error instanceof Error ? error.message : String(error)}\n`)
  })
  server.listen(options.port, options.host, () => {
    stdout.write(`Lumina inbound SMTP listening on ${options.host}:${options.port}\n`)
  })
}

function handleConnection(socket: Socket, options: SmtpOptions) {
  const state: SessionState = {
    socket,
    authed: !options.authToken,
    mailFrom: null,
    rcptTo: [],
    dataMode: false,
    dataLines: [],
  }
  let buffer = ''

  send(socket, '220 Lumina Mail inbound SMTP ready')
  socket.setEncoding('utf8')
  socket.on('data', (chunk) => {
    buffer += chunk
    let index = buffer.indexOf('\n')
    while (index >= 0) {
      const line = buffer.slice(0, index).replace(/\r$/, '')
      buffer = buffer.slice(index + 1)
      void handleLine(state, line, options)
      index = buffer.indexOf('\n')
    }
  })
  socket.on('error', () => undefined)
}

async function handleLine(state: SessionState, line: string, options: SmtpOptions) {
  if (state.dataMode) {
    if (line === '.') {
      state.dataMode = false
      await acceptMessage(state, options)
      resetEnvelope(state)
      return
    }
    state.dataLines.push(line.startsWith('..') ? line.slice(1) : line)
    const size = state.dataLines.reduce((total, item) => total + Buffer.byteLength(item) + 2, 0)
    if (size > options.maxMessageBytes) {
      state.dataMode = false
      resetEnvelope(state)
      send(state.socket, '552 Message size exceeds fixed maximum message size')
    }
    return
  }

  const [commandRaw, ...rest] = line.split(' ')
  const command = commandRaw.toUpperCase()
  const arg = rest.join(' ').trim()

  if (command === 'EHLO' || command === 'HELO') {
    send(state.socket, '250-Lumina Mail')
    if (options.authToken) send(state.socket, '250-AUTH PLAIN')
    send(state.socket, '250 SIZE')
    return
  }
  if (command === 'AUTH') {
    handleAuth(state, arg, options)
    return
  }
  if (command === 'NOOP') {
    send(state.socket, '250 OK')
    return
  }
  if (command === 'RSET') {
    resetEnvelope(state)
    send(state.socket, '250 OK')
    return
  }
  if (command === 'QUIT') {
    send(state.socket, '221 Bye')
    state.socket.end()
    return
  }
  if (!state.authed) {
    send(state.socket, '530 Authentication required')
    return
  }
  if (command === 'MAIL') {
    const from = parsePathArg(arg, 'FROM')
    if (!from) {
      send(state.socket, '501 Syntax: MAIL FROM:<address>')
      return
    }
    state.mailFrom = from
    state.rcptTo = []
    send(state.socket, '250 OK')
    return
  }
  if (command === 'RCPT') {
    const rcpt = parsePathArg(arg, 'TO')
    if (!state.mailFrom) {
      send(state.socket, '503 Need MAIL command')
      return
    }
    if (!rcpt) {
      send(state.socket, '501 Syntax: RCPT TO:<address>')
      return
    }
    state.rcptTo.push(rcpt)
    send(state.socket, '250 OK')
    return
  }
  if (command === 'DATA') {
    if (!state.mailFrom || !state.rcptTo.length) {
      send(state.socket, '503 Need MAIL and RCPT commands')
      return
    }
    state.dataMode = true
    state.dataLines = []
    send(state.socket, '354 End data with <CR><LF>.<CR><LF>')
    return
  }

  send(state.socket, '502 Command not implemented')
}

async function acceptMessage(state: SessionState, options: SmtpOptions) {
  const raw = Buffer.from(`${state.dataLines.join('\r\n')}\r\n`, 'utf8')
  try {
    const result = await forwardRawEmail(raw, {
      ...options.forward,
      sourceProvider: options.forward.sourceProvider || 'inbound-smtp',
      sourceMailbox: options.forward.sourceMailbox ?? state.mailFrom,
      originalRecipient: options.forward.originalRecipient ?? state.rcptTo[0] ?? null,
    })
    send(state.socket, `250 OK ${summarizeWebhookResult(result.text)}`)
  } catch (error) {
    stderr.write(`SMTP message forward failed: ${error instanceof Error ? error.message : String(error)}\n`)
    send(state.socket, '451 Requested action aborted: local error in processing')
  }
}

function handleAuth(state: SessionState, arg: string, options: SmtpOptions) {
  if (!options.authToken) {
    state.authed = true
    send(state.socket, '235 Authentication successful')
    return
  }
  const [mechanism, value] = arg.split(/\s+/, 2)
  if (mechanism?.toUpperCase() !== 'PLAIN' || !value) {
    send(state.socket, '504 Supported authentication mechanism: PLAIN')
    return
  }
  let decoded = ''
  try {
    decoded = Buffer.from(value, 'base64').toString('utf8')
  } catch {
    send(state.socket, '535 Authentication failed')
    return
  }
  const parts = decoded.split('\u0000')
  const password = parts[2] || parts[1] || ''
  if (password !== options.authToken) {
    send(state.socket, '535 Authentication failed')
    return
  }
  state.authed = true
  send(state.socket, '235 Authentication successful')
}

function parseOptions(args: string[], env: NodeJS.ProcessEnv): SmtpOptions {
  const values = readOptionMap(args)
  const host = values.get('smtp-host') ?? env.LUMINA_INBOUND_SMTP_HOST ?? '127.0.0.1'
  const port = Number(values.get('smtp-port') ?? env.LUMINA_INBOUND_SMTP_PORT ?? 2525)
  const maxMessageBytes = Number(values.get('max-message-bytes') ?? env.LUMINA_INBOUND_SMTP_MAX_BYTES ?? 10 * 1024 * 1024)
  if (!Number.isFinite(port) || port <= 0 || port > 65535) {
    throw new Error('--smtp-port 必须是 1 到 65535 之间的数字')
  }
  if (!Number.isFinite(maxMessageBytes) || maxMessageBytes < 1024 || maxMessageBytes > 50 * 1024 * 1024) {
    throw new Error('--max-message-bytes 必须在 1KB 到 50MB 之间')
  }

  const forward = readForwardOptions(values, env)
  if (!values.has('source-provider') && !env.LUMINA_FORWARD_SOURCE_PROVIDER) {
    forward.sourceProvider = 'inbound-smtp'
  }

  return {
    host,
    port,
    maxMessageBytes,
    authToken: values.get('smtp-auth-token') ?? env.LUMINA_INBOUND_SMTP_AUTH_TOKEN ?? null,
    forward,
  }
}

function parsePathArg(arg: string, key: string) {
  const match = new RegExp(`^${key}:\\s*<([^>]+)>`, 'i').exec(arg)
  return match?.[1]?.trim() || null
}

function resetEnvelope(state: SessionState) {
  state.mailFrom = null
  state.rcptTo = []
  state.dataMode = false
  state.dataLines = []
}

function send(socket: Socket, line: string) {
  socket.write(`${line}\r\n`)
}

function summarizeWebhookResult(text: string) {
  try {
    const parsed = JSON.parse(text)
    if (parsed?.skipped) return `skipped ${parsed.emailId ?? ''}`.trim()
    if (parsed?.emailId) return `queued ${parsed.emailId}`
  } catch {
    return 'queued'
  }
  return 'queued'
}

function printHelp() {
  stdout.write(`lumina-inbound-smtp

启动一个轻量入站 SMTP server，接收 DATA 后签名提交到 Lumina Mail 专属 Agent 邮箱 webhook。

Usage:
  lumina-inbound-smtp --smtp-host 127.0.0.1 --smtp-port 2525 --url http://localhost:3000/api/agent-dedicated/forwarded-messages/webhook --target-account-id <accountId> --secret <secret>

Options:
  --smtp-host            监听地址，默认 127.0.0.1
  --smtp-port            监听端口，默认 2525
  --smtp-auth-token      可选 AUTH PLAIN token；配置后 MAIL 前必须认证
  --max-message-bytes    单封邮件大小上限，默认 10485760
  --url                  Lumina 转发 webhook URL，也可用 LUMINA_FORWARD_WEBHOOK_URL
  --target-account-id    目标专属 Agent 邮箱 Account ID，也可用 LUMINA_FORWARD_TARGET_ACCOUNT_ID
  --secret               webhook HMAC 密钥，也可用 LUMINA_FORWARD_WEBHOOK_SECRET
`)
}

main().catch((error) => {
  stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  exit(1)
})
