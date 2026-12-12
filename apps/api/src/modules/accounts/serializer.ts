import { parseJsonArray } from '../../shared/request.js'

export function serializeAccount(account: {
  id: string
  email: string
  provider: string
  displayName: string | null
  alias?: string | null
  color?: string | null
  authType: string
  status: string
  lastError: string | null
  host: string | null
  port: number | null
  tls: boolean
  username: string | null
  smtpHost: string | null
  smtpPort: number | null
  smtpTls: boolean | null
  smtpUsername: string | null
  syncEnabled: boolean
  idleEnabled: boolean
  syncFoldersJson: string
  syncInitialDays: number
  syncSpecialFolders: boolean
  syncIntervalMs: number | null
  syncMaxMessages: number
  syncMaxBodyChars: number | null
  lastSyncAt: Date | null
  isAgentDedicated: boolean
  defaultAgentAppId: string | null
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: account.id,
    email: account.email,
    provider: account.provider,
    displayName: account.displayName,
    alias: account.alias ?? null,
    color: account.color ?? null,
    authType: account.authType,
    status: account.status,
    lastError: account.lastError,
    host: account.host,
    port: account.port,
    tls: account.tls,
    username: account.username,
    smtpHost: account.smtpHost,
    smtpPort: account.smtpPort,
    smtpTls: account.smtpTls,
    smtpUsername: account.smtpUsername,
    syncEnabled: account.syncEnabled,
    idleEnabled: account.idleEnabled,
    syncFolders: parseJsonArray(account.syncFoldersJson).filter((folder): folder is string => typeof folder === 'string'),
    syncInitialDays: account.syncInitialDays,
    syncSpecialFolders: account.syncSpecialFolders,
    syncIntervalMs: account.syncIntervalMs,
    syncMaxMessages: account.syncMaxMessages,
    syncMaxBodyChars: account.syncMaxBodyChars,
    lastSyncAt: account.lastSyncAt,
    isAgentDedicated: account.isAgentDedicated,
    defaultAgentAppId: account.defaultAgentAppId,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  }
}

export function isLocalDemoAccount(account: { status: string, password: string | null }) {
  return account.status === 'demo' || account.password === 'encrypted-demo-token'
}
