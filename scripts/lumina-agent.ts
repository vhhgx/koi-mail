#!/usr/bin/env tsx
import { hostname } from 'node:os'
import { argv, env, exit, stderr, stdout } from 'node:process'
import {
  buildMcpClientConfigSnippet,
  buildDefaultMcpServerConfig,
  clearStoredAgentToken,
  getConfigPath,
  type McpClientConfigFormat,
  normalizeBaseUrl,
  readLuminaAgentConfig,
  resolveAgentToken,
  resolveBaseUrl,
  writeLuminaAgentConfig,
  writeLuminaAgentConfigWithToken,
} from './lumina-agent-config'

type DeviceStartResponse = {
  deviceCode: string
  userCode: string
  verificationUri: string
  expiresAt: string
  intervalSeconds: number
}

type DevicePollResponse = {
  status: 'pending' | 'approved' | 'denied' | 'expired'
  token?: string
  agent?: {
    id: string
    name: string
    credentialId?: string | null
    mailboxes: Array<{
      accountId: string
      email: string
      canRead: boolean
      canWrite: boolean
      canSend: boolean
      canDelete: boolean
      canDownloadAttachments: boolean
      isDefaultSender?: boolean
    }>
  } | null
}

type AgentMeResponse = {
  agent: {
    id: string
    name: string
    status: string
    credentialId: string
  }
}

type AgentMailboxesResponse = {
  mailboxes: Array<{
    account: { id: string, email: string }
    permission: {
      canRead: boolean
      canWrite: boolean
      canSend: boolean
      canDelete: boolean
      canDownloadAttachments: boolean
    }
    isDefaultSender?: boolean
  }>
  senderSelection?: {
    required: boolean
    reason: string
    message: string
    accountIds?: string[]
  }
}

const command = argv[2] || 'help'
const args = argv.slice(3)

try {
  if (command === 'login') await login(args)
  else if (command === 'reauthorize') await login(['--reauthorize', ...args])
  else if (command === 'logout') await logout(args)
  else if (command === 'status') await status()
  else if (command === 'mcp-config') await mcpConfig(args)
  else if (command === 'token') await token(args)
  else if (command === 'mcp') await mcp()
  else help(command === 'help' ? 0 : 1)
} catch (error) {
  stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  exit(1)
}

async function login(args: string[]) {
  const config = readLuminaAgentConfig()
  const isReauthorize = args.includes('--reauthorize')
  const baseUrl = parseOption(args, '--url') || (isReauthorize ? resolveBaseUrl(config) : resolveBaseUrl())
  const agentName = parseOption(args, '--agent') || (isReauthorize ? config.agentName : undefined) || 'Lumina Agent'
  const deviceName = parseOption(args, '--device') || hostname()
  const previousCredentialId = isReauthorize ? config.credentialId : undefined

  if (isReauthorize) {
    stdout.write('重新授权会打开浏览器，让你重新选择邮箱、能力和默认发件身份；成功后会替换本机保存的 Agent token。\n')
    if (previousCredentialId) stdout.write(`当前 Credential：${previousCredentialId}\n`)
  }
  stdout.write(`${isReauthorize ? '重新授权' : '登录'} Lumina Mail：${normalizeBaseUrl(baseUrl)}\n`)

  const started = await requestJson<DeviceStartResponse>(`${normalizeBaseUrl(baseUrl)}/api/agent-auth/device/start`, {
    method: 'POST',
    body: JSON.stringify({
      agentName,
      deviceName,
      mode: isReauthorize ? 'reauthorize' : 'login',
      previousCredentialId,
    }),
  })

  stdout.write(`打开授权链接：${started.verificationUri}\n`)
  stdout.write(`授权短码：${started.userCode}\n`)
  stdout.write(`过期时间：${new Date(started.expiresAt).toLocaleString()}\n`)
  stdout.write('等待浏览器确认授权...\n')

  while (true) {
    await sleep(Math.max(started.intervalSeconds, 1) * 1000)
    const polled = await requestJson<DevicePollResponse>(
      `${normalizeBaseUrl(baseUrl)}/api/agent-auth/device/poll?deviceCode=${encodeURIComponent(started.deviceCode)}`,
    )

    if (polled.status === 'pending') continue
    if (polled.status === 'denied') throw new Error('用户已拒绝授权。')
    if (polled.status === 'expired') throw new Error('授权请求已过期。')
    if (polled.status === 'approved' && polled.token) {
      const normalizedBaseUrl = normalizeBaseUrl(baseUrl)
      const tokenStorage = writeLuminaAgentConfigWithToken({
        baseUrl: normalizedBaseUrl,
        agentName: polled.agent?.name || agentName,
        credentialId: polled.agent?.credentialId || undefined,
        mcpServer: buildDefaultMcpServerConfig(normalizedBaseUrl),
        mailboxes: polled.agent?.mailboxes || [],
      }, polled.token)
      stdout.write(`${isReauthorize ? '重新授权成功' : '授权成功'}，配置已保存：${getConfigPath()}\n`)
      stdout.write(`Token 存储：${tokenStorage.tokenStorage === 'keychain' ? `系统 keychain (${tokenStorage.keychainRef.provider})` : '配置文件 0600 权限'}\n`)
      stdout.write(`Agent：${polled.agent?.name || agentName}\n`)
      if (polled.agent?.credentialId) stdout.write(`Credential：${polled.agent.credentialId}\n`)
      stdout.write(`授权邮箱数：${polled.agent?.mailboxes.length ?? 0}\n`)
      stdout.write('MCP 配置片段：lumina-agent mcp-config --format codex\n')
      return
    }
  }
}

async function logout(args: string[] = []) {
  const config = readLuminaAgentConfig()
  const shouldRevoke = args.includes('--revoke')
  const token = resolveAgentToken(config)
  const baseUrl = resolveBaseUrl(config)

  if (shouldRevoke) {
    if (!token) {
      throw new Error('未配置 token，无法撤销远端 credential。\n下一步：如果只是清理本机配置，执行 lumina-agent logout；如果要重新授权，执行 lumina-agent login。')
    }
    const result = await requestJson<{ ok: boolean, credentialId?: string }>(`${baseUrl}/api/agent/credential`, {
      method: 'DELETE',
      ...authHeaders(token),
    })
    stdout.write(`远端 credential 已撤销：${result.credentialId || config.credentialId || 'unknown'}\n`)
  }

  clearStoredAgentToken(config)
  writeLuminaAgentConfig({
    baseUrl: config.baseUrl,
    agentName: config.agentName,
    mcpServer: config.baseUrl ? buildDefaultMcpServerConfig(config.baseUrl) : config.mcpServer,
    mailboxes: [],
  })
  stdout.write(`已清除本机 token：${getConfigPath()}\n`)
}

async function status() {
  const config = readLuminaAgentConfig()
  const baseUrl = resolveBaseUrl(config)
  const token = resolveAgentToken(config)
  stdout.write(`配置文件：${getConfigPath()}\n`)
  stdout.write(`Lumina URL：${baseUrl}\n`)

  if (!token) {
    stdout.write('Token：未配置\n')
    stdout.write('下一步：执行 lumina-agent login --url <Lumina Mail 地址> 完成授权。\n')
    return
  }

  try {
    const [me, mailboxes] = await Promise.all([
      requestJson<AgentMeResponse>(`${baseUrl}/api/agent/me`, authHeaders(token)),
      requestJson<AgentMailboxesResponse>(`${baseUrl}/api/agent/mailboxes`, authHeaders(token)),
    ])
    stdout.write(`Token：有效\n`)
    stdout.write(`Token 存储：${config.keychainRef ? `系统 keychain (${config.keychainRef.provider})` : config.token ? '配置文件' : '环境变量'}\n`)
    stdout.write(`Agent：${me.agent.name} (${me.agent.status})\n`)
    stdout.write(`Credential：${me.agent.credentialId}\n`)
    stdout.write(`MCP：${config.mcpServer?.command || 'lumina-agent'} ${(config.mcpServer?.args || ['mcp']).join(' ')}\n`)
    stdout.write(`MCP 配置片段：lumina-agent mcp-config --format codex\n`)
    stdout.write(`授权邮箱数：${mailboxes.mailboxes.length}\n`)
    const defaultSender = mailboxes.mailboxes.find((mailbox) => mailbox.isDefaultSender)
    const sendableMailboxes = mailboxes.mailboxes.filter((mailbox) => mailbox.permission.canSend)
    stdout.write(`默认发件邮箱：${defaultSender?.account.email || '未设置'}\n`)
    if (!defaultSender && sendableMailboxes.length > 1) {
      stdout.write('发信提示：已授权多个可发信邮箱，但未设置默认发件邮箱；发信时请指定 accountId，或执行 lumina-agent login --reauthorize 重新选择默认发件邮箱。\n')
    } else if (mailboxes.senderSelection?.required) {
      stdout.write(`发信提示：${mailboxes.senderSelection.message}\n`)
    }
    for (const mailbox of mailboxes.mailboxes) {
      const permission = mailbox.permission
      const marker = mailbox.isDefaultSender ? ' defaultSender=true' : ''
      stdout.write(`- ${mailbox.account.email} read=${permission.canRead} write=${permission.canWrite} send=${permission.canSend} delete=${permission.canDelete} attachments=${permission.canDownloadAttachments}${marker}\n`)
    }
  } catch (error) {
    stdout.write(`Token：无效或已过期\n`)
    throw new Error(`${error instanceof Error ? error.message : String(error)}\n下一步：执行 lumina-agent login --reauthorize 重新选择邮箱和能力，或执行 lumina-agent logout 清除本机配置。`)
  }
}

async function mcpConfig(args: string[]) {
  const config = readLuminaAgentConfig()
  const format = parseMcpConfigFormat(parseOption(args, '--format') || 'generic')
  const serverName = parseOption(args, '--server-name') || 'lumina-mail'
  const snippet = buildMcpClientConfigSnippet(config, {
    format,
    serverName,
    configPath: getConfigPath(),
  })
  stdout.write(`${JSON.stringify(snippet, null, 2)}\n`)
}

async function token(args: string[]) {
  const config = readLuminaAgentConfig()
  const value = resolveAgentToken(config)
  if (!value) throw new Error('未配置 token。')
  if (!args.includes('--show')) {
    throw new Error('输出 token 需要显式添加 --show。')
  }
  stdout.write(`${value}\n`)
}

async function mcp() {
  const token = resolveAgentToken()
  if (!token) {
    throw new Error('缺少 Agent token，无法启动 MCP server。\n下一步：执行 lumina-agent login --url <Lumina Mail 地址>，或设置 LUMINA_AGENT_TOKEN。')
  }
  env.LUMINA_AGENT_TOKEN = token
  await import('./mcp-stdio')
}

function authHeaders(token: string) {
  return {
    headers: { Authorization: `Bearer ${token}` },
  }
}

async function requestJson<T>(url: string, init: RequestInit = {}) {
  let response: Response
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        'content-type': 'application/json',
        ...(init.headers || {}),
      },
    })
  } catch (error) {
    throw new Error(`无法连接 Lumina Mail：${url}\n请确认服务地址正确、网络可达，并检查 --url 或 LUMINA_MAIL_URL。\n${error instanceof Error ? error.message : String(error)}`)
  }
  const text = await response.text()
  const data = parseJsonObject(text)
  if (!response.ok) {
    const message = data?.statusMessage || data?.message || data?.data?.message || `HTTP ${response.status}`
    const code = data?.data?.code || data?.code
    throw new Error(`${message}${code ? ` (${code})` : ''}`)
  }
  return data as T
}

function parseJsonObject(text: string): Record<string, any> {
  if (!text) return {}
  try {
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function parseOption(args: string[], name: string) {
  const index = args.indexOf(name)
  if (index < 0) return null
  return args[index + 1] || null
}

function parseMcpConfigFormat(value: string): McpClientConfigFormat {
  if (value === 'codex' || value === 'claude' || value === 'generic') return value
  throw new Error('--format 只支持 codex、claude 或 generic。')
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function help(code: number) {
  stdout.write(`lumina-agent

Usage:
  lumina-agent login --url http://localhost:3000 [--agent name] [--device name] [--reauthorize]
  lumina-agent reauthorize [--url http://localhost:3000] [--agent name] [--device name]
  lumina-agent status
  lumina-agent mcp-config [--format codex|claude|generic] [--server-name lumina-mail]
  lumina-agent logout [--revoke]
  lumina-agent token --show
  lumina-agent mcp
`)
  exit(code)
}
