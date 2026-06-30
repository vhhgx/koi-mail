<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

type AuthUser = {
  id: string
  email: string
  displayName: string | null
  role: string
  status: string
}

type AuthResponse = {
  user: AuthUser | null
  setupRequired: boolean
}

type Account = {
  id: string
  email: string
  displayName: string | null
  provider: string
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
  unreadCount: number
  totalCount: number
  isAgentDedicated: boolean
  defaultAgentAppId: string | null
}

type AccountForm = {
  id: string | null
  email: string
  displayName: string
  provider: string
  host: string
  port: number | ''
  tls: boolean
  username: string
  password: string
  smtpHost: string
  smtpPort: number | ''
  smtpTls: boolean
  smtpUsername: string
  syncEnabled: boolean
  idleEnabled: boolean
}

type AccountDiagnostics = {
  accountId: string
  status: string
  imapConfigured: boolean
  smtpConfigured: boolean
  authConfigured: boolean
  canSync: boolean
  canSend: boolean
  lastSyncAt: string | null
  lastError: string | null
  issues: string[]
  runtime: {
    schedulerDisabled: boolean
    idleWatchersDisabled: boolean
    mailSecretConfigured: boolean
    canRunIdleWatcher: boolean
    syncIntervalMs: number
  }
}

type AccountFolder = {
  path: string
  name: string
  role: string
  source: string
}

type SyncLog = {
  id: string
  accountId: string
  status: string
  mode: string
  message: string | null
  newCount: number
  startedAt: string
  endedAt: string | null
}

type EmailListItem = {
  id: string
  accountId: string
  subject: string
  fromName: string | null
  fromAddress: string
  date: string
  isRead: boolean
  isFlagged: boolean
  isDeleted?: boolean
  hasAttachment: boolean
  snippet: string | null
  account: {
    id: string
    email: string
    displayName: string | null
  }
}

type MailAttachment = {
  id: string | null
  filename: string
  contentType: string
  size: number
  downloadable: boolean
  downloadUnavailableReason: string | null
  scanStatus: string
  scanVerdict: string | null
  scanDetail: string | null
}

type SentMessage = {
  id: string
  accountId: string
  to: string
  cc: string | null
  bcc: string | null
  subject: string
  bodyText: string | null
  bodyHtml: string | null
  messageId: string | null
  status: string
  error: string | null
  sentAt: string
  attachments?: MailAttachment[]
  account: {
    id: string
    email: string
    displayName: string | null
  }
}

type DraftMessage = {
  id: string
  accountId: string
  to: string | null
  cc: string | null
  bcc: string | null
  subject: string | null
  bodyText: string | null
  bodyHtml: string | null
  updatedAt: string
  attachments?: MailAttachment[]
  account: {
    id: string
    email: string
    displayName: string | null
  }
}

type ContactItem = {
  id: string
  email: string
  displayName: string | null
  company: string | null
  scope: string
}

type MailSignature = {
  id: string
  accountId: string | null
  name: string
  contentText: string
  isDefault: boolean
}

type MailTemplate = {
  id: string
  name: string
  category: string | null
  subject: string | null
  bodyText: string
}

type MailRule = {
  id: string
  name: string
  status: string
  fromContains: string | null
  toContains: string | null
  subjectContains: string | null
  hasAttachment: boolean | null
  addLabels: string[]
  archive: boolean
  markRead: boolean
  flag: boolean
  assignToAgentAccountId: string | null
  executionCount?: number
  createdAt: string
  updatedAt: string
}

type MailRuleExecution = {
  id: string
  ruleId: string
  ruleName: string | null
  emailId: string
  emailSubject: string | null
  emailFromAddress: string | null
  accountId: string
  actions: string[]
  matchedAt: string
}

type NotificationRule = {
  id: string
  name: string
  status: string
  accountId: string | null
  fromContains: string | null
  subjectContains: string | null
  keyword: string | null
  browserEnabled: boolean
  webhookUrl: string | null
  createdAt: string
  updatedAt: string
}

type NotificationLog = {
  id: string
  ruleId: string
  ruleName: string | null
  emailId: string
  emailSubject: string | null
  emailFromAddress: string | null
  accountId: string
  channel: string
  status: string
  errorSummary: string | null
  createdAt: string
}

type ManagedUser = {
  id: string
  email: string
  displayName: string | null
  role: string
  status: string
  permissions: Array<{
    id: string
    accountId: string
    canRead: boolean
    canWrite: boolean
    canSend: boolean
    account: {
      id: string
      email: string
      displayName: string | null
    } | null
  }>
  groups: Array<{
    id: string
    name: string
    status: string
  }>
  createdAt: string
  updatedAt: string
}

type UserGroup = {
  id: string
  name: string
  description: string | null
  roleTemplate: string | null
  status: string
  members: Array<{
    id: string
    userId: string
    user: {
      id: string
      email: string
      displayName: string | null
      role: string
      status: string
    } | null
  }>
  permissions: Array<{
    id: string
    accountId: string
    canRead: boolean
    canWrite: boolean
    canSend: boolean
    account: {
      id: string
      email: string
      displayName: string | null
    } | null
  }>
  createdAt: string
  updatedAt: string
}

type SystemSettings = {
  syncIntervalMs: number
  sessionTtlDays: number
  remoteImageDefaultPolicy: string
  allowUserSend: boolean
  allowAgentAutoExecute: boolean
  maxAttachmentDownloadBytes: number
  agentRateLimitPerMinute: number
}

type AuditLog = {
  id: string
  actorType: string
  actorEmail: string | null
  action: string
  targetType: string | null
  status: string
  createdAt: string
}

type AdminSession = {
  id: string
  userId: string
  user: {
    email: string
    displayName: string | null
  }
  ip: string | null
  userAgent: string | null
  lastSeenAt: string | null
  expiresAt: string
  revokedAt: string | null
  isCurrent: boolean
}

type RetryJob = {
  id: string
  type: string
  status: string
  accountId: string | null
  attemptCount: number
  maxAttempts: number
  nextRunAt: string
  lastError: string | null
}

type AccountHealthItem = {
  id: string
  email: string
  displayName: string | null
  healthStatus: string
  status: string
  canSync: boolean
  canSend: boolean
  retry: { pending: number, running: number, failed: number }
  counts: { total: number, unread: number, attachments: number }
  issues: string[]
}

type EmailDetail = EmailListItem & {
  to: string
  cc: string | null
  bodyText: string | null
  bodyHtml: string | null
  attachments?: MailAttachment[]
}

type AutomationTab = 'rules' | 'notifications'
type AdminTab = 'users' | 'groups' | 'ops'

const auth = ref<AuthResponse | null>(null)
const isBooting = ref(true)
const isSubmitting = ref(false)
const isMailboxLoading = ref(false)
const isSyncing = ref(false)
const isSending = ref(false)
const isSavingDraft = ref(false)
const isSavingAccount = ref(false)
const isSavingAutomation = ref(false)
const isSavingAdmin = ref(false)
const isTestingAccount = ref(false)
const showCompose = ref(false)
const showAccountSettings = ref(false)
const showAutomationSettings = ref(false)
const showAdminSettings = ref(false)
const errorMessage = ref('')
const composeNotice = ref('')
const accountNotice = ref('')
const automationNotice = ref('')
const adminNotice = ref('')
const route = ref(window.location.pathname)
const mailboxView = ref<'new' | 'all' | 'starred' | 'history' | 'sent' | 'drafts'>('new')
const selectedAccountId = ref<string | null>(null)
const selectedEmailId = ref<string | null>(null)
const automationTab = ref<AutomationTab>('rules')
const adminTab = ref<AdminTab>('users')
const accounts = ref<Account[]>([])
const emails = ref<EmailListItem[]>([])
const sentMessages = ref<SentMessage[]>([])
const draftMessages = ref<DraftMessage[]>([])
const contacts = ref<ContactItem[]>([])
const signatures = ref<MailSignature[]>([])
const templates = ref<MailTemplate[]>([])
const rules = ref<MailRule[]>([])
const ruleExecutions = ref<MailRuleExecution[]>([])
const notificationRules = ref<NotificationRule[]>([])
const notificationLogs = ref<NotificationLog[]>([])
const managedUsers = ref<ManagedUser[]>([])
const userGroups = ref<UserGroup[]>([])
const accountDiagnostics = ref<AccountDiagnostics | null>(null)
const accountFolders = ref<AccountFolder[]>([])
const accountLogs = ref<SyncLog[]>([])
const systemSettings = ref<SystemSettings | null>(null)
const auditLogs = ref<AuditLog[]>([])
const adminSessions = ref<AdminSession[]>([])
const retryJobs = ref<RetryJob[]>([])
const accountHealth = ref<AccountHealthItem[]>([])
const selectedEmail = ref<EmailDetail | null>(null)

const loginForm = ref({
  email: '',
  password: '',
})

const setupForm = ref({
  email: '',
  displayName: '',
  password: '',
})

const composeForm = ref({
  draftId: '',
  accountId: '',
  to: '',
  cc: '',
  bcc: '',
  subject: '',
  bodyText: '',
})

const accountForm = ref<AccountForm>(createEmptyAccountForm())
const ruleForm = ref(createEmptyRuleForm())
const notificationForm = ref(createEmptyNotificationForm())
const managedUserForm = ref(createEmptyManagedUserForm())
const userGroupForm = ref(createEmptyUserGroupForm())

const providerPresets = {
  gmail: {
    host: 'imap.gmail.com',
    port: 993,
    tls: true,
    smtpHost: 'smtp.gmail.com',
    smtpPort: 465,
    smtpTls: true,
  },
  outlook: {
    host: 'outlook.office365.com',
    port: 993,
    tls: true,
    smtpHost: 'smtp.office365.com',
    smtpPort: 587,
    smtpTls: false,
  },
} as const

const currentView = computed(() => {
  if (isBooting.value) return 'boot'
  if (auth.value?.setupRequired) return 'setup'
  if (!auth.value?.user) return 'login'
  return route.value === '/setup' || route.value === '/login' ? 'home' : 'home'
})

const canManageAccounts = computed(() => auth.value?.user?.role === 'admin')
const currentEditingAccount = computed(() => accounts.value.find((account) => account.id === accountForm.value.id) ?? null)
const dedicatedAgentAccounts = computed(() => accounts.value.filter((account) => account.isAgentDedicated))
const selectedEmailHtmlDocument = computed(() => selectedEmail.value?.bodyHtml
  ? buildEmailHtmlDocument(selectedEmail.value.bodyHtml)
  : '')

onMounted(async () => {
  window.addEventListener('popstate', () => {
    route.value = window.location.pathname
  })
  await refreshAuth()
})

async function refreshAuth() {
  isBooting.value = true
  errorMessage.value = ''
  try {
    auth.value = await api<AuthResponse>('/api/auth/me')
    if (auth.value.setupRequired) {
      replaceRoute('/setup')
    } else if (!auth.value.user) {
      replaceRoute('/login')
    } else if (route.value === '/login' || route.value === '/setup') {
      replaceRoute('/')
    }
    if (auth.value.user) {
      void loadMailbox()
    }
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isBooting.value = false
  }
}

async function login() {
  await submit(async () => {
    const response = await api<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: loginForm.value,
    })
    auth.value = { user: response.user, setupRequired: false }
    replaceRoute('/')
    await loadMailbox()
  })
}

async function setup() {
  await submit(async () => {
    const response = await api<{ user: AuthUser }>('/api/setup', {
      method: 'POST',
      body: setupForm.value,
    })
    auth.value = { user: response.user, setupRequired: false }
    replaceRoute('/')
    await loadMailbox()
  })
}

async function logout() {
  await submit(async () => {
    await api('/api/auth/logout', { method: 'POST' })
    auth.value = { user: null, setupRequired: false }
    accounts.value = []
    emails.value = []
    sentMessages.value = []
    draftMessages.value = []
    selectedEmail.value = null
    selectedAccountId.value = null
    selectedEmailId.value = null
    replaceRoute('/login')
  })
}

async function loadMailbox() {
  isMailboxLoading.value = true
  errorMessage.value = ''
  try {
    const accountsResponse = await api<{ accounts: Account[] }>('/api/accounts')
    accounts.value = accountsResponse.accounts
    if (!selectedAccountId.value && accounts.value.length) {
      selectedAccountId.value = accounts.value[0].id
    }
    if (!composeForm.value.accountId && accounts.value.length) {
      composeForm.value.accountId = selectedAccountId.value || accounts.value[0].id
    }
    void loadComposeResources()
    if (mailboxView.value === 'sent') {
      await loadSentMessages()
    } else if (mailboxView.value === 'drafts') {
      await loadDrafts()
    } else {
      await loadEmails()
    }
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isMailboxLoading.value = false
  }
}

async function loadComposeResources() {
  try {
    const [contactsResponse, signaturesResponse, templatesResponse] = await Promise.all([
      api<{ contacts: ContactItem[] }>('/api/contacts?take=100'),
      api<{ signatures: MailSignature[] }>('/api/signatures'),
      api<{ templates: MailTemplate[] }>('/api/templates'),
    ])
    contacts.value = contactsResponse.contacts
    signatures.value = signaturesResponse.signatures
    templates.value = templatesResponse.templates
  } catch {
    // Compose helpers are optional; failing to load them should not block the mailbox.
  }
}

async function syncMailbox() {
  isSyncing.value = true
  errorMessage.value = ''
  try {
    if (mailboxView.value === 'history' && selectedAccountId.value) {
      await api(`/api/accounts/${encodeURIComponent(selectedAccountId.value)}/sync`, { method: 'POST' })
    } else {
      await api('/api/sync', { method: 'POST' })
    }
    await loadMailbox()
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSyncing.value = false
  }
}

async function sendMessage() {
  isSending.value = true
  errorMessage.value = ''
  composeNotice.value = ''
  try {
    await api('/api/send', {
      method: 'POST',
      body: {
        accountId: composeForm.value.accountId,
        to: composeForm.value.to,
        cc: composeForm.value.cc || undefined,
        bcc: composeForm.value.bcc || undefined,
        subject: composeForm.value.subject,
        bodyText: composeForm.value.bodyText,
      },
    })
    if (composeForm.value.draftId) {
      await api(`/api/drafts/${encodeURIComponent(composeForm.value.draftId)}`, { method: 'DELETE' }).catch(() => undefined)
    }
    composeNotice.value = '邮件已发送'
    showCompose.value = false
    composeForm.value = {
      draftId: '',
      accountId: selectedAccountId.value || accounts.value[0]?.id || '',
      to: '',
      cc: '',
      bcc: '',
      subject: '',
      bodyText: '',
    }
    if (mailboxView.value === 'sent') {
      await loadSentMessages()
    } else if (mailboxView.value === 'drafts') {
      await loadDrafts()
    }
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSending.value = false
  }
}

function createEmptyAccountForm(): AccountForm {
  return {
    id: null,
    email: '',
    displayName: '',
    provider: 'custom',
    host: '',
    port: 993,
    tls: true,
    username: '',
    password: '',
    smtpHost: '',
    smtpPort: 465,
    smtpTls: true,
    smtpUsername: '',
    syncEnabled: true,
    idleEnabled: true,
  }
}

function createEmptyRuleForm() {
  return {
    name: '',
    status: 'active',
    fromContains: '',
    toContains: '',
    subjectContains: '',
    hasAttachment: '',
    addLabels: '',
    archive: false,
    markRead: false,
    flag: true,
    assignToAgentAccountId: '',
  }
}

function createEmptyNotificationForm() {
  return {
    name: '',
    status: 'active',
    accountId: '',
    fromContains: '',
    subjectContains: '',
    keyword: '',
    browserEnabled: true,
    webhookUrl: '',
  }
}

function createEmptyManagedUserForm() {
  return {
    email: '',
    displayName: '',
    password: '',
    role: 'user',
    status: 'active',
    permissionAccountIds: [] as string[],
    canWrite: true,
    canSend: false,
  }
}

function createEmptyUserGroupForm() {
  return {
    name: '',
    description: '',
    roleTemplate: 'custom',
    status: 'active',
    memberUserIds: [] as string[],
    permissionAccountIds: [] as string[],
    canWrite: false,
    canSend: false,
  }
}

function openNewAccountForm() {
  accountNotice.value = ''
  accountDiagnostics.value = null
  accountFolders.value = []
  accountLogs.value = []
  accountForm.value = createEmptyAccountForm()
  showAccountSettings.value = true
}

function openEditAccountForm(account: Account) {
  accountNotice.value = ''
  accountDiagnostics.value = null
  accountFolders.value = []
  accountLogs.value = []
  accountForm.value = {
    id: account.id,
    email: account.email,
    displayName: account.displayName || '',
    provider: account.provider || 'custom',
    host: account.host || '',
    port: account.port ?? '',
    tls: account.tls,
    username: account.username || '',
    password: '',
    smtpHost: account.smtpHost || '',
    smtpPort: account.smtpPort ?? '',
    smtpTls: account.smtpTls ?? true,
    smtpUsername: account.smtpUsername || '',
    syncEnabled: account.syncEnabled,
    idleEnabled: account.idleEnabled,
  }
  showAccountSettings.value = true
  void loadAccountDiagnostics(account.id)
}

function applyAccountProviderPreset() {
  const preset = providerPresets[accountForm.value.provider as keyof typeof providerPresets]
  if (!preset) return
  accountForm.value = {
    ...accountForm.value,
    ...preset,
  }
}

async function saveAccount() {
  isSavingAccount.value = true
  errorMessage.value = ''
  accountNotice.value = ''
  const form = accountForm.value
  const body = {
    email: form.email,
    displayName: form.displayName || undefined,
    provider: form.provider,
    authType: 'password',
    host: form.host,
    port: form.port,
    tls: form.tls,
    username: form.username || form.email,
    ...(form.password ? { password: form.password } : {}),
    smtpHost: form.smtpHost,
    smtpPort: form.smtpPort,
    smtpTls: form.smtpTls,
    smtpUsername: form.smtpUsername || form.username || form.email,
    syncEnabled: form.syncEnabled,
    idleEnabled: form.idleEnabled,
  }

  try {
    if (form.id) {
      await api(`/api/accounts/${encodeURIComponent(form.id)}`, {
        method: 'PATCH',
        body,
      })
      accountNotice.value = '邮箱账号已更新'
    } else {
      await api('/api/accounts', {
        method: 'POST',
        body,
      })
      accountNotice.value = '邮箱账号已添加'
    }
    await loadMailbox()
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSavingAccount.value = false
  }
}

async function deleteAccount(account: Account) {
  if (!window.confirm(`删除邮箱账号 ${account.email}？本地邮件记录也会随账号关联被删除。`)) {
    return
  }

  isSavingAccount.value = true
  errorMessage.value = ''
  accountNotice.value = ''
  try {
    await api(`/api/accounts/${encodeURIComponent(account.id)}`, { method: 'DELETE' })
    accountNotice.value = '邮箱账号已删除'
    if (selectedAccountId.value === account.id) {
      selectedAccountId.value = null
      mailboxView.value = 'new'
    }
    await loadMailbox()
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSavingAccount.value = false
  }
}

async function loadAccountDiagnostics(accountId = accountForm.value.id) {
  if (!accountId) return
  isTestingAccount.value = true
  errorMessage.value = ''
  try {
    const [diagnosticsResponse, foldersResponse, logsResponse] = await Promise.all([
      api<AccountDiagnostics>(`/api/accounts/${encodeURIComponent(accountId)}/diagnostics`),
      api<{ folders: AccountFolder[] }>(`/api/accounts/${encodeURIComponent(accountId)}/folders`),
      api<{ logs: SyncLog[] }>(`/api/accounts/${encodeURIComponent(accountId)}/logs`),
    ])
    accountDiagnostics.value = diagnosticsResponse
    accountFolders.value = foldersResponse.folders
    accountLogs.value = logsResponse.logs
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isTestingAccount.value = false
  }
}

async function testImapAccount() {
  if (!accountForm.value.id) return
  isTestingAccount.value = true
  accountNotice.value = ''
  errorMessage.value = ''
  try {
    const result = await api<{ ok?: boolean, message?: string }>(`/api/accounts/${encodeURIComponent(accountForm.value.id)}/test`, { method: 'POST' })
    accountNotice.value = result.message || 'IMAP 测试完成'
    await loadAccountDiagnostics(accountForm.value.id)
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isTestingAccount.value = false
  }
}

async function testSmtpAccount() {
  if (!accountForm.value.id) return
  isTestingAccount.value = true
  accountNotice.value = ''
  errorMessage.value = ''
  try {
    const result = await api<{ ok?: boolean, message?: string }>(`/api/accounts/${encodeURIComponent(accountForm.value.id)}/smtp-test`, { method: 'POST' })
    accountNotice.value = result.message || 'SMTP 测试完成'
    await loadAccountDiagnostics(accountForm.value.id)
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isTestingAccount.value = false
  }
}

async function openAutomationSettings(tab: AutomationTab = automationTab.value) {
  automationTab.value = tab
  automationNotice.value = ''
  showAutomationSettings.value = true
  await loadAutomationSettings()
}

async function loadAutomationSettings() {
  isSavingAutomation.value = true
  errorMessage.value = ''
  try {
    const [rulesResponse, executionsResponse, notificationRulesResponse, notificationLogsResponse] = await Promise.all([
      api<{ rules: MailRule[] }>('/api/rules'),
      api<{ executions: MailRuleExecution[] }>('/api/rule-executions'),
      api<{ rules: NotificationRule[] }>('/api/notifications/rules'),
      api<{ logs: NotificationLog[] }>('/api/notifications/logs'),
    ])
    rules.value = rulesResponse.rules
    ruleExecutions.value = executionsResponse.executions
    notificationRules.value = notificationRulesResponse.rules
    notificationLogs.value = notificationLogsResponse.logs
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSavingAutomation.value = false
  }
}

async function createRule() {
  isSavingAutomation.value = true
  automationNotice.value = ''
  errorMessage.value = ''
  try {
    const response = await api<{ rule: MailRule }>('/api/rules', {
      method: 'POST',
      body: {
        name: ruleForm.value.name,
        status: ruleForm.value.status,
        fromContains: ruleForm.value.fromContains || undefined,
        toContains: ruleForm.value.toContains || undefined,
        subjectContains: ruleForm.value.subjectContains || undefined,
        hasAttachment: ruleForm.value.hasAttachment === '' ? null : ruleForm.value.hasAttachment === 'true',
        addLabels: splitCommaList(ruleForm.value.addLabels),
        archive: ruleForm.value.archive,
        markRead: ruleForm.value.markRead,
        flag: ruleForm.value.flag,
        assignToAgentAccountId: ruleForm.value.assignToAgentAccountId || null,
      },
    })
    rules.value = [...rules.value, response.rule]
    ruleForm.value = createEmptyRuleForm()
    automationNotice.value = '规则已创建'
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSavingAutomation.value = false
  }
}

async function deleteRule(rule: MailRule) {
  if (!window.confirm(`删除规则 ${rule.name}？`)) return
  isSavingAutomation.value = true
  automationNotice.value = ''
  errorMessage.value = ''
  try {
    await api(`/api/rules/${encodeURIComponent(rule.id)}`, { method: 'DELETE' })
    rules.value = rules.value.filter((item) => item.id !== rule.id)
    ruleExecutions.value = ruleExecutions.value.filter((item) => item.ruleId !== rule.id)
    automationNotice.value = '规则已删除'
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSavingAutomation.value = false
  }
}

async function runRules() {
  isSavingAutomation.value = true
  automationNotice.value = ''
  errorMessage.value = ''
  try {
    await api('/api/rules/run', { method: 'POST' })
    await Promise.all([loadAutomationSettings(), loadMailbox()])
    automationNotice.value = '规则已运行'
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSavingAutomation.value = false
  }
}

async function createNotificationRule() {
  isSavingAutomation.value = true
  automationNotice.value = ''
  errorMessage.value = ''
  try {
    const response = await api<{ rule: NotificationRule }>('/api/notifications/rules', {
      method: 'POST',
      body: {
        name: notificationForm.value.name,
        status: notificationForm.value.status,
        accountId: notificationForm.value.accountId || null,
        fromContains: notificationForm.value.fromContains || undefined,
        subjectContains: notificationForm.value.subjectContains || undefined,
        keyword: notificationForm.value.keyword || undefined,
        browserEnabled: notificationForm.value.browserEnabled,
        webhookUrl: notificationForm.value.webhookUrl || null,
      },
    })
    notificationRules.value = [...notificationRules.value, response.rule]
    notificationForm.value = createEmptyNotificationForm()
    automationNotice.value = '通知规则已创建'
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSavingAutomation.value = false
  }
}

async function deleteNotificationRule(rule: NotificationRule) {
  if (!window.confirm(`删除通知规则 ${rule.name}？`)) return
  isSavingAutomation.value = true
  automationNotice.value = ''
  errorMessage.value = ''
  try {
    await api(`/api/notifications/rules/${encodeURIComponent(rule.id)}`, { method: 'DELETE' })
    notificationRules.value = notificationRules.value.filter((item) => item.id !== rule.id)
    notificationLogs.value = notificationLogs.value.filter((item) => item.ruleId !== rule.id)
    automationNotice.value = '通知规则已删除'
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSavingAutomation.value = false
  }
}

async function openAdminSettings(tab: AdminTab = adminTab.value) {
  adminTab.value = tab
  adminNotice.value = ''
  showAdminSettings.value = true
  await loadAdminSettings()
  if (tab === 'ops') {
    await loadAdminOps()
  }
}

async function loadAdminSettings() {
  isSavingAdmin.value = true
  errorMessage.value = ''
  try {
    const [usersResponse, groupsResponse] = await Promise.all([
      api<{ users: ManagedUser[] }>('/api/admin/users'),
      api<{ groups: UserGroup[] }>('/api/admin/groups'),
    ])
    managedUsers.value = usersResponse.users
    userGroups.value = groupsResponse.groups
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSavingAdmin.value = false
  }
}

async function loadAdminOps() {
  isSavingAdmin.value = true
  errorMessage.value = ''
  try {
    const [settingsResponse, auditResponse, sessionsResponse, retryResponse, healthResponse] = await Promise.all([
      api<{ settings: SystemSettings }>('/api/admin/system-settings'),
      api<{ logs: AuditLog[] }>('/api/admin/audit?limit=30'),
      api<{ sessions: AdminSession[] }>('/api/admin/sessions'),
      api<{ jobs: RetryJob[] }>('/api/admin/retry-jobs?status=all&limit=30'),
      api<{ accounts: AccountHealthItem[] }>('/api/admin/account-health'),
    ])
    systemSettings.value = settingsResponse.settings
    auditLogs.value = auditResponse.logs
    adminSessions.value = sessionsResponse.sessions
    retryJobs.value = retryResponse.jobs
    accountHealth.value = healthResponse.accounts
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSavingAdmin.value = false
  }
}

async function saveSystemSettings() {
  if (!systemSettings.value) return
  isSavingAdmin.value = true
  adminNotice.value = ''
  errorMessage.value = ''
  try {
    const response = await api<{ settings: SystemSettings }>('/api/admin/system-settings', {
      method: 'PATCH',
      body: systemSettings.value,
    })
    systemSettings.value = response.settings
    adminNotice.value = '系统设置已保存'
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSavingAdmin.value = false
  }
}

async function revokeAdminSession(session: AdminSession) {
  if (!window.confirm(`撤销 ${session.user.email} 的会话？`)) return
  isSavingAdmin.value = true
  adminNotice.value = ''
  errorMessage.value = ''
  try {
    await api(`/api/admin/sessions/${encodeURIComponent(session.id)}`, { method: 'DELETE' })
    adminSessions.value = adminSessions.value.filter((item) => item.id !== session.id)
    adminNotice.value = '会话已撤销'
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSavingAdmin.value = false
  }
}

async function runRetryJob(job: RetryJob) {
  isSavingAdmin.value = true
  adminNotice.value = ''
  errorMessage.value = ''
  try {
    await api(`/api/admin/retry-jobs/${encodeURIComponent(job.id)}/run`, { method: 'POST' })
    await loadAdminOps()
    adminNotice.value = '重试任务已执行'
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSavingAdmin.value = false
  }
}

async function runDueRetryJobs() {
  isSavingAdmin.value = true
  adminNotice.value = ''
  errorMessage.value = ''
  try {
    await api('/api/admin/retry-jobs/run-due', { method: 'POST', body: { limit: 10 } })
    await loadAdminOps()
    adminNotice.value = '到期重试任务已执行'
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSavingAdmin.value = false
  }
}

async function createManagedUser() {
  isSavingAdmin.value = true
  adminNotice.value = ''
  errorMessage.value = ''
  try {
    const response = await api<{ user: ManagedUser }>('/api/admin/users', {
      method: 'POST',
      body: {
        email: managedUserForm.value.email,
        displayName: managedUserForm.value.displayName || undefined,
        password: managedUserForm.value.password,
        role: managedUserForm.value.role,
        status: managedUserForm.value.status,
        permissions: managedUserForm.value.role === 'admin'
          ? []
          : buildMailboxPermissions(
              managedUserForm.value.permissionAccountIds,
              managedUserForm.value.canWrite,
              managedUserForm.value.canSend,
            ),
      },
    })
    managedUsers.value = [...managedUsers.value, response.user]
    managedUserForm.value = createEmptyManagedUserForm()
    adminNotice.value = '用户已创建'
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSavingAdmin.value = false
  }
}

async function deleteManagedUser(user: ManagedUser) {
  if (!window.confirm(`删除用户 ${user.email}？`)) return
  isSavingAdmin.value = true
  adminNotice.value = ''
  errorMessage.value = ''
  try {
    await api(`/api/admin/users/${encodeURIComponent(user.id)}`, { method: 'DELETE' })
    managedUsers.value = managedUsers.value.filter((item) => item.id !== user.id)
    userGroups.value = userGroups.value.map((group) => ({
      ...group,
      members: group.members.filter((member) => member.userId !== user.id),
    }))
    adminNotice.value = '用户已删除'
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSavingAdmin.value = false
  }
}

async function createUserGroup() {
  isSavingAdmin.value = true
  adminNotice.value = ''
  errorMessage.value = ''
  try {
    const response = await api<{ group: UserGroup }>('/api/admin/groups', {
      method: 'POST',
      body: {
        name: userGroupForm.value.name,
        description: userGroupForm.value.description || undefined,
        roleTemplate: userGroupForm.value.roleTemplate || 'custom',
        status: userGroupForm.value.status,
        memberUserIds: userGroupForm.value.memberUserIds,
        permissions: buildMailboxPermissions(
          userGroupForm.value.permissionAccountIds,
          userGroupForm.value.canWrite,
          userGroupForm.value.canSend,
        ),
      },
    })
    userGroups.value = [...userGroups.value, response.group]
    userGroupForm.value = createEmptyUserGroupForm()
    adminNotice.value = '用户组已创建'
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSavingAdmin.value = false
  }
}

async function deleteUserGroup(group: UserGroup) {
  if (!window.confirm(`删除用户组 ${group.name}？`)) return
  isSavingAdmin.value = true
  adminNotice.value = ''
  errorMessage.value = ''
  try {
    await api(`/api/admin/groups/${encodeURIComponent(group.id)}`, { method: 'DELETE' })
    userGroups.value = userGroups.value.filter((item) => item.id !== group.id)
    managedUsers.value = managedUsers.value.map((user) => ({
      ...user,
      groups: user.groups.filter((item) => item.id !== group.id),
    }))
    adminNotice.value = '用户组已删除'
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSavingAdmin.value = false
  }
}

async function saveDraft() {
  isSavingDraft.value = true
  errorMessage.value = ''
  composeNotice.value = ''
  try {
    const body = {
      accountId: composeForm.value.accountId,
      to: composeForm.value.to || undefined,
      cc: composeForm.value.cc || undefined,
      bcc: composeForm.value.bcc || undefined,
      subject: composeForm.value.subject || undefined,
      bodyText: composeForm.value.bodyText || undefined,
    }
    const response = composeForm.value.draftId
      ? await api<{ draft: DraftMessage }>(`/api/drafts/${encodeURIComponent(composeForm.value.draftId)}`, {
          method: 'PATCH',
          body,
        })
      : await api<{ draft: DraftMessage }>('/api/drafts', {
          method: 'POST',
          body,
        })

    composeForm.value.draftId = response.draft.id
    composeNotice.value = '草稿已保存'
    await loadDrafts()
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSavingDraft.value = false
  }
}

async function loadEmails() {
  sentMessages.value = []
  draftMessages.value = []
  const params = new URLSearchParams({ view: mailboxView.value })
  if (mailboxView.value === 'history' && selectedAccountId.value) {
    params.set('accountId', selectedAccountId.value)
  }
  const response = await api<{ emails: EmailListItem[] }>(`/api/emails?${params.toString()}`)
  emails.value = response.emails
  selectedEmailId.value = emails.value[0]?.id ?? null
  selectedEmail.value = null
  if (selectedEmailId.value) {
    void selectEmail(selectedEmailId.value)
  }
}

async function loadSentMessages() {
  emails.value = []
  draftMessages.value = []
  selectedEmail.value = null
  selectedEmailId.value = null
  const response = await api<{ messages: SentMessage[] }>('/api/sent?limit=100')
  sentMessages.value = response.messages
}

async function loadDrafts() {
  emails.value = []
  sentMessages.value = []
  selectedEmail.value = null
  selectedEmailId.value = null
  const response = await api<{ drafts: DraftMessage[] }>('/api/drafts?limit=100')
  draftMessages.value = response.drafts
}

async function changeView(view: 'new' | 'all' | 'starred' | 'sent' | 'drafts') {
  mailboxView.value = view
  if (view === 'sent') {
    await submit(loadSentMessages)
  } else if (view === 'drafts') {
    await submit(loadDrafts)
  } else {
    await submit(loadEmails)
  }
}

async function openAccount(accountId: string) {
  selectedAccountId.value = accountId
  mailboxView.value = 'history'
  await submit(loadEmails)
}

function openDraft(draft: DraftMessage) {
  composeForm.value = {
    draftId: draft.id,
    accountId: draft.accountId,
    to: draft.to || '',
    cc: draft.cc || '',
    bcc: draft.bcc || '',
    subject: draft.subject || '',
    bodyText: draft.bodyText || '',
  }
  showCompose.value = true
}

function applyTemplate(templateId: string) {
  const template = templates.value.find((item) => item.id === templateId)
  if (!template) return
  if (template.subject) {
    composeForm.value.subject = template.subject
  }
  composeForm.value.bodyText = template.bodyText
}

function applyTemplateFromEvent(event: Event) {
  const select = event.target instanceof HTMLSelectElement ? event.target : null
  if (!select?.value) return
  applyTemplate(select.value)
  select.value = ''
}

function applySignature(signatureId: string) {
  const signature = signatures.value.find((item) => item.id === signatureId)
  if (!signature) return
  appendComposeBody(signature.contentText)
}

function applySignatureFromEvent(event: Event) {
  const select = event.target instanceof HTMLSelectElement ? event.target : null
  if (!select?.value) return
  applySignature(select.value)
  select.value = ''
}

function applyDefaultSignature() {
  const accountId = composeForm.value.accountId
  const signature = signatures.value.find((item) => item.isDefault && item.accountId === accountId)
    ?? signatures.value.find((item) => item.isDefault && !item.accountId)
  if (signature) {
    appendComposeBody(signature.contentText)
  }
}

function appendComposeBody(text: string) {
  const suffix = text.trim()
  if (!suffix) return
  composeForm.value.bodyText = composeForm.value.bodyText
    ? `${composeForm.value.bodyText.trimEnd()}\n\n${suffix}`
    : suffix
}

async function deleteDraft(draft: DraftMessage) {
  await submit(async () => {
    await api(`/api/drafts/${encodeURIComponent(draft.id)}`, { method: 'DELETE' })
    if (composeForm.value.draftId === draft.id) {
      composeForm.value.draftId = ''
    }
    await loadDrafts()
  })
}

async function retrySent(message: SentMessage) {
  await submit(async () => {
    await api(`/api/sent/${encodeURIComponent(message.id)}/retry`, { method: 'POST' })
    await loadSentMessages()
  })
}

async function selectEmail(id: string) {
  selectedEmailId.value = id
  const response = await api<{ email: EmailDetail }>(`/api/emails/${encodeURIComponent(id)}`)
  selectedEmail.value = response.email
}

async function toggleRead(email: EmailListItem) {
  await patchEmail(email, { isRead: !email.isRead, isNew: false })
}

async function toggleFlag(email: EmailListItem) {
  await patchEmail(email, { isFlagged: !email.isFlagged })
}

async function deleteEmail(email: EmailListItem) {
  await patchEmail(email, { isDeleted: true })
}

async function patchEmail(email: EmailListItem, payload: Partial<Pick<EmailListItem, 'isRead' | 'isFlagged' | 'isDeleted'>> & { isNew?: boolean }) {
  const snapshot = {
    emails: emails.value.map((item) => ({ ...item })),
    accounts: accounts.value.map((item) => ({ ...item })),
    selectedEmail: selectedEmail.value ? { ...selectedEmail.value } : null,
  }

  applyLocalEmailPatch(email.id, payload)

  try {
    const response = await api<{ email: EmailDetail }>(`/api/emails/${encodeURIComponent(email.id)}`, {
      method: 'PATCH',
      body: payload,
    })
    applyLocalEmailPatch(email.id, response.email)
  } catch (error) {
    emails.value = snapshot.emails
    accounts.value = snapshot.accounts
    selectedEmail.value = snapshot.selectedEmail
    errorMessage.value = getErrorMessage(error)
  }
}

function applyLocalEmailPatch(id: string, patch: Partial<EmailDetail>) {
  const previous = emails.value.find((email) => email.id === id) ?? (selectedEmail.value?.id === id ? selectedEmail.value : null)
  const nextIsRead = typeof patch.isRead === 'boolean' ? patch.isRead : previous?.isRead

  if (previous && typeof nextIsRead === 'boolean' && previous.isRead !== nextIsRead) {
    updateUnreadCount(previous.accountId, nextIsRead ? -1 : 1)
  }

  emails.value = emails.value
    .map((email) => email.id === id ? { ...email, ...patch } : email)
    .filter((email) => !email.isDeleted && shouldKeepEmailInCurrentView(email))

  if (selectedEmail.value?.id === id) {
    selectedEmail.value = patch.isDeleted ? null : { ...selectedEmail.value, ...patch }
  }

  if (selectedEmailId.value === id && (patch.isDeleted || !emails.value.some((email) => email.id === id))) {
    selectedEmailId.value = emails.value[0]?.id ?? null
    selectedEmail.value = null
    if (selectedEmailId.value) {
      void selectEmail(selectedEmailId.value)
    }
  }
}

function shouldKeepEmailInCurrentView(email: EmailListItem) {
  if (mailboxView.value === 'new') return !email.isRead
  if (mailboxView.value === 'starred') return email.isFlagged
  if (mailboxView.value === 'history' && selectedAccountId.value) return email.accountId === selectedAccountId.value
  return true
}

function updateUnreadCount(accountId: string, delta: number) {
  accounts.value = accounts.value.map((account) => account.id === accountId
    ? { ...account, unreadCount: Math.max(0, account.unreadCount + delta) }
    : account)
}

async function submit(action: () => Promise<void>) {
  errorMessage.value = ''
  isSubmitting.value = true
  try {
    await action()
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSubmitting.value = false
  }
}

async function api<T = unknown>(url: string, options: { method?: string, body?: unknown } = {}) {
  const response = await fetch(url, {
    method: options.method ?? 'GET',
    credentials: 'include',
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
  })
  const data = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(data?.error?.message ?? data?.message ?? `请求失败：${response.status}`)
  }

  return data as T
}

function replaceRoute(path: string) {
  if (window.location.pathname === path) {
    route.value = path
    return
  }
  window.history.replaceState({}, '', path)
  route.value = path
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : '操作失败'
}

function formatDate(value: string) {
  return new Date(value).toLocaleString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function splitCommaList(value: string) {
  return [...new Set(value.split(/[,，]/).map((item) => item.trim()).filter(Boolean))]
}

function buildMailboxPermissions(accountIds: string[], canWrite: boolean, canSend: boolean) {
  return accountIds.map((accountId) => ({
    accountId,
    canRead: true,
    canWrite,
    canSend,
  }))
}

function formatPermissionSummary(permissions: Array<{ accountId: string, canRead: boolean, canWrite: boolean, canSend: boolean }>) {
  if (!permissions.length) return '无直接邮箱授权'
  return permissions.map((permission) => {
    const flags = [
      permission.canRead ? '读' : '',
      permission.canWrite ? '写' : '',
      permission.canSend ? '发' : '',
    ].filter(Boolean).join('')
    return `${accountLabel(permission.accountId)} (${flags || '无'})`
  }).join(' / ')
}

function formatRuleConditions(rule: MailRule) {
  const parts = [
    rule.fromContains ? `发件人包含 ${rule.fromContains}` : '',
    rule.toContains ? `收件人包含 ${rule.toContains}` : '',
    rule.subjectContains ? `主题包含 ${rule.subjectContains}` : '',
    typeof rule.hasAttachment === 'boolean' ? (rule.hasAttachment ? '有附件' : '无附件') : '',
  ].filter(Boolean)
  return parts.join(' / ') || '无条件'
}

function formatRuleActions(rule: MailRule) {
  const parts = [
    rule.addLabels.length ? `添加标签 ${rule.addLabels.join('、')}` : '',
    rule.archive ? '归档' : '',
    rule.markRead ? '标为已读' : '',
    rule.flag ? '星标' : '',
    rule.assignToAgentAccountId ? `分配到 ${accountLabel(rule.assignToAgentAccountId)}` : '',
  ].filter(Boolean)
  return parts.join(' / ') || '无动作'
}

function formatNotificationConditions(rule: NotificationRule) {
  const parts = [
    rule.accountId ? `邮箱 ${accountLabel(rule.accountId)}` : '',
    rule.fromContains ? `发件人包含 ${rule.fromContains}` : '',
    rule.subjectContains ? `主题包含 ${rule.subjectContains}` : '',
    rule.keyword ? `关键词 ${rule.keyword}` : '',
  ].filter(Boolean)
  return parts.join(' / ') || '全部邮件'
}

function formatNotificationChannels(rule: NotificationRule) {
  const parts = [
    rule.browserEnabled ? '浏览器' : '',
    rule.webhookUrl ? 'Webhook' : '',
  ].filter(Boolean)
  return parts.join(' / ') || '未启用'
}

function accountLabel(accountId: string) {
  const account = accounts.value.find((item) => item.id === accountId)
  return account?.displayName || account?.email || accountId
}

function buildEmailHtmlDocument(bodyHtml: string) {
  return `<!doctype html>
<html>
  <head>
    <base target="_blank">
    <meta charset="utf-8">
    <style>
      html { color-scheme: light; }
      body {
        margin: 0;
        overflow-wrap: anywhere;
        color: #18181b;
        font: 14px/1.6 ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      img { max-width: 100%; height: auto; }
      table { max-width: 100%; }
      pre { white-space: pre-wrap; }
      blockquote { margin-left: 0; padding-left: 12px; border-left: 3px solid #d4d4d8; color: #52525b; }
    </style>
  </head>
  <body>${bodyHtml}</body>
</html>`
}

function formatAttachmentSize(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '0 KB'
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(value >= 10 * 1024 * 1024 ? 0 : 1)} MB`
  return `${Math.ceil(value / 1024)} KB`
}

function canPreviewAttachment(contentType: string) {
  return [
    'application/pdf',
    'image/gif',
    'image/jpeg',
    'image/png',
    'image/webp',
    'text/csv',
    'text/plain',
  ].includes(contentType.toLowerCase())
}

function attachmentScanLabel(status: string) {
  if (status === 'clean') return '已扫描'
  if (status === 'infected') return '已阻止'
  if (status === 'skipped') return '未扫描'
  return '扫描中'
}

function attachmentScanClass(status: string) {
  if (status === 'clean') return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
  if (status === 'infected') return 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300'
  return 'bg-slate-100 text-muted-foreground dark:bg-white/10'
}
</script>

<template>
  <main class="min-h-dvh bg-[#f4f5f8] text-foreground dark:bg-[#080808]">
    <section v-if="currentView === 'boot'" class="flex min-h-dvh items-center justify-center p-4">
      <div class="flex items-center gap-3 text-sm text-muted-foreground">
        <span class="size-4 animate-spin rounded-full border-2 border-indigo-500/20 border-t-indigo-600" />
        正在启动 Lumina Mail
      </div>
    </section>

    <section v-else-if="currentView === 'setup'" class="flex min-h-dvh items-center justify-center p-4">
      <form class="w-full max-w-md rounded-lg border border-border bg-white p-6 shadow-sm dark:bg-zinc-950" @submit.prevent="setup">
        <div class="mb-6">
          <p class="text-sm font-medium text-indigo-600 dark:text-indigo-300">Lumina Mail</p>
          <h1 class="mt-2 text-xl font-semibold">创建初始管理员</h1>
          <p class="mt-1 text-sm text-muted-foreground">系统还没有管理员时使用。创建后会直接进入新架构入口。</p>
        </div>

        <div class="space-y-3">
          <input v-model="setupForm.email" class="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" type="email" autocomplete="email" placeholder="管理员邮箱">
          <input v-model="setupForm.displayName" class="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" placeholder="显示名称">
          <input v-model="setupForm.password" class="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" type="password" autocomplete="new-password" placeholder="至少 12 位，包含大小写/数字/符号中的 3 类">
        </div>

        <div v-if="errorMessage" class="mt-4 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          {{ errorMessage }}
        </div>

        <button class="mt-5 h-11 w-full rounded-md bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60" :disabled="isSubmitting">
          {{ isSubmitting ? '创建中' : '创建管理员' }}
        </button>
      </form>
    </section>

    <section v-else-if="currentView === 'login'" class="flex min-h-dvh items-center justify-center p-4">
      <form class="w-full max-w-sm rounded-lg border border-border bg-white p-6 shadow-sm dark:bg-zinc-950" @submit.prevent="login">
        <div class="mb-6">
          <p class="text-sm font-medium text-indigo-600 dark:text-indigo-300">Lumina Mail</p>
          <h1 class="mt-2 text-xl font-semibold">登录</h1>
          <p class="mt-1 text-sm text-muted-foreground">请输入管理员或已授权用户账号。</p>
        </div>

        <div class="space-y-3">
          <input v-model="loginForm.email" class="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" type="email" autocomplete="email" placeholder="邮箱">
          <input v-model="loginForm.password" class="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" type="password" autocomplete="current-password" placeholder="密码">
        </div>

        <div v-if="errorMessage" class="mt-4 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          {{ errorMessage }}
        </div>

        <button class="mt-5 h-11 w-full rounded-md bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60" :disabled="isSubmitting">
          {{ isSubmitting ? '登录中' : '登录' }}
        </button>
      </form>
    </section>

    <section v-else class="flex h-dvh min-h-0 gap-4 overflow-hidden p-4">
      <aside class="flex w-72 shrink-0 flex-col rounded-lg border border-border bg-white p-3 shadow-sm dark:bg-zinc-950">
        <div class="mb-4 flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="truncate text-base font-semibold">Lumina Mail</div>
            <div class="mt-1 truncate text-xs text-muted-foreground">{{ auth?.user?.email }}</div>
          </div>
          <button class="h-8 rounded-md border border-border px-2 text-xs hover:bg-slate-100 dark:hover:bg-white/10" :disabled="isSubmitting" @click="logout">
            退出
          </button>
        </div>

        <button class="mb-3 h-10 w-full rounded-md bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60" :disabled="!accounts.length" @click="showCompose = true">
          写邮件
        </button>

        <button v-if="canManageAccounts" class="mb-3 h-9 w-full rounded-md border border-border px-3 text-sm hover:bg-slate-100 dark:hover:bg-white/10" @click="openNewAccountForm">
          添加邮箱账号
        </button>

        <button v-if="canManageAccounts" class="mb-3 h-9 w-full rounded-md border border-border px-3 text-sm hover:bg-slate-100 dark:hover:bg-white/10" @click="openAdminSettings()">
          用户管理
        </button>

        <button class="mb-3 h-9 w-full rounded-md border border-border px-3 text-sm hover:bg-slate-100 dark:hover:bg-white/10" @click="openAutomationSettings()">
          自动化
        </button>

        <div class="space-y-1">
          <button class="flex h-9 w-full items-center justify-between rounded-md px-2 text-sm hover:bg-slate-100 dark:hover:bg-white/10" :class="mailboxView === 'new' ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300' : ''" @click="changeView('new')">
            <span>新邮件</span>
            <span class="text-xs text-muted-foreground">{{ accounts.reduce((sum, account) => sum + account.unreadCount, 0) }}</span>
          </button>
          <button class="flex h-9 w-full items-center justify-between rounded-md px-2 text-sm hover:bg-slate-100 dark:hover:bg-white/10" :class="mailboxView === 'all' ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300' : ''" @click="changeView('all')">
            <span>全部邮件</span>
            <span class="text-xs text-muted-foreground">{{ accounts.reduce((sum, account) => sum + account.totalCount, 0) }}</span>
          </button>
          <button class="flex h-9 w-full items-center justify-between rounded-md px-2 text-sm hover:bg-slate-100 dark:hover:bg-white/10" :class="mailboxView === 'starred' ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300' : ''" @click="changeView('starred')">
            <span>星标邮件</span>
          </button>
          <button class="flex h-9 w-full items-center justify-between rounded-md px-2 text-sm hover:bg-slate-100 dark:hover:bg-white/10" :class="mailboxView === 'sent' ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300' : ''" @click="changeView('sent')">
            <span>已发送</span>
            <span class="text-xs text-muted-foreground">{{ sentMessages.length }}</span>
          </button>
          <button class="flex h-9 w-full items-center justify-between rounded-md px-2 text-sm hover:bg-slate-100 dark:hover:bg-white/10" :class="mailboxView === 'drafts' ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300' : ''" @click="changeView('drafts')">
            <span>草稿</span>
            <span class="text-xs text-muted-foreground">{{ draftMessages.length }}</span>
          </button>
        </div>

        <div class="mt-5 border-t border-border pt-3">
          <div class="mb-2 px-2 text-xs font-medium text-muted-foreground">邮箱</div>
          <div class="space-y-1">
            <button v-for="account in accounts" :key="account.id" class="flex h-10 w-full items-center justify-between gap-2 rounded-md px-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-white/10" :class="mailboxView === 'history' && selectedAccountId === account.id ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300' : ''" @click="openAccount(account.id)">
              <span class="min-w-0 truncate">{{ account.displayName || account.email }}</span>
              <span class="shrink-0 text-xs text-muted-foreground">{{ account.unreadCount }}</span>
            </button>
          </div>
        </div>
      </aside>

      <main class="grid min-w-0 flex-1 grid-cols-[minmax(320px,420px)_minmax(0,1fr)] gap-4 overflow-hidden">
        <section class="min-h-0 overflow-hidden rounded-lg border border-border bg-white shadow-sm dark:bg-zinc-950">
          <div class="flex h-12 items-center justify-between border-b border-border px-3">
            <div class="text-sm font-semibold">
              {{ mailboxView === 'new' ? '新邮件' : mailboxView === 'all' ? '全部邮件' : mailboxView === 'starred' ? '星标邮件' : mailboxView === 'sent' ? '已发送' : mailboxView === 'drafts' ? '草稿' : accounts.find(account => account.id === selectedAccountId)?.email || '邮箱' }}
            </div>
            <div class="flex items-center gap-2">
              <button class="h-8 rounded-md border border-border px-2 text-xs hover:bg-slate-100 dark:hover:bg-white/10" :disabled="isSyncing || isMailboxLoading" @click="syncMailbox">
                {{ isSyncing ? '同步中' : '同步' }}
              </button>
              <button class="h-8 rounded-md border border-border px-2 text-xs hover:bg-slate-100 dark:hover:bg-white/10" :disabled="isMailboxLoading" @click="loadMailbox">
                {{ isMailboxLoading ? '刷新中' : '刷新' }}
              </button>
            </div>
          </div>

          <div v-if="errorMessage" class="m-3 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
            {{ errorMessage }}
          </div>
          <div v-if="composeNotice" class="m-3 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">
            {{ composeNotice }}
          </div>

          <div class="h-[calc(100%-3rem)] overflow-y-auto p-2">
            <div v-if="isMailboxLoading" class="p-4 text-sm text-muted-foreground">加载中...</div>
            <div v-if="mailboxView === 'sent'" class="space-y-1">
              <div v-for="message in sentMessages" :key="message.id" class="rounded-lg border border-transparent p-3 hover:bg-slate-100 dark:hover:bg-white/5">
                <div class="flex items-center justify-between gap-3">
                  <div class="min-w-0 truncate text-sm font-medium">收件人：{{ message.to }}</div>
                  <div class="shrink-0 text-xs text-muted-foreground">{{ formatDate(message.sentAt) }}</div>
                </div>
                <div class="mt-1 truncate text-sm text-muted-foreground">{{ message.subject || '(无主题)' }}</div>
                <div class="mt-2 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                  <span class="truncate">{{ message.account.email }} / {{ message.status }}</span>
                  <button v-if="message.status !== 'sent'" class="h-7 rounded-md border border-border px-2 hover:bg-white dark:hover:bg-white/10" type="button" @click="retrySent(message)">
                    重试
                  </button>
                </div>
                <div v-if="message.error" class="mt-1 line-clamp-2 text-xs text-red-600 dark:text-red-300">{{ message.error }}</div>
              </div>
              <div v-if="!isMailboxLoading && !sentMessages.length" class="p-4 text-sm text-muted-foreground">暂无已发送邮件</div>
            </div>

            <div v-else-if="mailboxView === 'drafts'" class="space-y-1">
              <div v-for="draft in draftMessages" :key="draft.id" class="rounded-lg border border-transparent p-3 hover:bg-slate-100 dark:hover:bg-white/5">
                <button class="block w-full text-left" type="button" @click="openDraft(draft)">
                  <div class="flex items-center justify-between gap-3">
                    <div class="min-w-0 truncate text-sm font-medium">{{ draft.to ? `收件人：${draft.to}` : '未填写收件人' }}</div>
                    <div class="shrink-0 text-xs text-muted-foreground">{{ formatDate(draft.updatedAt) }}</div>
                  </div>
                  <div class="mt-1 truncate text-sm text-muted-foreground">{{ draft.subject || '(无主题)' }}</div>
                  <div class="mt-2 truncate text-xs text-muted-foreground">{{ draft.account.email }}</div>
                </button>
                <div class="mt-2 flex justify-end">
                  <button class="h-7 rounded-md border border-red-500/30 px-2 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10" type="button" @click="deleteDraft(draft)">
                    删除
                  </button>
                </div>
              </div>
              <div v-if="!isMailboxLoading && !draftMessages.length" class="p-4 text-sm text-muted-foreground">暂无草稿</div>
            </div>

            <button v-else v-for="email in emails" :key="email.id" class="group mb-1 w-full rounded-lg border p-3 text-left hover:bg-slate-100 dark:hover:bg-white/5" :class="selectedEmailId === email.id ? 'border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10' : 'border-transparent'" @click="selectEmail(email.id)">
              <div class="flex items-center justify-between gap-3">
                <div class="min-w-0 truncate text-sm" :class="email.isRead ? 'text-muted-foreground' : 'font-semibold'">
                  {{ email.fromName || email.fromAddress }}
                </div>
                <div class="flex shrink-0 items-center gap-1">
                  <button class="hidden h-7 rounded-md px-2 text-xs text-muted-foreground hover:bg-white hover:text-foreground group-hover:inline-flex dark:hover:bg-white/10" type="button" @click.stop="toggleFlag(email)">
                    {{ email.isFlagged ? '取消星标' : '星标' }}
                  </button>
                  <button class="hidden h-7 rounded-md px-2 text-xs text-muted-foreground hover:bg-white hover:text-foreground group-hover:inline-flex dark:hover:bg-white/10" type="button" @click.stop="toggleRead(email)">
                    {{ email.isRead ? '未读' : '已读' }}
                  </button>
                  <div class="text-xs text-muted-foreground">{{ formatDate(email.date) }}</div>
                </div>
              </div>
              <div class="mt-1 truncate text-sm" :class="email.isRead ? 'text-muted-foreground' : 'font-medium'">
                <span v-if="email.isFlagged" class="mr-1 text-amber-500">★</span>{{ email.subject || '(无主题)' }}
              </div>
              <div v-if="mailboxView !== 'history'" class="mt-2 truncate text-xs text-muted-foreground">
                {{ email.account.email }}
              </div>
            </button>
            <div v-if="!isMailboxLoading && mailboxView !== 'sent' && mailboxView !== 'drafts' && !emails.length" class="p-4 text-sm text-muted-foreground">暂无邮件</div>
          </div>
        </section>

        <section class="min-h-0 overflow-hidden rounded-lg border border-border bg-white shadow-sm dark:bg-zinc-950">
          <div v-if="selectedEmail" class="flex h-full min-h-0 flex-col">
            <div class="border-b border-border p-4">
              <div class="flex items-start justify-between gap-4">
                <h2 class="min-w-0 text-lg font-semibold">{{ selectedEmail.subject || '(无主题)' }}</h2>
                <div class="flex shrink-0 items-center gap-2">
                  <button class="h-8 rounded-md border border-border px-2 text-xs hover:bg-slate-100 dark:hover:bg-white/10" @click="toggleFlag(selectedEmail)">
                    {{ selectedEmail.isFlagged ? '取消星标' : '星标' }}
                  </button>
                  <button class="h-8 rounded-md border border-border px-2 text-xs hover:bg-slate-100 dark:hover:bg-white/10" @click="toggleRead(selectedEmail)">
                    {{ selectedEmail.isRead ? '标为未读' : '标为已读' }}
                  </button>
                  <button class="h-8 rounded-md border border-red-500/30 px-2 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10" @click="deleteEmail(selectedEmail)">
                    删除
                  </button>
                </div>
              </div>
              <div class="mt-2 text-sm text-muted-foreground">
                {{ selectedEmail.fromName || selectedEmail.fromAddress }} / {{ selectedEmail.account.email }} / {{ formatDate(selectedEmail.date) }}
              </div>
            </div>
            <div class="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
              <div v-if="selectedEmail.attachments?.length" class="space-y-2">
                <div class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">附件</div>
                <div v-for="attachment in selectedEmail.attachments" :key="attachment.id || `${attachment.filename}-${attachment.size}`" class="flex min-w-0 items-center justify-between gap-3 rounded-md border border-border bg-slate-50 px-3 py-2 dark:bg-white/5">
                  <div class="min-w-0">
                    <div class="flex min-w-0 items-center gap-2">
                      <div class="truncate text-sm font-medium">{{ attachment.filename || '附件' }}</div>
                      <span class="shrink-0 rounded px-1.5 py-0.5 text-[10px]" :class="attachmentScanClass(attachment.scanStatus)">
                        {{ attachmentScanLabel(attachment.scanStatus) }}
                      </span>
                    </div>
                    <div class="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span>{{ attachment.contentType || 'application/octet-stream' }}</span>
                      <span>/</span>
                      <span>{{ formatAttachmentSize(attachment.size) }}</span>
                      <span v-if="attachment.scanDetail" class="text-red-600 dark:text-red-300">{{ attachment.scanDetail }}</span>
                    </div>
                  </div>
                  <div v-if="attachment.id && attachment.downloadable" class="flex shrink-0 items-center gap-1">
                    <a v-if="canPreviewAttachment(attachment.contentType)" class="inline-flex h-8 items-center rounded-md border border-border px-2 text-xs hover:bg-white dark:hover:bg-white/10" :href="`/api/attachments/${attachment.id}?preview=1`" target="_blank" rel="noopener noreferrer">
                      预览
                    </a>
                    <a class="inline-flex h-8 items-center rounded-md border border-border px-2 text-xs hover:bg-white dark:hover:bg-white/10" :href="`/api/attachments/${attachment.id}`" target="_blank" rel="noopener noreferrer">
                      下载
                    </a>
                  </div>
                  <div v-else class="max-w-40 shrink-0 text-right text-xs text-muted-foreground">
                    {{ attachment.downloadUnavailableReason || '不可下载' }}
                  </div>
                </div>
              </div>

              <iframe
                v-if="selectedEmailHtmlDocument"
                class="h-[calc(100%-1rem)] min-h-[420px] w-full rounded-md border border-border bg-white"
                sandbox="allow-popups allow-popups-to-escape-sandbox"
                :srcdoc="selectedEmailHtmlDocument"
              />
              <article v-else class="whitespace-pre-wrap text-sm leading-6">
                {{ selectedEmail.bodyText || selectedEmail.snippet || '暂无内容。' }}
              </article>
            </div>
          </div>
          <div v-else class="flex h-full items-center justify-center text-sm text-muted-foreground">
            选择一封邮件
          </div>
        </section>
      </main>

      <div v-if="showCompose" class="fixed inset-0 z-50 flex items-end justify-end bg-black/20 p-4">
        <form class="flex h-[min(720px,calc(100dvh-2rem))] w-[min(720px,calc(100vw-2rem))] flex-col rounded-lg border border-border bg-white shadow-xl dark:bg-zinc-950" @submit.prevent="sendMessage">
          <div class="flex h-12 items-center justify-between border-b border-border px-4">
            <div class="text-sm font-semibold">写邮件</div>
            <button class="h-8 rounded-md px-2 text-sm text-muted-foreground hover:bg-slate-100 dark:hover:bg-white/10" type="button" @click="showCompose = false">
              关闭
            </button>
          </div>

          <div class="space-y-3 p-4">
            <select v-model="composeForm.accountId" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" @change="applyDefaultSignature">
              <option v-for="account in accounts" :key="account.id" :value="account.id">
                {{ account.displayName || account.email }}
              </option>
            </select>
            <div v-if="templates.length || signatures.length" class="grid grid-cols-2 gap-3">
              <select class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" @change="applyTemplateFromEvent">
                <option value="">套用模板</option>
                <option v-for="template in templates" :key="template.id" :value="template.id">
                  {{ template.category ? `${template.category} / ${template.name}` : template.name }}
                </option>
              </select>
              <select class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" @change="applySignatureFromEvent">
                <option value="">插入签名</option>
                <option v-for="signature in signatures" :key="signature.id" :value="signature.id">
                  {{ signature.name }}{{ signature.isDefault ? ' / 默认' : '' }}
                </option>
              </select>
            </div>
            <input v-model="composeForm.to" list="compose-contacts" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" placeholder="收件人">
            <datalist id="compose-contacts">
              <option v-for="contact in contacts" :key="contact.id" :value="contact.email">
                {{ contact.displayName || contact.company || contact.email }}
              </option>
            </datalist>
            <div class="grid grid-cols-2 gap-3">
              <input v-model="composeForm.cc" list="compose-contacts" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" placeholder="抄送">
              <input v-model="composeForm.bcc" list="compose-contacts" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" placeholder="密送">
            </div>
            <input v-model="composeForm.subject" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" placeholder="主题">
          </div>

          <textarea v-model="composeForm.bodyText" class="min-h-0 flex-1 resize-none border-y border-border bg-background p-4 text-sm leading-6 outline-none focus:ring-2 focus:ring-ring" placeholder="正文" />

          <div class="flex h-14 items-center justify-between px-4">
            <div class="text-xs text-muted-foreground">当前支持纯文本发送，附件和富文本后续迁移。</div>
            <div class="flex items-center gap-2">
              <button class="h-9 rounded-md border border-border px-3 text-sm hover:bg-slate-100 disabled:opacity-60 dark:hover:bg-white/10" type="button" :disabled="isSavingDraft || isSending || !composeForm.accountId" @click="saveDraft">
                {{ isSavingDraft ? '保存中' : '保存草稿' }}
              </button>
              <button class="h-9 rounded-md bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60" :disabled="isSending">
                {{ isSending ? '发送中' : '发送' }}
              </button>
            </div>
          </div>
        </form>
      </div>

      <div v-if="showAdminSettings" class="fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-4">
        <div class="flex h-[min(780px,calc(100dvh-2rem))] w-[min(1120px,calc(100vw-2rem))] flex-col overflow-hidden rounded-lg border border-border bg-white shadow-xl dark:bg-zinc-950">
          <div class="flex h-12 items-center justify-between border-b border-border px-4">
            <div class="flex items-center gap-3">
              <div class="text-sm font-semibold">用户管理</div>
              <div class="flex rounded-md border border-border p-0.5">
                <button class="h-7 rounded px-3 text-xs" :class="adminTab === 'users' ? 'bg-indigo-600 text-white' : 'text-muted-foreground hover:bg-slate-100 dark:hover:bg-white/10'" type="button" @click="adminTab = 'users'">
                  用户
                </button>
                <button class="h-7 rounded px-3 text-xs" :class="adminTab === 'groups' ? 'bg-indigo-600 text-white' : 'text-muted-foreground hover:bg-slate-100 dark:hover:bg-white/10'" type="button" @click="adminTab = 'groups'">
                  用户组
                </button>
                <button class="h-7 rounded px-3 text-xs" :class="adminTab === 'ops' ? 'bg-indigo-600 text-white' : 'text-muted-foreground hover:bg-slate-100 dark:hover:bg-white/10'" type="button" @click="adminTab = 'ops'; loadAdminOps()">
                  运维
                </button>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <button class="h-8 rounded-md border border-border px-2 text-xs hover:bg-slate-100 disabled:opacity-60 dark:hover:bg-white/10" type="button" :disabled="isSavingAdmin" @click="loadAdminSettings">
                {{ isSavingAdmin ? '刷新中' : '刷新' }}
              </button>
              <button class="h-8 rounded-md px-2 text-sm text-muted-foreground hover:bg-slate-100 dark:hover:bg-white/10" type="button" @click="showAdminSettings = false">
                关闭
              </button>
            </div>
          </div>

          <div class="min-h-0 flex-1 overflow-y-auto p-4">
            <div v-if="adminNotice" class="mb-3 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">
              {{ adminNotice }}
            </div>

            <div v-if="adminTab === 'users'" class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
              <section class="space-y-3">
                <div class="text-sm font-semibold">用户</div>
                <div class="space-y-2">
                  <div v-for="user in managedUsers" :key="user.id" class="rounded-lg border border-border p-3">
                    <div class="flex items-start justify-between gap-3">
                      <div class="min-w-0">
                        <div class="flex min-w-0 items-center gap-2">
                          <div class="truncate text-sm font-medium">{{ user.displayName || user.email }}</div>
                          <span class="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-muted-foreground dark:bg-white/10">{{ user.role }}</span>
                          <span class="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-muted-foreground dark:bg-white/10">{{ user.status === 'active' ? '启用' : '停用' }}</span>
                        </div>
                        <div class="mt-1 truncate text-xs text-muted-foreground">{{ user.email }}</div>
                        <div class="mt-1 truncate text-xs text-muted-foreground">{{ user.role === 'admin' ? '管理员拥有全部邮箱权限' : formatPermissionSummary(user.permissions) }}</div>
                        <div v-if="user.groups.length" class="mt-1 truncate text-xs text-muted-foreground">用户组：{{ user.groups.map(group => group.name).join('、') }}</div>
                      </div>
                      <button class="h-7 shrink-0 rounded-md border border-red-500/30 px-2 text-xs text-red-600 hover:bg-red-50 disabled:opacity-60 dark:hover:bg-red-500/10" type="button" :disabled="isSavingAdmin || user.id === auth?.user?.id" @click="deleteManagedUser(user)">
                        删除
                      </button>
                    </div>
                  </div>
                  <div v-if="!managedUsers.length" class="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">暂无用户</div>
                </div>
              </section>

              <form class="space-y-3 rounded-lg border border-border p-3" @submit.prevent="createManagedUser">
                <div class="text-sm font-semibold">新增用户</div>
                <input v-model="managedUserForm.email" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" type="email" required placeholder="邮箱">
                <input v-model="managedUserForm.displayName" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" placeholder="显示名称">
                <input v-model="managedUserForm.password" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" type="password" required placeholder="初始密码">
                <div class="grid grid-cols-2 gap-2">
                  <select v-model="managedUserForm.role" class="h-10 rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring">
                    <option value="user">普通用户</option>
                    <option value="admin">管理员</option>
                  </select>
                  <select v-model="managedUserForm.status" class="h-10 rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring">
                    <option value="active">启用</option>
                    <option value="disabled">停用</option>
                  </select>
                </div>
                <select v-model="managedUserForm.permissionAccountIds" class="h-32 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" multiple :disabled="managedUserForm.role === 'admin'">
                  <option v-for="account in accounts" :key="account.id" :value="account.id">
                    {{ account.displayName || account.email }}
                  </option>
                </select>
                <div class="grid grid-cols-2 gap-2 text-sm">
                  <label class="flex h-9 items-center gap-2 rounded-md border border-border px-2">
                    <input v-model="managedUserForm.canWrite" type="checkbox" :disabled="managedUserForm.role === 'admin'">
                    可写
                  </label>
                  <label class="flex h-9 items-center gap-2 rounded-md border border-border px-2">
                    <input v-model="managedUserForm.canSend" type="checkbox" :disabled="managedUserForm.role === 'admin'">
                    可发信
                  </label>
                </div>
                <button class="h-10 w-full rounded-md bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60" :disabled="isSavingAdmin">
                  {{ isSavingAdmin ? '保存中' : '创建用户' }}
                </button>
              </form>
            </div>

            <div v-else-if="adminTab === 'groups'" class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
              <section class="space-y-3">
                <div class="text-sm font-semibold">用户组</div>
                <div class="space-y-2">
                  <div v-for="group in userGroups" :key="group.id" class="rounded-lg border border-border p-3">
                    <div class="flex items-start justify-between gap-3">
                      <div class="min-w-0">
                        <div class="flex min-w-0 items-center gap-2">
                          <div class="truncate text-sm font-medium">{{ group.name }}</div>
                          <span class="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-muted-foreground dark:bg-white/10">{{ group.status === 'active' ? '启用' : '停用' }}</span>
                        </div>
                        <div class="mt-1 truncate text-xs text-muted-foreground">{{ group.description || '无描述' }}</div>
                        <div class="mt-1 truncate text-xs text-muted-foreground">成员：{{ group.members.length ? group.members.map(member => member.user?.email || member.userId).join('、') : '无' }}</div>
                        <div class="mt-1 truncate text-xs text-muted-foreground">{{ formatPermissionSummary(group.permissions) }}</div>
                      </div>
                      <button class="h-7 shrink-0 rounded-md border border-red-500/30 px-2 text-xs text-red-600 hover:bg-red-50 disabled:opacity-60 dark:hover:bg-red-500/10" type="button" :disabled="isSavingAdmin" @click="deleteUserGroup(group)">
                        删除
                      </button>
                    </div>
                  </div>
                  <div v-if="!userGroups.length" class="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">暂无用户组</div>
                </div>
              </section>

              <form class="space-y-3 rounded-lg border border-border p-3" @submit.prevent="createUserGroup">
                <div class="text-sm font-semibold">新增用户组</div>
                <input v-model="userGroupForm.name" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" required placeholder="用户组名称">
                <input v-model="userGroupForm.description" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" placeholder="描述">
                <div class="grid grid-cols-2 gap-2">
                  <select v-model="userGroupForm.roleTemplate" class="h-10 rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring">
                    <option value="custom">自定义</option>
                    <option value="customer-service">客服</option>
                    <option value="finance">财务</option>
                    <option value="readonly-audit">只读审计</option>
                    <option value="external-collaborator">外部协作</option>
                  </select>
                  <select v-model="userGroupForm.status" class="h-10 rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring">
                    <option value="active">启用</option>
                    <option value="disabled">停用</option>
                  </select>
                </div>
                <select v-model="userGroupForm.memberUserIds" class="h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" multiple>
                  <option v-for="user in managedUsers" :key="user.id" :value="user.id">
                    {{ user.displayName || user.email }}
                  </option>
                </select>
                <select v-model="userGroupForm.permissionAccountIds" class="h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" multiple>
                  <option v-for="account in accounts" :key="account.id" :value="account.id">
                    {{ account.displayName || account.email }}
                  </option>
                </select>
                <div class="grid grid-cols-2 gap-2 text-sm">
                  <label class="flex h-9 items-center gap-2 rounded-md border border-border px-2">
                    <input v-model="userGroupForm.canWrite" type="checkbox">
                    可写
                  </label>
                  <label class="flex h-9 items-center gap-2 rounded-md border border-border px-2">
                    <input v-model="userGroupForm.canSend" type="checkbox">
                    可发信
                  </label>
                </div>
                <button class="h-10 w-full rounded-md bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60" :disabled="isSavingAdmin">
                  {{ isSavingAdmin ? '保存中' : '创建用户组' }}
                </button>
              </form>
            </div>

            <div v-else class="space-y-4">
              <section class="grid gap-3 lg:grid-cols-3">
                <div class="rounded-lg border border-border p-3">
                  <div class="text-sm font-semibold">账号健康</div>
                  <div class="mt-3 space-y-2">
                    <div v-for="item in accountHealth.slice(0, 6)" :key="item.id" class="rounded-md border border-border px-3 py-2">
                      <div class="flex items-center justify-between gap-2">
                        <div class="min-w-0 truncate text-sm">{{ item.displayName || item.email }}</div>
                        <span class="shrink-0 rounded px-1.5 py-0.5 text-[10px]" :class="item.healthStatus === 'healthy' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' : item.healthStatus === 'blocked' ? 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300'">{{ item.healthStatus }}</span>
                      </div>
                      <div class="mt-1 truncate text-xs text-muted-foreground">邮件 {{ item.counts.total }} / 未读 {{ item.counts.unread }} / 重试 {{ item.retry.pending + item.retry.running + item.retry.failed }}</div>
                      <div v-if="item.issues.length" class="mt-1 truncate text-xs text-amber-700 dark:text-amber-300">{{ item.issues[0] }}</div>
                    </div>
                    <div v-if="!accountHealth.length" class="text-sm text-muted-foreground">暂无账号健康数据</div>
                  </div>
                </div>

                <form v-if="systemSettings" class="rounded-lg border border-border p-3" @submit.prevent="saveSystemSettings">
                  <div class="text-sm font-semibold">系统设置</div>
                  <div class="mt-3 grid grid-cols-2 gap-2">
                    <label class="text-xs text-muted-foreground">
                      同步间隔 ms
                      <input v-model.number="systemSettings.syncIntervalMs" class="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-ring" type="number" min="30000">
                    </label>
                    <label class="text-xs text-muted-foreground">
                      会话天数
                      <input v-model.number="systemSettings.sessionTtlDays" class="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-ring" type="number" min="1" max="90">
                    </label>
                    <label class="text-xs text-muted-foreground">
                      附件下载上限
                      <input v-model.number="systemSettings.maxAttachmentDownloadBytes" class="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-ring" type="number" min="1000000">
                    </label>
                    <label class="text-xs text-muted-foreground">
                      Agent 限速
                      <input v-model.number="systemSettings.agentRateLimitPerMinute" class="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-ring" type="number" min="1">
                    </label>
                  </div>
                  <div class="mt-3 grid grid-cols-2 gap-2 text-sm">
                    <label class="flex h-9 items-center gap-2 rounded-md border border-border px-2">
                      <input v-model="systemSettings.allowUserSend" type="checkbox">
                      允许用户发信
                    </label>
                    <label class="flex h-9 items-center gap-2 rounded-md border border-border px-2">
                      <input v-model="systemSettings.allowAgentAutoExecute" type="checkbox">
                      Agent 自动执行
                    </label>
                  </div>
                  <button class="mt-3 h-9 w-full rounded-md bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60" :disabled="isSavingAdmin">
                    保存设置
                  </button>
                </form>

                <div class="rounded-lg border border-border p-3">
                  <div class="flex items-center justify-between gap-2">
                    <div class="text-sm font-semibold">重试队列</div>
                    <button class="h-7 rounded-md border border-border px-2 text-xs hover:bg-slate-100 disabled:opacity-60 dark:hover:bg-white/10" type="button" :disabled="isSavingAdmin || !retryJobs.length" @click="runDueRetryJobs">
                      执行到期
                    </button>
                  </div>
                  <div class="mt-3 space-y-2">
                    <div v-for="job in retryJobs.slice(0, 6)" :key="job.id" class="rounded-md border border-border px-3 py-2">
                      <div class="flex items-center justify-between gap-2">
                        <div class="min-w-0 truncate text-sm">{{ job.type }}</div>
                        <button class="h-7 shrink-0 rounded-md border border-border px-2 text-xs hover:bg-slate-100 disabled:opacity-60 dark:hover:bg-white/10" type="button" :disabled="isSavingAdmin" @click="runRetryJob(job)">
                          执行
                        </button>
                      </div>
                      <div class="mt-1 truncate text-xs text-muted-foreground">{{ job.status }} / {{ job.attemptCount }} / {{ formatDate(job.nextRunAt) }}</div>
                      <div v-if="job.lastError" class="mt-1 truncate text-xs text-red-600 dark:text-red-300">{{ job.lastError }}</div>
                    </div>
                    <div v-if="!retryJobs.length" class="text-sm text-muted-foreground">暂无重试任务</div>
                  </div>
                </div>
              </section>

              <section class="grid gap-3 lg:grid-cols-2">
                <div class="rounded-lg border border-border p-3">
                  <div class="text-sm font-semibold">活动会话</div>
                  <div class="mt-3 max-h-72 space-y-2 overflow-y-auto">
                    <div v-for="session in adminSessions" :key="session.id" class="rounded-md border border-border px-3 py-2">
                      <div class="flex items-center justify-between gap-2">
                        <div class="min-w-0 truncate text-sm">{{ session.user.displayName || session.user.email }}</div>
                        <button class="h-7 shrink-0 rounded-md border border-red-500/30 px-2 text-xs text-red-600 hover:bg-red-50 disabled:opacity-60 dark:hover:bg-red-500/10" type="button" :disabled="isSavingAdmin || session.isCurrent" @click="revokeAdminSession(session)">
                          撤销
                        </button>
                      </div>
                      <div class="mt-1 truncate text-xs text-muted-foreground">{{ session.ip || '未知 IP' }} / {{ session.lastSeenAt ? formatDate(session.lastSeenAt) : '无访问记录' }}</div>
                    </div>
                    <div v-if="!adminSessions.length" class="text-sm text-muted-foreground">暂无会话</div>
                  </div>
                </div>

                <div class="rounded-lg border border-border p-3">
                  <div class="text-sm font-semibold">审计日志</div>
                  <div class="mt-3 max-h-72 space-y-2 overflow-y-auto">
                    <div v-for="log in auditLogs" :key="log.id" class="rounded-md border border-border px-3 py-2">
                      <div class="flex items-center justify-between gap-2">
                        <div class="min-w-0 truncate text-sm">{{ log.action }}</div>
                        <div class="shrink-0 text-xs text-muted-foreground">{{ formatDate(log.createdAt) }}</div>
                      </div>
                      <div class="mt-1 truncate text-xs text-muted-foreground">{{ log.actorEmail || log.actorType }} / {{ log.targetType || 'system' }} / {{ log.status }}</div>
                    </div>
                    <div v-if="!auditLogs.length" class="text-sm text-muted-foreground">暂无审计日志</div>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>

      <div v-if="showAutomationSettings" class="fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-4">
        <div class="flex h-[min(780px,calc(100dvh-2rem))] w-[min(1120px,calc(100vw-2rem))] flex-col overflow-hidden rounded-lg border border-border bg-white shadow-xl dark:bg-zinc-950">
          <div class="flex h-12 items-center justify-between border-b border-border px-4">
            <div class="flex items-center gap-3">
              <div class="text-sm font-semibold">自动化</div>
              <div class="flex rounded-md border border-border p-0.5">
                <button class="h-7 rounded px-3 text-xs" :class="automationTab === 'rules' ? 'bg-indigo-600 text-white' : 'text-muted-foreground hover:bg-slate-100 dark:hover:bg-white/10'" type="button" @click="automationTab = 'rules'">
                  邮件规则
                </button>
                <button class="h-7 rounded px-3 text-xs" :class="automationTab === 'notifications' ? 'bg-indigo-600 text-white' : 'text-muted-foreground hover:bg-slate-100 dark:hover:bg-white/10'" type="button" @click="automationTab = 'notifications'">
                  通知规则
                </button>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <button class="h-8 rounded-md border border-border px-2 text-xs hover:bg-slate-100 disabled:opacity-60 dark:hover:bg-white/10" type="button" :disabled="isSavingAutomation" @click="loadAutomationSettings">
                {{ isSavingAutomation ? '刷新中' : '刷新' }}
              </button>
              <button class="h-8 rounded-md px-2 text-sm text-muted-foreground hover:bg-slate-100 dark:hover:bg-white/10" type="button" @click="showAutomationSettings = false">
                关闭
              </button>
            </div>
          </div>

          <div class="min-h-0 flex-1 overflow-y-auto p-4">
            <div v-if="automationNotice" class="mb-3 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">
              {{ automationNotice }}
            </div>

            <div v-if="automationTab === 'rules'" class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
              <section class="space-y-3">
                <div class="flex items-center justify-between gap-3">
                  <div class="text-sm font-semibold">邮件规则</div>
                  <button class="h-8 rounded-md bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60" type="button" :disabled="isSavingAutomation || !rules.length" @click="runRules">
                    {{ isSavingAutomation ? '执行中' : '运行规则' }}
                  </button>
                </div>
                <div class="space-y-2">
                  <div v-for="rule in rules" :key="rule.id" class="rounded-lg border border-border p-3">
                    <div class="flex items-start justify-between gap-3">
                      <div class="min-w-0">
                        <div class="flex min-w-0 items-center gap-2">
                          <div class="truncate text-sm font-medium">{{ rule.name }}</div>
                          <span class="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-muted-foreground dark:bg-white/10">{{ rule.status === 'active' ? '启用' : '停用' }}</span>
                        </div>
                        <div class="mt-1 truncate text-xs text-muted-foreground">{{ formatRuleConditions(rule) }}</div>
                        <div class="mt-1 truncate text-xs text-muted-foreground">{{ formatRuleActions(rule) }}</div>
                      </div>
                      <button class="h-7 shrink-0 rounded-md border border-red-500/30 px-2 text-xs text-red-600 hover:bg-red-50 disabled:opacity-60 dark:hover:bg-red-500/10" type="button" :disabled="isSavingAutomation" @click="deleteRule(rule)">
                        删除
                      </button>
                    </div>
                  </div>
                  <div v-if="!rules.length" class="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">暂无邮件规则</div>
                </div>

                <div class="pt-2">
                  <div class="mb-2 text-sm font-semibold">最近运行记录</div>
                  <div class="space-y-2">
                    <div v-for="execution in ruleExecutions" :key="execution.id" class="rounded-md border border-border px-3 py-2">
                      <div class="flex items-center justify-between gap-3">
                        <div class="min-w-0 truncate text-sm">{{ execution.ruleName || '规则' }} / {{ execution.emailSubject || '(无主题)' }}</div>
                        <div class="shrink-0 text-xs text-muted-foreground">{{ formatDate(execution.matchedAt) }}</div>
                      </div>
                      <div class="mt-1 truncate text-xs text-muted-foreground">{{ execution.emailFromAddress || '未知发件人' }} / {{ execution.actions.join('、') || '无动作' }}</div>
                    </div>
                    <div v-if="!ruleExecutions.length" class="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">暂无运行记录</div>
                  </div>
                </div>
              </section>

              <form class="space-y-3 rounded-lg border border-border p-3" @submit.prevent="createRule">
                <div class="text-sm font-semibold">新增规则</div>
                <input v-model="ruleForm.name" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" required placeholder="规则名称">
                <select v-model="ruleForm.status" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring">
                  <option value="active">启用</option>
                  <option value="disabled">停用</option>
                </select>
                <div class="grid grid-cols-2 gap-2">
                  <input v-model="ruleForm.fromContains" class="h-10 rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" placeholder="发件人包含">
                  <input v-model="ruleForm.toContains" class="h-10 rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" placeholder="收件人包含">
                </div>
                <input v-model="ruleForm.subjectContains" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" placeholder="主题包含">
                <select v-model="ruleForm.hasAttachment" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring">
                  <option value="">不限附件</option>
                  <option value="true">有附件</option>
                  <option value="false">无附件</option>
                </select>
                <input v-model="ruleForm.addLabels" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" placeholder="添加标签，逗号分隔">
                <select v-model="ruleForm.assignToAgentAccountId" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring">
                  <option value="">不分配 Agent 邮箱</option>
                  <option v-for="account in dedicatedAgentAccounts" :key="account.id" :value="account.id">
                    {{ account.displayName || account.email }}
                  </option>
                </select>
                <div class="grid grid-cols-3 gap-2 text-sm">
                  <label class="flex h-9 items-center gap-2 rounded-md border border-border px-2">
                    <input v-model="ruleForm.archive" type="checkbox">
                    归档
                  </label>
                  <label class="flex h-9 items-center gap-2 rounded-md border border-border px-2">
                    <input v-model="ruleForm.markRead" type="checkbox">
                    已读
                  </label>
                  <label class="flex h-9 items-center gap-2 rounded-md border border-border px-2">
                    <input v-model="ruleForm.flag" type="checkbox">
                    星标
                  </label>
                </div>
                <button class="h-10 w-full rounded-md bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60" :disabled="isSavingAutomation">
                  {{ isSavingAutomation ? '保存中' : '创建规则' }}
                </button>
              </form>
            </div>

            <div v-else class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
              <section class="space-y-3">
                <div class="text-sm font-semibold">通知规则</div>
                <div class="space-y-2">
                  <div v-for="rule in notificationRules" :key="rule.id" class="rounded-lg border border-border p-3">
                    <div class="flex items-start justify-between gap-3">
                      <div class="min-w-0">
                        <div class="flex min-w-0 items-center gap-2">
                          <div class="truncate text-sm font-medium">{{ rule.name }}</div>
                          <span class="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-muted-foreground dark:bg-white/10">{{ rule.status === 'active' ? '启用' : '停用' }}</span>
                        </div>
                        <div class="mt-1 truncate text-xs text-muted-foreground">{{ formatNotificationConditions(rule) }}</div>
                        <div class="mt-1 truncate text-xs text-muted-foreground">{{ formatNotificationChannels(rule) }}</div>
                      </div>
                      <button class="h-7 shrink-0 rounded-md border border-red-500/30 px-2 text-xs text-red-600 hover:bg-red-50 disabled:opacity-60 dark:hover:bg-red-500/10" type="button" :disabled="isSavingAutomation" @click="deleteNotificationRule(rule)">
                        删除
                      </button>
                    </div>
                  </div>
                  <div v-if="!notificationRules.length" class="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">暂无通知规则</div>
                </div>

                <div class="pt-2">
                  <div class="mb-2 text-sm font-semibold">最近通知日志</div>
                  <div class="space-y-2">
                    <div v-for="log in notificationLogs" :key="log.id" class="rounded-md border border-border px-3 py-2">
                      <div class="flex items-center justify-between gap-3">
                        <div class="min-w-0 truncate text-sm">{{ log.ruleName || '通知规则' }} / {{ log.emailSubject || '(无主题)' }}</div>
                        <div class="shrink-0 text-xs text-muted-foreground">{{ formatDate(log.createdAt) }}</div>
                      </div>
                      <div class="mt-1 truncate text-xs text-muted-foreground">{{ log.channel }} / {{ log.status }}{{ log.errorSummary ? ` / ${log.errorSummary}` : '' }}</div>
                    </div>
                    <div v-if="!notificationLogs.length" class="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">暂无通知日志</div>
                  </div>
                </div>
              </section>

              <form class="space-y-3 rounded-lg border border-border p-3" @submit.prevent="createNotificationRule">
                <div class="text-sm font-semibold">新增通知</div>
                <input v-model="notificationForm.name" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" required placeholder="通知名称">
                <select v-model="notificationForm.status" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring">
                  <option value="active">启用</option>
                  <option value="disabled">停用</option>
                </select>
                <select v-model="notificationForm.accountId" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring">
                  <option value="">全部可读邮箱</option>
                  <option v-for="account in accounts" :key="account.id" :value="account.id">
                    {{ account.displayName || account.email }}
                  </option>
                </select>
                <div class="grid grid-cols-2 gap-2">
                  <input v-model="notificationForm.fromContains" class="h-10 rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" placeholder="发件人包含">
                  <input v-model="notificationForm.subjectContains" class="h-10 rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" placeholder="主题包含">
                </div>
                <input v-model="notificationForm.keyword" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" placeholder="正文关键词">
                <input v-model="notificationForm.webhookUrl" class="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" placeholder="Webhook URL">
                <label class="flex h-10 items-center gap-2 rounded-md border border-border px-3 text-sm">
                  <input v-model="notificationForm.browserEnabled" type="checkbox">
                  浏览器通知
                </label>
                <button class="h-10 w-full rounded-md bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60" :disabled="isSavingAutomation">
                  {{ isSavingAutomation ? '保存中' : '创建通知' }}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>

      <div v-if="showAccountSettings" class="fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-4">
        <div class="grid h-[min(760px,calc(100dvh-2rem))] w-[min(1040px,calc(100vw-2rem))] grid-cols-[300px_minmax(0,1fr)] overflow-hidden rounded-lg border border-border bg-white shadow-xl dark:bg-zinc-950">
          <aside class="min-h-0 border-r border-border">
            <div class="flex h-12 items-center justify-between border-b border-border px-4">
              <div class="text-sm font-semibold">邮箱账号</div>
              <button class="h-8 rounded-md px-2 text-sm text-muted-foreground hover:bg-slate-100 dark:hover:bg-white/10" type="button" @click="showAccountSettings = false">
                关闭
              </button>
            </div>

            <div class="min-h-0 space-y-1 overflow-y-auto p-3">
              <button class="mb-2 h-9 w-full rounded-md bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-700" type="button" @click="openNewAccountForm">
                新增邮箱
              </button>
              <button v-for="account in accounts" :key="account.id" class="w-full rounded-md px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-white/10" :class="accountForm.id === account.id ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300' : ''" type="button" @click="openEditAccountForm(account)">
                <span class="block truncate text-sm font-medium">{{ account.displayName || account.email }}</span>
                <span class="mt-0.5 block truncate text-xs text-muted-foreground">{{ account.provider }} / {{ account.status }}</span>
              </button>
              <div v-if="!accounts.length" class="p-3 text-sm text-muted-foreground">暂无邮箱账号</div>
            </div>
          </aside>

          <form class="min-h-0 overflow-y-auto" @submit.prevent="saveAccount">
            <div class="flex h-12 items-center justify-between border-b border-border px-4">
              <div class="text-sm font-semibold">{{ accountForm.id ? '编辑邮箱' : '新增邮箱' }}</div>
              <button v-if="currentEditingAccount" class="h-8 rounded-md border border-red-500/30 px-2 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10" type="button" :disabled="isSavingAccount" @click="deleteAccount(currentEditingAccount)">
                删除
              </button>
            </div>

            <div class="space-y-5 p-4">
              <div v-if="accountNotice" class="rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">
                {{ accountNotice }}
              </div>

              <section class="space-y-3">
                <div class="grid grid-cols-2 gap-3">
                  <label class="block text-xs font-medium text-muted-foreground">
                    邮箱地址
                    <input v-model="accountForm.email" class="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" type="email" autocomplete="email" required>
                  </label>
                  <label class="block text-xs font-medium text-muted-foreground">
                    显示名称
                    <input v-model="accountForm.displayName" class="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring">
                  </label>
                </div>

                <div class="grid grid-cols-2 gap-3">
                  <label class="block text-xs font-medium text-muted-foreground">
                    服务商
                    <select v-model="accountForm.provider" class="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" @change="applyAccountProviderPreset">
                      <option value="custom">自定义</option>
                      <option value="gmail">Gmail</option>
                      <option value="outlook">Outlook</option>
                    </select>
                  </label>
                  <label class="block text-xs font-medium text-muted-foreground">
                    邮箱密码/应用专用密码
                    <input v-model="accountForm.password" class="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" type="password" autocomplete="new-password" :required="!accountForm.id" :placeholder="accountForm.id ? '不修改则留空' : ''">
                  </label>
                </div>
              </section>

              <section class="space-y-3">
                <div class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">IMAP 收信</div>
                <div class="grid grid-cols-[minmax(0,1fr)_120px] gap-3">
                  <label class="block text-xs font-medium text-muted-foreground">
                    主机
                    <input v-model="accountForm.host" class="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" required>
                  </label>
                  <label class="block text-xs font-medium text-muted-foreground">
                    端口
                    <input v-model.number="accountForm.port" class="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" type="number" min="1" max="65535" required>
                  </label>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <label class="block text-xs font-medium text-muted-foreground">
                    用户名
                    <input v-model="accountForm.username" class="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" :placeholder="accountForm.email || '默认使用邮箱地址'">
                  </label>
                  <label class="mt-6 flex h-10 items-center gap-2 rounded-md border border-border px-3 text-sm">
                    <input v-model="accountForm.tls" type="checkbox">
                    使用 TLS
                  </label>
                </div>
              </section>

              <section class="space-y-3">
                <div class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">SMTP 发信</div>
                <div class="grid grid-cols-[minmax(0,1fr)_120px] gap-3">
                  <label class="block text-xs font-medium text-muted-foreground">
                    主机
                    <input v-model="accountForm.smtpHost" class="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" required>
                  </label>
                  <label class="block text-xs font-medium text-muted-foreground">
                    端口
                    <input v-model.number="accountForm.smtpPort" class="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" type="number" min="1" max="65535" required>
                  </label>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <label class="block text-xs font-medium text-muted-foreground">
                    用户名
                    <input v-model="accountForm.smtpUsername" class="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" :placeholder="accountForm.username || accountForm.email || '默认使用 IMAP 用户名'">
                  </label>
                  <label class="mt-6 flex h-10 items-center gap-2 rounded-md border border-border px-3 text-sm">
                    <input v-model="accountForm.smtpTls" type="checkbox">
                    使用 SMTP TLS
                  </label>
                </div>
              </section>

              <section class="grid grid-cols-2 gap-3">
                <label class="flex h-10 items-center gap-2 rounded-md border border-border px-3 text-sm">
                  <input v-model="accountForm.syncEnabled" type="checkbox">
                  允许同步
                </label>
                <label class="flex h-10 items-center gap-2 rounded-md border border-border px-3 text-sm">
                  <input v-model="accountForm.idleEnabled" type="checkbox">
                  允许实时监听
                </label>
              </section>

              <section v-if="accountForm.id" class="space-y-3 rounded-lg border border-border p-3">
                <div class="flex items-center justify-between gap-3">
                  <div class="text-sm font-semibold">账号诊断</div>
                  <div class="flex items-center gap-2">
                    <button class="h-8 rounded-md border border-border px-2 text-xs hover:bg-slate-100 disabled:opacity-60 dark:hover:bg-white/10" type="button" :disabled="isTestingAccount" @click="loadAccountDiagnostics()">
                      {{ isTestingAccount ? '检查中' : '刷新' }}
                    </button>
                    <button class="h-8 rounded-md border border-border px-2 text-xs hover:bg-slate-100 disabled:opacity-60 dark:hover:bg-white/10" type="button" :disabled="isTestingAccount" @click="testImapAccount">
                      IMAP 测试
                    </button>
                    <button class="h-8 rounded-md border border-border px-2 text-xs hover:bg-slate-100 disabled:opacity-60 dark:hover:bg-white/10" type="button" :disabled="isTestingAccount" @click="testSmtpAccount">
                      SMTP 测试
                    </button>
                  </div>
                </div>

                <div v-if="accountDiagnostics" class="grid grid-cols-4 gap-2">
                  <div class="rounded-md border border-border px-3 py-2">
                    <div class="text-xs text-muted-foreground">IMAP</div>
                    <div class="mt-1 text-sm font-medium" :class="accountDiagnostics.imapConfigured ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'">{{ accountDiagnostics.imapConfigured ? '已配置' : '缺失' }}</div>
                  </div>
                  <div class="rounded-md border border-border px-3 py-2">
                    <div class="text-xs text-muted-foreground">SMTP</div>
                    <div class="mt-1 text-sm font-medium" :class="accountDiagnostics.smtpConfigured ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'">{{ accountDiagnostics.smtpConfigured ? '已配置' : '缺失' }}</div>
                  </div>
                  <div class="rounded-md border border-border px-3 py-2">
                    <div class="text-xs text-muted-foreground">同步</div>
                    <div class="mt-1 text-sm font-medium" :class="accountDiagnostics.canSync ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'">{{ accountDiagnostics.canSync ? '可运行' : '受阻' }}</div>
                  </div>
                  <div class="rounded-md border border-border px-3 py-2">
                    <div class="text-xs text-muted-foreground">发信</div>
                    <div class="mt-1 text-sm font-medium" :class="accountDiagnostics.canSend ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'">{{ accountDiagnostics.canSend ? '可发送' : '受阻' }}</div>
                  </div>
                </div>

                <div v-if="accountDiagnostics?.issues.length" class="space-y-1">
                  <div v-for="issue in accountDiagnostics.issues" :key="issue" class="rounded-md bg-amber-500/10 px-2 py-1.5 text-xs text-amber-800 dark:text-amber-200">
                    {{ issue }}
                  </div>
                </div>

                <div class="grid gap-3 lg:grid-cols-2">
                  <div>
                    <div class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">文件夹</div>
                    <div class="max-h-36 space-y-1 overflow-y-auto rounded-md border border-border p-2">
                      <div v-for="folder in accountFolders" :key="folder.path" class="flex items-center justify-between gap-2 text-xs">
                        <span class="truncate">{{ folder.name || folder.path }}</span>
                        <span class="shrink-0 text-muted-foreground">{{ folder.role }} / {{ folder.source }}</span>
                      </div>
                      <div v-if="!accountFolders.length" class="text-xs text-muted-foreground">暂无文件夹记录</div>
                    </div>
                  </div>
                  <div>
                    <div class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">同步日志</div>
                    <div class="max-h-36 space-y-1 overflow-y-auto rounded-md border border-border p-2">
                      <div v-for="log in accountLogs" :key="log.id" class="text-xs">
                        <div class="flex items-center justify-between gap-2">
                          <span class="truncate">{{ log.mode }} / {{ log.status }} / 新增 {{ log.newCount }}</span>
                          <span class="shrink-0 text-muted-foreground">{{ formatDate(log.startedAt) }}</span>
                        </div>
                        <div v-if="log.message" class="mt-0.5 truncate text-muted-foreground">{{ log.message }}</div>
                      </div>
                      <div v-if="!accountLogs.length" class="text-xs text-muted-foreground">暂无同步日志</div>
                    </div>
                  </div>
                </div>
              </section>

              <div class="flex items-center justify-end gap-2 border-t border-border pt-4">
                <button class="h-9 rounded-md border border-border px-3 text-sm hover:bg-slate-100 dark:hover:bg-white/10" type="button" @click="showAccountSettings = false">
                  取消
                </button>
                <button class="h-9 rounded-md bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60" :disabled="isSavingAccount">
                  {{ isSavingAccount ? '保存中' : '保存' }}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </section>
  </main>
</template>
