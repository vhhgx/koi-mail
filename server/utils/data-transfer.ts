import { createCipheriv, createDecipheriv, randomBytes, scrypt as scryptCallback } from 'node:crypto'
import { mailboxScope } from './auth.js'
import { getSystemSettingsDefaults, refreshSystemSettingsCache } from './system-settings.js'
import { prisma } from './prisma.js'
import { decryptSecret, encryptSecret } from './crypto.js'
import { readStoredAttachmentContent } from './attachments.js'

function scrypt(password: string, salt: Buffer, keylen: number, options: { N: number, r: number, p: number, maxmem: number }) {
  return new Promise<Buffer>((resolve, reject) => {
    scryptCallback(password, salt, keylen, options, (error, derivedKey) => {
      if (error) reject(error)
      else resolve(derivedKey)
    })
  })
}

export const DATA_EXPORT_SCHEMA_VERSION = 1

export type DataTransferModule =
  | 'accounts'
  | 'contacts'
  | 'signatures'
  | 'templates'
  | 'rules'
  | 'notifications'
  | 'remoteImagePreferences'
  | 'systemSettings'
  | 'userGroups'

export const ALL_DATA_MODULES: DataTransferModule[] = [
  'accounts',
  'contacts',
  'signatures',
  'templates',
  'rules',
  'notifications',
  'remoteImagePreferences',
  'systemSettings',
  'userGroups',
]

export const ADMIN_ONLY_MODULES = new Set<DataTransferModule>(['systemSettings', 'userGroups'])

export type DataTransferActor = {
  id: string
  email: string
  role: string
}

type EncryptedBundleValue = {
  alg: 'aes-256-gcm'
  kdf: 'scrypt'
  cost?: number
  salt: string
  iv: string
  tag: string
  ciphertext: string
}

export type ExportedAccountItem = {
  email: string
  displayName: string | null
  provider: string
  authType: string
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
  isAgentDedicated: boolean
  encryptedPassword?: EncryptedBundleValue | null
}

export type ExportedBackupPayload = {
  schemaVersion: number
  app: 'koi-mail'
  exportedAt: string
  exportedBy: string
  scope: 'admin' | 'personal'
  hasEncryptedCredentials: boolean
  modules: DataTransferModule[]
  data: {
    accounts?: ExportedAccountItem[]
    contacts?: Array<{
      scope: string
      email: string
      displayName: string | null
      company: string | null
      notes: string | null
      labelsJson: string
      source: string
    }>
    signatures?: Array<{
      name: string
      accountEmail: string | null
      contentText: string
      contentHtml: string | null
      isDefault: boolean
    }>
    templates?: Array<{
      name: string
      category: string | null
      subject: string | null
      bodyText: string
      bodyHtml: string | null
    }>
    rules?: Array<{
      name: string
      status: string
      fromContains: string | null
      toContains: string | null
      subjectContains: string | null
      hasAttachment: boolean | null
      addLabelsJson: string
      archive: boolean
      markRead: boolean
      flag: boolean
      assignToAgentAccountEmail: string | null
    }>
    notifications?: Array<{
      name: string
      status: string
      accountEmail: string | null
      fromContains: string | null
      subjectContains: string | null
      keyword: string | null
      browserEnabled: boolean
      webhookUrl: string | null
    }>
    remoteImagePreferences?: Array<{
      scope: string
      key: string
      senderEmail: string | null
      accountEmail: string | null
    }>
    systemSettings?: Array<{
      key: string
      value: string
    }>
    userGroups?: Array<{
      name: string
      description: string | null
      roleTemplate: string | null
      status: string
      permissions: Array<{
        accountEmail: string
        canRead: boolean
        canWrite: boolean
        canSend: boolean
      }>
    }>
  }
}

export type ModuleImportStats = {
  created: number
  updated: number
  skipped: number
}

export type ImportResultSummary = {
  dryRun: boolean
  conflictMode: 'skip' | 'overwrite'
  hasEncryptedCredentials: boolean
  decryptedCredentialsCount: number
  modules: Partial<Record<DataTransferModule, ModuleImportStats>>
  warnings: string[]
}

const PASSPHRASE_SCRYPT_COST = 2 ** 17
const PASSPHRASE_SCRYPT_OPTIONS = { N: PASSPHRASE_SCRYPT_COST, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }
export const MIN_EXPORT_PASSPHRASE_LENGTH = 12

async function derivePassphraseKey(passphrase: string, salt: Buffer, cost: number) {
  return await scrypt(passphrase, salt, 32, { N: cost, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }) as Buffer
}

async function encryptWithPassphrase(plaintext: string, passphrase: string): Promise<EncryptedBundleValue> {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const key = await derivePassphraseKey(passphrase, salt, PASSPHRASE_SCRYPT_COST)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return {
    alg: 'aes-256-gcm',
    kdf: 'scrypt',
    cost: PASSPHRASE_SCRYPT_COST,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  }
}

async function decryptWithPassphrase(bundle: EncryptedBundleValue, passphrase: string): Promise<string> {
  const salt = Buffer.from(bundle.salt, 'base64')
  const iv = Buffer.from(bundle.iv, 'base64')
  const tag = Buffer.from(bundle.tag, 'base64')
  const ciphertext = Buffer.from(bundle.ciphertext, 'base64')
  // 旧备份没有 cost 字段，按 Node 默认成本回退，保证既有备份仍可恢复。
  const cost = typeof bundle.cost === 'number' && bundle.cost >= 2 && bundle.cost <= 2 ** 20
    ? bundle.cost
    : 2 ** 14
  const key = await derivePassphraseKey(passphrase, salt, cost)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
}

export function normalizeRequestedModules(raw: unknown, isAdmin: boolean): DataTransferModule[] {
  const allowed = new Set(ALL_DATA_MODULES)
  const list = Array.isArray(raw)
    ? raw.filter((item): item is DataTransferModule => typeof item === 'string' && allowed.has(item as DataTransferModule))
    : ALL_DATA_MODULES
  const unique = [...new Set(list)]
  return unique.filter((mod) => isAdmin || !ADMIN_ONLY_MODULES.has(mod))
}

export async function exportUserData(params: {
  user: DataTransferActor
  authorizedAccountIds: string[]
  modules: DataTransferModule[]
  includeCredentials?: boolean
  passphrase?: string
}): Promise<ExportedBackupPayload> {
  const isAdmin = params.user.role === 'admin'
  const modules = normalizeRequestedModules(params.modules, isAdmin)
  const includeCredentials = Boolean(params.includeCredentials && isAdmin)
  const passphrase = (params.passphrase ?? '').trim()

  if (includeCredentials && passphrase.length < MIN_EXPORT_PASSPHRASE_LENGTH) {
    throw new Error(`包含邮箱密码/授权码导出时，请设置至少 ${MIN_EXPORT_PASSPHRASE_LENGTH} 位加密口令`)
  }

  const allAccounts = await prisma.account.findMany({
    where: {
      ...mailboxScope({ ...params.user, status: 'active' }),
      ...(isAdmin ? { ownerUserId: null } : { id: { in: params.authorizedAccountIds } }),
    },
    orderBy: { createdAt: 'asc' },
  })
  const accountEmailById = new Map(allAccounts.map((acc) => [acc.id, acc.email]))

  const data: ExportedBackupPayload['data'] = {}
  let hasEncryptedCredentials = false

  if (modules.includes('accounts')) {
    // 逐个派生密钥：scrypt N=2^17 单次约需 134MB，并行会按账户数放大内存。
    const accountItems: ExportedAccountItem[] = []
    for (const acc of allAccounts) {
      let encryptedPassword: EncryptedBundleValue | null | undefined = undefined
      if (includeCredentials && acc.password) {
        try {
          const plain = decryptSecret(acc.password)
          if (plain) {
            encryptedPassword = await encryptWithPassphrase(plain, passphrase)
            hasEncryptedCredentials = true
          }
        } catch {
          encryptedPassword = null
        }
      }
      accountItems.push({
        email: acc.email,
        displayName: acc.displayName,
        provider: acc.provider,
        authType: acc.authType,
        host: acc.host,
        port: acc.port,
        tls: acc.tls,
        username: acc.username,
        smtpHost: acc.smtpHost,
        smtpPort: acc.smtpPort,
        smtpTls: acc.smtpTls,
        smtpUsername: acc.smtpUsername,
        syncEnabled: acc.syncEnabled,
        idleEnabled: acc.idleEnabled,
        syncFoldersJson: acc.syncFoldersJson,
        syncInitialDays: acc.syncInitialDays,
        syncSpecialFolders: acc.syncSpecialFolders,
        syncIntervalMs: acc.syncIntervalMs,
        syncMaxMessages: acc.syncMaxMessages,
        syncMaxBodyChars: acc.syncMaxBodyChars,
        isAgentDedicated: acc.isAgentDedicated,
        ...(includeCredentials ? { encryptedPassword } : {}),
      })
    }
    data.accounts = accountItems
  }

  if (modules.includes('contacts')) {
    const contacts = await prisma.contact.findMany({
      where: isAdmin
        ? { OR: [{ ownerUserId: params.user.id }, { scope: 'shared' }] }
        : { ownerUserId: params.user.id, scope: 'personal' },
      orderBy: { createdAt: 'asc' },
    })
    data.contacts = contacts.map((c) => ({
      scope: c.scope,
      email: c.email,
      displayName: c.displayName,
      company: c.company,
      notes: c.notes,
      labelsJson: c.labelsJson,
      source: c.source,
    }))
  }

  if (modules.includes('signatures')) {
    const signatures = await prisma.mailSignature.findMany({
      where: { userId: params.user.id },
      orderBy: { createdAt: 'asc' },
    })
    data.signatures = signatures.map((s) => ({
      name: s.name,
      accountEmail: s.accountId ? (accountEmailById.get(s.accountId) ?? null) : null,
      contentText: s.contentText,
      contentHtml: s.contentHtml,
      isDefault: s.isDefault,
    }))
  }

  if (modules.includes('templates')) {
    const templates = await prisma.mailTemplate.findMany({
      where: { userId: params.user.id },
      orderBy: { createdAt: 'asc' },
    })
    data.templates = templates.map((t) => ({
      name: t.name,
      category: t.category,
      subject: t.subject,
      bodyText: t.bodyText,
      bodyHtml: t.bodyHtml,
    }))
  }

  if (modules.includes('rules')) {
    const rules = await prisma.mailRule.findMany({
      where: { userId: params.user.id },
      orderBy: { createdAt: 'asc' },
    })
    data.rules = rules.map((r) => ({
      name: r.name,
      status: r.status,
      fromContains: r.fromContains,
      toContains: r.toContains,
      subjectContains: r.subjectContains,
      hasAttachment: r.hasAttachment,
      addLabelsJson: r.addLabelsJson,
      archive: r.archive,
      markRead: r.markRead,
      flag: r.flag,
      assignToAgentAccountEmail: r.assignToAgentAccountId
        ? (accountEmailById.get(r.assignToAgentAccountId) ?? null)
        : null,
    }))
  }

  if (modules.includes('notifications')) {
    const notifications = await prisma.notificationRule.findMany({
      where: { userId: params.user.id },
      orderBy: { createdAt: 'asc' },
    })
    data.notifications = notifications.map((n) => ({
      name: n.name,
      status: n.status,
      accountEmail: n.accountId ? (accountEmailById.get(n.accountId) ?? null) : null,
      fromContains: n.fromContains,
      subjectContains: n.subjectContains,
      keyword: n.keyword,
      browserEnabled: n.browserEnabled,
      webhookUrl: n.webhookUrl,
    }))
  }

  if (modules.includes('remoteImagePreferences')) {
    const prefs = await prisma.remoteImagePreference.findMany({
      where: { userId: params.user.id },
      orderBy: { createdAt: 'asc' },
    })
    data.remoteImagePreferences = prefs.map((p) => ({
      scope: p.scope,
      key: p.key,
      senderEmail: p.senderEmail,
      accountEmail: p.accountId ? (accountEmailById.get(p.accountId) ?? null) : null,
    }))
  }

  if (isAdmin && modules.includes('systemSettings')) {
    const settings = await prisma.systemSetting.findMany({
      where: { key: { in: Object.keys(getSystemSettingsDefaults()) } },
      orderBy: { key: 'asc' },
    })
    data.systemSettings = settings.map((s) => ({ key: s.key, value: s.value }))
  }

  if (isAdmin && modules.includes('userGroups')) {
    const groups = await prisma.userGroup.findMany({
      include: { permissions: true },
      orderBy: { createdAt: 'asc' },
    })
    data.userGroups = groups.map((g) => ({
      name: g.name,
      description: g.description,
      roleTemplate: g.roleTemplate,
      status: g.status,
      permissions: g.permissions
        .map((perm) => {
          const accountEmail = accountEmailById.get(perm.accountId)
          if (!accountEmail) return null
          return {
            accountEmail,
            canRead: perm.canRead,
            canWrite: perm.canWrite,
            canSend: perm.canSend,
          }
        })
        .filter((item): item is NonNullable<typeof item> => Boolean(item)),
    }))
  }

  return {
    schemaVersion: DATA_EXPORT_SCHEMA_VERSION,
    app: 'koi-mail',
    exportedAt: new Date().toISOString(),
    exportedBy: params.user.email,
    scope: isAdmin ? 'admin' : 'personal',
    hasEncryptedCredentials,
    modules,
    data,
  }
}

export async function importUserData(params: {
  user: DataTransferActor
  payload: unknown
  dryRun?: boolean
  conflictMode?: 'skip' | 'overwrite'
  passphrase?: string
  selectedModules?: DataTransferModule[]
}): Promise<ImportResultSummary> {
  if (!params.payload || typeof params.payload !== 'object') {
    throw new Error('导入文件格式无效，必须是 JSON 对象')
  }
  const raw = params.payload as Partial<ExportedBackupPayload>
  if (!['koi-mail', 'lumina-mail'].includes(raw.app ?? '') || raw.schemaVersion !== DATA_EXPORT_SCHEMA_VERSION || !raw.data || typeof raw.data !== 'object') {
    throw new Error('不支持的备份文件格式或版本（仅支持 Koi Mail / Lumina Mail v1 备份）')
  }

  const isAdmin = params.user.role === 'admin'
  const dryRun = params.dryRun !== false
  const conflictMode = params.conflictMode === 'overwrite' ? 'overwrite' : 'skip'
  const passphrase = (params.passphrase ?? '').trim()
  const allowedModules = new Set(
    params.selectedModules?.length
      ? normalizeRequestedModules(params.selectedModules, isAdmin)
      : normalizeRequestedModules(ALL_DATA_MODULES, isAdmin),
  )

  const summary: ImportResultSummary = {
    dryRun,
    conflictMode,
    hasEncryptedCredentials: Boolean(raw.hasEncryptedCredentials),
    decryptedCredentialsCount: 0,
    modules: {},
    warnings: [],
  }

  const existingAccounts = await prisma.account.findMany({
    where: isAdmin ? { ownerUserId: null } : mailboxScope({ ...params.user, status: 'active' }, 'canWrite'),
  })
  const accountIdByEmail = new Map(existingAccounts.map((a) => [a.email.toLowerCase(), a.id]))

  // 先解密全部凭据再开始写入：口令错误必须在任何写操作之前失败，
  // 否则会在库里留下半导入状态。
  const decryptedPasswords = new Map<string, string>()
  if (isAdmin && allowedModules.has('accounts') && Array.isArray(raw.data.accounts) && passphrase) {
    for (const item of raw.data.accounts) {
      const email = typeof item?.email === 'string' ? item.email.trim().toLowerCase() : ''
      if (!email || !item.encryptedPassword || typeof item.encryptedPassword !== 'object') continue
      try {
        decryptedPasswords.set(email, await decryptWithPassphrase(item.encryptedPassword, passphrase))
      } catch {
        throw new Error('解密口令错误，无法解密备份中的邮箱密码/授权码')
      }
    }
  }

  // 1. Accounts (admin only for write)
  if (allowedModules.has('accounts') && Array.isArray(raw.data.accounts)) {
    const stats: ModuleImportStats = { created: 0, updated: 0, skipped: 0 }
    if (!isAdmin) {
      stats.skipped = raw.data.accounts.length
      summary.warnings.push('非管理员账号无法导入邮箱连接配置，已跳过邮箱账号模块')
    } else {
      for (const item of raw.data.accounts) {
        const email = typeof item?.email === 'string' ? item.email.trim().toLowerCase() : ''
        if (!email || !email.includes('@')) {
          stats.skipped += 1
          continue
        }

        let nextEncryptedPassword: string | undefined = undefined
        if (item.encryptedPassword && typeof item.encryptedPassword === 'object') {
          if (!passphrase) {
            summary.warnings.push(`邮箱 ${email} 包含加密凭据，但未提供解密口令，将仅导入连接参数`)
          } else {
            const plain = decryptedPasswords.get(email)
            if (plain) {
              nextEncryptedPassword = encryptSecret(plain) ?? undefined
              summary.decryptedCredentialsCount += 1
            }
          }
        }

        const existingId = accountIdByEmail.get(email)
        const baseFields = {
          displayName: item.displayName ?? null,
          provider: ['custom', 'gmail', 'outlook'].includes(item.provider) ? item.provider : 'custom',
          authType: item.authType === 'oauth' ? 'oauth' : 'password',
          host: item.host ?? null,
          port: typeof item.port === 'number' ? item.port : null,
          tls: item.tls !== false,
          username: item.username ?? email,
          smtpHost: item.smtpHost ?? null,
          smtpPort: typeof item.smtpPort === 'number' ? item.smtpPort : null,
          smtpTls: item.smtpTls ?? true,
          smtpUsername: item.smtpUsername ?? email,
          syncEnabled: item.syncEnabled !== false,
          idleEnabled: item.idleEnabled !== false,
          syncFoldersJson: typeof item.syncFoldersJson === 'string' ? item.syncFoldersJson : '["INBOX"]',
          syncInitialDays: typeof item.syncInitialDays === 'number' ? item.syncInitialDays : 30,
          syncSpecialFolders: Boolean(item.syncSpecialFolders),
          syncIntervalMs: typeof item.syncIntervalMs === 'number' ? item.syncIntervalMs : null,
          syncMaxMessages: typeof item.syncMaxMessages === 'number' ? item.syncMaxMessages : 500,
          syncMaxBodyChars: typeof item.syncMaxBodyChars === 'number' ? item.syncMaxBodyChars : null,
          isAgentDedicated: Boolean(item.isAgentDedicated),
        }

        if (existingId) {
          if (conflictMode === 'overwrite') {
            stats.updated += 1
            if (!dryRun) {
              await prisma.account.update({
                where: { id: existingId },
                data: {
                  ...baseFields,
                  ...(nextEncryptedPassword ? { password: nextEncryptedPassword, status: 'connected' } : {}),
                },
              })
            }
          } else {
            stats.skipped += 1
          }
        } else {
          stats.created += 1
          if (!dryRun) {
            const created = await prisma.account.create({
              data: {
                email,
                ...baseFields,
                status: nextEncryptedPassword ? 'connected' : 'disabled',
                password: nextEncryptedPassword ?? null,
              },
            })
            accountIdByEmail.set(email, created.id)
          }
        }
      }
    }
    summary.modules.accounts = stats
  }

  // 2. Contacts
  if (allowedModules.has('contacts') && Array.isArray(raw.data.contacts)) {
    const stats: ModuleImportStats = { created: 0, updated: 0, skipped: 0 }
    for (const item of raw.data.contacts) {
      const email = typeof item?.email === 'string' ? item.email.trim().toLowerCase() : ''
      if (!email || !email.includes('@')) {
        stats.skipped += 1
        continue
      }
      const scope = item.scope === 'shared' && isAdmin ? 'shared' : 'personal'
      const ownerUserId = scope === 'shared' ? null : params.user.id
      const existing = await prisma.contact.findFirst({
        where: { email, scope, ownerUserId },
      })
      if (existing) {
        if (conflictMode === 'overwrite') {
          stats.updated += 1
          if (!dryRun) {
            await prisma.contact.update({
              where: { id: existing.id },
              data: {
                displayName: item.displayName ?? existing.displayName,
                company: item.company ?? existing.company,
                notes: item.notes ?? existing.notes,
                labelsJson: typeof item.labelsJson === 'string' ? item.labelsJson : existing.labelsJson,
              },
            })
          }
        } else {
          stats.skipped += 1
        }
      } else {
        stats.created += 1
        if (!dryRun) {
          await prisma.contact.create({
            data: {
              ownerUserId,
              scope,
              email,
              displayName: item.displayName ?? null,
              company: item.company ?? null,
              notes: item.notes ?? null,
              labelsJson: typeof item.labelsJson === 'string' ? item.labelsJson : '[]',
              source: item.source === 'history' ? 'history' : 'manual',
            },
          })
        }
      }
    }
    summary.modules.contacts = stats
  }

  // 3. Signatures
  if (allowedModules.has('signatures') && Array.isArray(raw.data.signatures)) {
    const stats: ModuleImportStats = { created: 0, updated: 0, skipped: 0 }
    const existingList = await prisma.mailSignature.findMany({ where: { userId: params.user.id } })
    const byName = new Map(existingList.map((s) => [s.name.toLowerCase(), s]))
    for (const item of raw.data.signatures) {
      const name = typeof item?.name === 'string' ? item.name.trim() : ''
      if (!name) {
        stats.skipped += 1
        continue
      }
      const accountId = item.accountEmail ? (accountIdByEmail.get(item.accountEmail.toLowerCase()) ?? null) : null
      const existing = byName.get(name.toLowerCase())
      if (existing) {
        if (conflictMode === 'overwrite') {
          stats.updated += 1
          if (!dryRun) {
            await prisma.mailSignature.update({
              where: { id: existing.id },
              data: {
                accountId,
                contentText: item.contentText ?? '',
                contentHtml: item.contentHtml ?? null,
                isDefault: Boolean(item.isDefault),
              },
            })
          }
        } else {
          stats.skipped += 1
        }
      } else {
        stats.created += 1
        if (!dryRun) {
          await prisma.mailSignature.create({
            data: {
              userId: params.user.id,
              accountId,
              name,
              contentText: item.contentText ?? '',
              contentHtml: item.contentHtml ?? null,
              isDefault: Boolean(item.isDefault),
            },
          })
        }
      }
    }
    summary.modules.signatures = stats
  }

  // 4. Templates
  if (allowedModules.has('templates') && Array.isArray(raw.data.templates)) {
    const stats: ModuleImportStats = { created: 0, updated: 0, skipped: 0 }
    const existingList = await prisma.mailTemplate.findMany({ where: { userId: params.user.id } })
    const byName = new Map(existingList.map((t) => [t.name.toLowerCase(), t]))
    for (const item of raw.data.templates) {
      const name = typeof item?.name === 'string' ? item.name.trim() : ''
      if (!name) {
        stats.skipped += 1
        continue
      }
      const existing = byName.get(name.toLowerCase())
      if (existing) {
        if (conflictMode === 'overwrite') {
          stats.updated += 1
          if (!dryRun) {
            await prisma.mailTemplate.update({
              where: { id: existing.id },
              data: {
                category: item.category ?? null,
                subject: item.subject ?? null,
                bodyText: item.bodyText ?? '',
                bodyHtml: item.bodyHtml ?? null,
              },
            })
          }
        } else {
          stats.skipped += 1
        }
      } else {
        stats.created += 1
        if (!dryRun) {
          await prisma.mailTemplate.create({
            data: {
              userId: params.user.id,
              name,
              category: item.category ?? null,
              subject: item.subject ?? null,
              bodyText: item.bodyText ?? '',
              bodyHtml: item.bodyHtml ?? null,
            },
          })
        }
      }
    }
    summary.modules.templates = stats
  }

  // 5. Rules
  if (allowedModules.has('rules') && Array.isArray(raw.data.rules)) {
    const stats: ModuleImportStats = { created: 0, updated: 0, skipped: 0 }
    const existingList = await prisma.mailRule.findMany({ where: { userId: params.user.id } })
    const byName = new Map(existingList.map((r) => [r.name.toLowerCase(), r]))
    for (const item of raw.data.rules) {
      const name = typeof item?.name === 'string' ? item.name.trim() : ''
      if (!name) {
        stats.skipped += 1
        continue
      }
      const assignToAgentAccountId = item.assignToAgentAccountEmail
        ? (accountIdByEmail.get(item.assignToAgentAccountEmail.toLowerCase()) ?? null)
        : null
      const ruleData = {
        status: item.status === 'disabled' ? 'disabled' : 'active',
        fromContains: item.fromContains ?? null,
        toContains: item.toContains ?? null,
        subjectContains: item.subjectContains ?? null,
        hasAttachment: typeof item.hasAttachment === 'boolean' ? item.hasAttachment : null,
        addLabelsJson: typeof item.addLabelsJson === 'string' ? item.addLabelsJson : '[]',
        archive: Boolean(item.archive),
        markRead: Boolean(item.markRead),
        flag: Boolean(item.flag),
        assignToAgentAccountId,
      }
      const existing = byName.get(name.toLowerCase())
      if (existing) {
        if (conflictMode === 'overwrite') {
          stats.updated += 1
          if (!dryRun) {
            await prisma.mailRule.update({ where: { id: existing.id }, data: ruleData })
          }
        } else {
          stats.skipped += 1
        }
      } else {
        stats.created += 1
        if (!dryRun) {
          await prisma.mailRule.create({
            data: { userId: params.user.id, name, ...ruleData },
          })
        }
      }
    }
    summary.modules.rules = stats
  }

  // 6. Notifications
  if (allowedModules.has('notifications') && Array.isArray(raw.data.notifications)) {
    const stats: ModuleImportStats = { created: 0, updated: 0, skipped: 0 }
    const existingList = await prisma.notificationRule.findMany({ where: { userId: params.user.id } })
    const byName = new Map(existingList.map((n) => [n.name.toLowerCase(), n]))
    for (const item of raw.data.notifications) {
      const name = typeof item?.name === 'string' ? item.name.trim() : ''
      if (!name) {
        stats.skipped += 1
        continue
      }
      const accountId = item.accountEmail ? (accountIdByEmail.get(item.accountEmail.toLowerCase()) ?? null) : null
      const notifData = {
        status: item.status === 'disabled' ? 'disabled' : 'active',
        accountId,
        fromContains: item.fromContains ?? null,
        subjectContains: item.subjectContains ?? null,
        keyword: item.keyword ?? null,
        browserEnabled: item.browserEnabled !== false,
        webhookUrl: item.webhookUrl ?? null,
      }
      const existing = byName.get(name.toLowerCase())
      if (existing) {
        if (conflictMode === 'overwrite') {
          stats.updated += 1
          if (!dryRun) {
            await prisma.notificationRule.update({ where: { id: existing.id }, data: notifData })
          }
        } else {
          stats.skipped += 1
        }
      } else {
        stats.created += 1
        if (!dryRun) {
          await prisma.notificationRule.create({
            data: { userId: params.user.id, name, ...notifData },
          })
        }
      }
    }
    summary.modules.notifications = stats
  }

  // 7. Remote Image Preferences
  if (allowedModules.has('remoteImagePreferences') && Array.isArray(raw.data.remoteImagePreferences)) {
    const stats: ModuleImportStats = { created: 0, updated: 0, skipped: 0 }
    const existingList = await prisma.remoteImagePreference.findMany({ where: { userId: params.user.id } })
    const byKey = new Map(existingList.map((p) => [p.key, p]))
    for (const item of raw.data.remoteImagePreferences) {
      const key = typeof item?.key === 'string' ? item.key.trim() : ''
      if (!key) {
        stats.skipped += 1
        continue
      }
      const accountId = item.accountEmail ? (accountIdByEmail.get(item.accountEmail.toLowerCase()) ?? null) : null
      if (byKey.has(key)) {
        stats.skipped += 1
      } else {
        stats.created += 1
        if (!dryRun) {
          await prisma.remoteImagePreference.create({
            data: {
              userId: params.user.id,
              scope: item.scope === 'account' ? 'account' : 'sender',
              key,
              senderEmail: item.senderEmail ?? null,
              accountId,
            },
          })
        }
      }
    }
    summary.modules.remoteImagePreferences = stats
  }

  // 8. System Settings (admin only)
  if (isAdmin && allowedModules.has('systemSettings') && Array.isArray(raw.data.systemSettings)) {
    const stats: ModuleImportStats = { created: 0, updated: 0, skipped: 0 }
    const existingList = await prisma.systemSetting.findMany()
    const byKey = new Map(existingList.map((s) => [s.key, s]))
    for (const item of raw.data.systemSettings) {
      const key = typeof item?.key === 'string' ? item.key.trim() : ''
      if (!Object.hasOwn(getSystemSettingsDefaults(), key) || typeof item?.value !== 'string') {
        stats.skipped += 1
        continue
      }
      if (byKey.has(key)) {
        if (conflictMode === 'overwrite') {
          stats.updated += 1
          if (!dryRun) {
            await prisma.systemSetting.update({ where: { key }, data: { value: item.value } })
          }
        } else {
          stats.skipped += 1
        }
      } else {
        stats.created += 1
        if (!dryRun) {
          await prisma.systemSetting.create({ data: { key, value: item.value } })
        }
      }
    }
    if (!dryRun) await refreshSystemSettingsCache()
    summary.modules.systemSettings = stats
  }

  // 9. User Groups (admin only)
  if (isAdmin && allowedModules.has('userGroups') && Array.isArray(raw.data.userGroups)) {
    const stats: ModuleImportStats = { created: 0, updated: 0, skipped: 0 }
    const existingList = await prisma.userGroup.findMany()
    const byName = new Map(existingList.map((g) => [g.name.toLowerCase(), g]))
    for (const item of raw.data.userGroups) {
      const name = typeof item?.name === 'string' ? item.name.trim() : ''
      if (!name) {
        stats.skipped += 1
        continue
      }
      const existing = byName.get(name.toLowerCase())
      if (existing) {
        if (conflictMode === 'overwrite') {
          stats.updated += 1
          if (!dryRun) {
            await prisma.userGroup.update({
              where: { id: existing.id },
              data: {
                description: item.description ?? null,
                roleTemplate: item.roleTemplate ?? null,
                status: item.status === 'disabled' ? 'disabled' : 'active',
              },
            })
          }
        } else {
          stats.skipped += 1
        }
      } else {
        stats.created += 1
        if (!dryRun) {
          const created = await prisma.userGroup.create({
            data: {
              name,
              description: item.description ?? null,
              roleTemplate: item.roleTemplate ?? null,
              status: item.status === 'disabled' ? 'disabled' : 'active',
            },
          })
          if (Array.isArray(item.permissions)) {
            for (const perm of item.permissions) {
              const accId = accountIdByEmail.get(perm.accountEmail?.toLowerCase?.() ?? '')
              if (!accId) continue
              await prisma.userGroupMailboxPermission.upsert({
                where: { groupId_accountId: { groupId: created.id, accountId: accId } },
                create: {
                  groupId: created.id,
                  accountId: accId,
                  canRead: perm.canRead !== false,
                  canWrite: Boolean(perm.canWrite),
                  canSend: Boolean(perm.canSend),
                },
                update: {
                  canRead: perm.canRead !== false,
                  canWrite: Boolean(perm.canWrite),
                  canSend: Boolean(perm.canSend),
                },
              })
            }
          }
        }
      }
    }
    summary.modules.userGroups = stats
  }

  return summary
}

function encodeMimeHeader(value: string) {
  if (/^[\x20-\x7E]*$/.test(value)) return value
  return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`
}

function wrapBase64(buffer: Buffer) {
  return buffer.toString('base64').replace(/.{1,76}/g, '$&\r\n').trimEnd()
}

function sanitizeHeaderValue(value: string) {
  return value.replace(/[\r\n]+/g, ' ').trim()
}

export async function buildEmailEml(email: {
  id: string
  messageId: string
  inReplyTo: string | null
  referencesJson: string
  subject: string
  fromName: string | null
  fromAddress: string
  to: string
  cc: string | null
  date: Date
  bodyText: string | null
  bodyHtml: string | null
  attachments: Array<{
    filename: string
    contentType: string
    content: Uint8Array<ArrayBuffer> | null
    contentPath: string | null
    scanStatus: string
  }>
}): Promise<{ filename: string; content: Buffer }> {
  const fromHeader = email.fromName
    ? `${encodeMimeHeader(sanitizeHeaderValue(email.fromName))} <${sanitizeHeaderValue(email.fromAddress)}>`
    : sanitizeHeaderValue(email.fromAddress)

  const headers: string[] = [
    `Date: ${email.date.toUTCString()}`,
    `From: ${fromHeader}`,
    `To: ${sanitizeHeaderValue(email.to)}`,
  ]
  if (email.cc?.trim()) {
    headers.push(`Cc: ${sanitizeHeaderValue(email.cc)}`)
  }
  headers.push(`Subject: ${encodeMimeHeader(sanitizeHeaderValue(email.subject || '(No Subject)'))}`)
  if (email.messageId?.trim()) {
    const mid = sanitizeHeaderValue(email.messageId)
    headers.push(`Message-ID: ${mid.startsWith('<') ? mid : `<${mid}>`}`)
  }
  if (email.inReplyTo?.trim()) {
    const irt = sanitizeHeaderValue(email.inReplyTo)
    headers.push(`In-Reply-To: ${irt.startsWith('<') ? irt : `<${irt}>`}`)
  }
  try {
    const refs = JSON.parse(email.referencesJson || '[]')
    if (Array.isArray(refs) && refs.length) {
      const formatted = refs
        .filter((r): r is string => typeof r === 'string' && Boolean(r.trim()))
        .map((r) => {
          const clean = sanitizeHeaderValue(r)
          return clean.startsWith('<') ? clean : `<${clean}>`
        })
      if (formatted.length) {
        headers.push(`References: ${formatted.join(' ')}`)
      }
    }
  } catch {
    // ignore malformed referencesJson
  }
  headers.push('MIME-Version: 1.0')

  const textPart = email.bodyText ?? ''
  const htmlPart = email.bodyHtml ?? ''
  const altBoundary = `----=_KoiAlt_${randomBytes(8).toString('hex')}`
  const mixedBoundary = `----=_KoiMix_${randomBytes(8).toString('hex')}`

  const readableAttachments: Array<{ filename: string; contentType: string; buffer: Buffer }> = []
  for (const att of email.attachments) {
    if (att.scanStatus === 'infected') continue
    const buf = await readStoredAttachmentContent(att)
    if (buf) {
      readableAttachments.push({
        filename: att.filename || 'attachment',
        contentType: att.contentType || 'application/octet-stream',
        buffer: buf,
      })
    }
  }

  let bodySection = ''
  if (textPart && htmlPart) {
    bodySection = [
      `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
      '',
      `--${altBoundary}`,
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(Buffer.from(textPart, 'utf8')),
      `--${altBoundary}`,
      'Content-Type: text/html; charset=utf-8',
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(Buffer.from(htmlPart, 'utf8')),
      `--${altBoundary}--`,
    ].join('\r\n')
  } else if (htmlPart) {
    bodySection = [
      'Content-Type: text/html; charset=utf-8',
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(Buffer.from(htmlPart, 'utf8')),
    ].join('\r\n')
  } else {
    bodySection = [
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(Buffer.from(textPart, 'utf8')),
    ].join('\r\n')
  }

  let fullEml = ''
  if (readableAttachments.length > 0) {
    const parts = [
      ...headers,
      `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
      '',
      `--${mixedBoundary}`,
      bodySection,
    ]
    for (const att of readableAttachments) {
      const encodedName = encodeMimeHeader(sanitizeHeaderValue(att.filename))
      parts.push(
        `--${mixedBoundary}`,
        `Content-Type: ${sanitizeHeaderValue(att.contentType)}; name="${encodedName}"`,
        'Content-Transfer-Encoding: base64',
        `Content-Disposition: attachment; filename="${encodedName}"`,
        '',
        wrapBase64(att.buffer),
      )
    }
    parts.push(`--${mixedBoundary}--`, '')
    fullEml = parts.join('\r\n')
  } else {
    fullEml = [...headers, bodySection, ''].join('\r\n')
  }

  const safeBase = (email.subject || 'email')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .trim()
    .slice(0, 60) || 'email'

  return {
    filename: `${safeBase}.eml`,
    content: Buffer.from(fullEml, 'utf8'),
  }
}
