import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { env, platform } from 'node:process'
import { homedir } from 'node:os'

export type LuminaAgentTokenStorage = 'keychain' | 'file'

export type LuminaAgentConfig = {
  baseUrl?: string
  token?: string
  tokenStorage?: LuminaAgentTokenStorage
  keychainRef?: LuminaAgentKeychainRef
  agentName?: string
  credentialId?: string
  mcpServer?: LuminaMcpServerConfig
  mailboxes?: Array<{
    accountId: string
    email: string
    canRead: boolean
    canWrite: boolean
    canSend: boolean
    canDelete: boolean
    canDownloadAttachments: boolean
    isDefaultSender?: boolean
  }>
  updatedAt?: string
}

export type LuminaAgentKeychainRef = {
  provider: 'secret-tool' | 'security'
  service: string
  account: string
}

export type LuminaMcpServerConfig = {
  command: string
  args: string[]
  baseUrl?: string
  configPath?: string
}

export type McpClientConfigFormat = 'codex' | 'claude' | 'generic'

export function getConfigPath() {
  const explicit = env.LUMINA_AGENT_CONFIG
  if (explicit) return explicit

  if (platform === 'win32') {
    return join(env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'lumina-agent', 'config.json')
  }

  return join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'lumina-agent', 'config.json')
}

export function readLuminaAgentConfig(path = getConfigPath()): LuminaAgentConfig {
  if (!existsSync(path)) return {}
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'))
    return parsed && typeof parsed === 'object' ? parsed as LuminaAgentConfig : {}
  } catch {
    return {}
  }
}

export function writeLuminaAgentConfig(config: LuminaAgentConfig, path = getConfigPath()) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify({ ...config, updatedAt: new Date().toISOString() }, null, 2)}\n`, { mode: 0o600 })
  try {
    chmodSync(path, 0o600)
  } catch {
    // Best effort on platforms that do not support chmod semantics.
  }
}

export function writeLuminaAgentConfigWithToken(config: LuminaAgentConfig, token: string, path = getConfigPath()) {
  const keychain = writeTokenToKeychain(token, path)
  if (keychain.ok && keychain.ref) {
    writeLuminaAgentConfig({
      ...config,
      token: undefined,
      tokenStorage: 'keychain',
      keychainRef: keychain.ref,
    }, path)
    return {
      tokenStorage: 'keychain' as const,
      keychainRef: keychain.ref,
    }
  }

  writeLuminaAgentConfig({
    ...config,
    token,
    tokenStorage: 'file',
    keychainRef: undefined,
  }, path)
  return {
    tokenStorage: 'file' as const,
    error: keychain.error,
  }
}

export function resolveAgentToken(config = readLuminaAgentConfig()) {
  return env.LUMINA_AGENT_TOKEN
    || env.AGENT_API_KEY
    || env.MCP_AGENT_TOKEN
    || readTokenFromKeychain(config)
    || config.token
    || ''
}

export function clearStoredAgentToken(config = readLuminaAgentConfig()) {
  if (config.keychainRef) {
    clearTokenFromKeychain(config.keychainRef)
  }
}

export function resolveBaseUrl(config = readLuminaAgentConfig()) {
  return normalizeBaseUrl(env.LUMINA_MAIL_URL || config.baseUrl || 'http://localhost:3000')
}

function writeTokenToKeychain(token: string, configPath: string): { ok: true, ref: LuminaAgentKeychainRef } | { ok: false, error?: string } {
  const ref = buildKeychainRef(configPath)
  if (!ref) {
    return { ok: false, error: '当前平台未启用 keychain 适配器' }
  }

  if (ref.provider === 'secret-tool') {
    const result = spawnSync('secret-tool', [
      'store',
      '--label=Lumina Agent Token',
      'service',
      ref.service,
      'account',
      ref.account,
    ], {
      input: token,
      encoding: 'utf8',
      timeout: 5000,
    })
    if (result.status === 0) return { ok: true, ref }
    return { ok: false, error: commandError('secret-tool store', result) }
  }

  if (ref.provider === 'security') {
    const result = spawnSync('security', [
      'add-generic-password',
      '-U',
      '-s',
      ref.service,
      '-a',
      ref.account,
      '-w',
      token,
    ], {
      encoding: 'utf8',
      timeout: 5000,
    })
    if (result.status === 0) return { ok: true, ref }
    return { ok: false, error: commandError('security add-generic-password', result) }
  }

  return { ok: false, error: '未识别的 keychain provider' }
}

function readTokenFromKeychain(config: LuminaAgentConfig) {
  const ref = config.keychainRef
  if (!ref) return ''

  if (ref.provider === 'secret-tool') {
    const result = spawnSync('secret-tool', [
      'lookup',
      'service',
      ref.service,
      'account',
      ref.account,
    ], {
      encoding: 'utf8',
      timeout: 5000,
    })
    return result.status === 0 ? result.stdout.trim() : ''
  }

  if (ref.provider === 'security') {
    const result = spawnSync('security', [
      'find-generic-password',
      '-w',
      '-s',
      ref.service,
      '-a',
      ref.account,
    ], {
      encoding: 'utf8',
      timeout: 5000,
    })
    return result.status === 0 ? result.stdout.trim() : ''
  }

  return ''
}

function clearTokenFromKeychain(ref: LuminaAgentKeychainRef) {
  if (ref.provider === 'secret-tool') {
    spawnSync('secret-tool', [
      'clear',
      'service',
      ref.service,
      'account',
      ref.account,
    ], {
      encoding: 'utf8',
      timeout: 5000,
    })
    return
  }

  if (ref.provider === 'security') {
    spawnSync('security', [
      'delete-generic-password',
      '-s',
      ref.service,
      '-a',
      ref.account,
    ], {
      encoding: 'utf8',
      timeout: 5000,
    })
  }
}

function buildKeychainRef(configPath: string): LuminaAgentKeychainRef | null {
  const service = 'lumina-agent'
  const account = configPath

  if (platform === 'darwin') {
    return { provider: 'security', service, account }
  }

  if (platform === 'linux') {
    return { provider: 'secret-tool', service, account }
  }

  return null
}

function commandError(command: string, result: ReturnType<typeof spawnSync>) {
  if (result.error) return `${command}: ${result.error.message}`
  const stderrValue = typeof result.stderr === 'string' ? result.stderr.trim() : ''
  return stderrValue || `${command}: exit ${result.status ?? 'unknown'}`
}

export function normalizeBaseUrl(value: string) {
  return value.replace(/\/+$/, '')
}

export function buildDefaultMcpServerConfig(baseUrl: string, configPath = getConfigPath()): LuminaMcpServerConfig {
  return {
    command: 'lumina-agent',
    args: ['mcp'],
    baseUrl: normalizeBaseUrl(baseUrl),
    configPath,
  }
}

export function buildMcpClientConfigSnippet(
  config: LuminaAgentConfig = readLuminaAgentConfig(),
  options: {
    format?: McpClientConfigFormat
    serverName?: string
    configPath?: string
  } = {},
) {
  const format = options.format ?? 'generic'
  const serverName = options.serverName || 'lumina-mail'
  const baseUrl = resolveBaseUrl(config)
  const configPath = options.configPath || config.mcpServer?.configPath || getConfigPath()
  const server = {
    command: config.mcpServer?.command || 'lumina-agent',
    args: config.mcpServer?.args?.length ? config.mcpServer.args : ['mcp'],
    env: {
      LUMINA_AGENT_CONFIG: configPath,
      LUMINA_MAIL_URL: baseUrl,
    },
  }

  if (format === 'codex') {
    return {
      mcp_servers: {
        [serverName]: server,
      },
    }
  }

  if (format === 'claude') {
    return {
      mcpServers: {
        [serverName]: server,
      },
    }
  }

  return {
    [serverName]: server,
  }
}
