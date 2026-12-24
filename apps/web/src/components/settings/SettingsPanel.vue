<script setup lang="ts">
import ConnectSettingsPanel from './ConnectSettingsPanel.vue'
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Bot,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Contact,
  Download,
  FileText,
  HeartPulse,
  KeyRound,
  ListChecks,
  Paperclip,
  Plus,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Type,
  Users,
  X,
} from 'lucide-vue-next'
import { ref } from 'vue'
import type { Component } from 'vue'
import { formatAttachmentSize } from '~/composables/useMailFormatters'
import { showToast } from '~/composables/useToast'
import {
  detectAccountProvider,
  getAccountSidebarLabel,
  resolveAccountColor,
} from '~/lib/account-appearance'
import {
  buildDiagnosticGuide,
  getAccountErrorSummary,
  hasAccountIssue,
} from '~/lib/account-diagnostics'
import type {
  AccountSummary,
  ContactItem,
  ContactsResponse,
  MailRuleExecutionsResponse,
  MailRuleItem,
  MailSignatureItem,
  MailTemplateItem,
  MailRulesResponse,
  NotificationLogsResponse,
  NotificationRuleItem,
  NotificationRulesResponse,
  SignaturesResponse,
  TemplatesResponse,
} from '~/types/mail'

type SystemSettings = {
  syncIntervalMs: number
  sessionTtlDays: number
  remoteImageDefaultPolicy: 'block' | 'allow'
  allowUserSend: boolean
  allowAgentAutoExecute: boolean
  maxBodyTextChars: number
  maxBodyHtmlChars: number
  largeAttachmentConfirmBytes: number
  maxAttachmentDownloadBytes: number
  orphanDraftAttachmentTtlDays: number
  oversizedAttachmentContentTtlDays: number
  agentRateLimitPerMinute: number
}

type AttachmentSummaryResponse = {
  summary: {
    total: number
    stored: number
    pdf: number
    infected: number
    skipped: number
    pending: number
    failed: number
    contentUnavailable: number
    unscanned: number
    totalBytes: number
    downloadCount: number
  }
  scanner: {
    provider: string
    configured: boolean
    reachable: boolean | null
    host?: string
    port?: number
    timeoutMs?: number
    failClosed: boolean
    detail: string
  }
  bySource: Array<{
    source: string
    count: number
    bytes: number
  }>
  byScanStatus: Array<{
    status: string
    count: number
    bytes: number
  }>
  byScanVerdict: Array<{
    verdict: string | null
    count: number
    bytes: number
  }>
  recentDownloads: Array<{
    id: string
    action: string
    actorEmail?: string | null
    accountId?: string | null
    status: string
    errorSummary?: string | null
    createdAt: string
    metadata: Record<string, unknown>
  }>
}

type SectionId =
  | 'accounts'
  | 'security'
  | 'reading'
  | 'health'
  | 'system'
  | 'contacts'
  | 'rules'
  | 'notifications'
  | 'templates'
  | 'users'
  | 'groups'
  | 'authorizations'
  | 'connect'
  | 'agents'
  | 'ai'
  | 'audit'
  | 'sessions'
  | 'retry'
  | 'data'
  | 'deployment'

const props = withDefaults(defineProps<{
  embedded?: boolean
  initialAccounts?: AccountSummary[]
  initialAccountId?: string | null
  initialAccountView?: 'list' | 'detail' | 'connect' | null
  initialAccountTab?: 'config' | 'sync' | 'diagnostics' | null
  initialSection?: SectionId
}>(), {
  embedded: false,
  initialAccounts: undefined,
  initialAccountId: null,
  initialAccountView: null,
  initialAccountTab: null,
  initialSection: 'accounts',
})

const emit = defineEmits<{
  close: []
  accountsChanged: []
}>()

const route = useRoute()
const router = useRouter()
const activeSection = ref<SectionId>(normalizeSectionId(route.query.section ?? props.initialSection))
const isChildSubview = ref(false)
watch(activeSection, () => {
  isChildSubview.value = false
})
const settingsContent = ref<HTMLElement | null>(null)
const operationNotice = ref('')
const systemNotice = ref('')
const attachmentCleanupResult = ref<null | Record<string, unknown>>(null)
const attachmentRescanResult = ref<null | Record<string, unknown>>(null)
const attachmentRescanId = ref('')
const attachmentRescanStatuses = ref<string[]>(['pending', 'skipped'])
const attachmentRescanLimit = ref(50)
const contactsNotice = ref('')
const rulesNotice = ref('')
const notificationsNotice = ref('')
const templatesNotice = ref('')

const oauthResult = typeof route.query.oauth === 'string' ? route.query.oauth : ''
if (oauthResult === 'success' || oauthResult === 'error') {
  const provider = typeof route.query.provider === 'string' ? route.query.provider : 'OAuth'
  const message = typeof route.query.message === 'string' ? route.query.message : ''
  operationNotice.value = oauthResult === 'success'
    ? `${provider} 已重新连接${message ? `：${message}` : ''}`
    : `${provider} 连接失败${message ? `：${message}` : ''}`
  const { oauth: _oauth, provider: _provider, message: _message, ...query } = route.query
  void router.replace({ query })
}
const contactScopeFilter = ref<'all' | 'personal' | 'shared'>('shared')
const contactSearch = ref('')
const contactForm = reactive({
  email: '',
  displayName: '',
  company: '',
  notes: '',
  labelsText: '',
  scope: 'shared' as 'personal' | 'shared',
})
const ruleForm = reactive({
  name: '',
  status: 'active' as 'active' | 'disabled',
  fromContains: '',
  toContains: '',
  subjectContains: '',
  hasAttachment: 'any',
  addLabelsText: '',
  archive: false,
  markRead: false,
  flag: false,
  assignToAgentAccountId: '',
})
const notificationForm = reactive({
  name: '',
  status: 'active' as 'active' | 'disabled',
  accountId: '',
  fromContains: '',
  subjectContains: '',
  keyword: '',
  browserEnabled: true,
  webhookUrl: '',
})
const signatureForm = reactive({
  name: '',
  accountId: '',
  contentText: '',
  contentHtml: '',
  isDefault: true,
})
const templateForm = reactive({
  name: '',
  category: '',
  subject: '',
  bodyText: '',
  bodyHtml: '',
})

function setNotice(message: string) {
  if (message) {
    showToast(message)
  }
}

watch(
  [operationNotice, systemNotice, contactsNotice, rulesNotice, notificationsNotice, templatesNotice],
  (values) => {
    const refs = [operationNotice, systemNotice, contactsNotice, rulesNotice, notificationsNotice, templatesNotice]
    values.forEach((value, index) => {
      if (value) {
        showToast(value)
        refs[index].value = ''
      }
    })
  },
  { immediate: true },
)

const {
  accounts,
  selectedAccount,
  selectedAccountId,
  showAccountForm,
  isCreatingAccount,
  isSavingAccountSettings,
  isDeletingAccount,
  newAccount,
  accountSettings,
  refreshAccounts,
  createAccount: createAccountBase,
  saveAccountSettings: saveAccountSettingsBase,
  updateSelectedAccount: updateSelectedAccountBase,
  deleteSelectedAccount: deleteSelectedAccountBase,
} = useAccounts({
  initialAccountId: props.initialAccountId ?? (typeof route.query.accountId === 'string' ? route.query.accountId : null),
  initialAccounts: props.initialAccounts,
  syncRouteQuery: !props.embedded,
  setNotice,
})
const dedicatedAgentAccounts = computed(() => accounts.value.filter((account) => account.isAgentDedicated))

const accountViewMode = ref<'list' | 'detail' | 'connect'>(
  props.initialAccountView
  ?? (props.initialAccountTab && props.initialAccountId ? 'detail' : 'list'),
)
const diagnosticsEnabled = computed(() => activeSection.value === 'accounts' && accountViewMode.value === 'detail')

const {
  selectedWatcher,
  diagnostics,
  diagnosticsIssues,
  refreshDiagnosticsState,
} = useDiagnostics(selectedAccountId, diagnosticsEnabled)

const {
  isTestingAccount,
  isTestingSmtpAccount,
  isSyncingAccount,
  testSelectedAccount,
  testSelectedSmtpAccount,
  syncSelectedAccount,
  startSelectedWatcher,
  stopSelectedWatcher,
} = useMailSync({
  selectedAccountId,
  setNotice,
  refresh: refreshSettingsState,
})

const authState = useState<{ user?: { id?: string, email?: string, displayName?: string | null, role?: string } | null } | null>('auth-me', () => null)
const isAdmin = computed(() => authState.value?.user?.role === 'admin')

const { data: systemData, pending: systemPending, refresh: refreshSystemSettings } = useAsyncData<{ settings: SystemSettings, defaults: SystemSettings }>(
  'settings-admin-system',
  async () => isAdmin.value && activeSection.value === 'system'
    ? await $fetch<{ settings: SystemSettings, defaults: SystemSettings }>('/api/admin/system-settings')
    : { settings: defaultSystemSettings(), defaults: defaultSystemSettings() },
  {
    watch: [isAdmin, () => activeSection.value === 'system'],
    default: () => ({
      settings: defaultSystemSettings(),
      defaults: defaultSystemSettings(),
    }),
  },
)
const systemForm = reactive<SystemSettings>({ ...systemData.value.settings })
const defaultAttachmentSummary = (): AttachmentSummaryResponse => ({
  summary: {
    total: 0,
    stored: 0,
    pdf: 0,
    infected: 0,
    skipped: 0,
    pending: 0,
    failed: 0,
    contentUnavailable: 0,
    unscanned: 0,
    totalBytes: 0,
    downloadCount: 0,
  },
  scanner: {
    provider: 'local_policy',
    configured: false,
    reachable: null,
    failClosed: false,
    detail: '未配置外部附件扫描器，仅使用本地附件类型策略。',
  },
  bySource: [],
  byScanStatus: [],
  byScanVerdict: [],
  recentDownloads: [],
})
const { data: attachmentSummaryData, refresh: refreshAttachmentSummary } = useAsyncData<AttachmentSummaryResponse>(
  'settings-admin-attachments-summary',
  async () => isAdmin.value && activeSection.value === 'system'
    ? await $fetch<AttachmentSummaryResponse>('/api/admin/attachments/summary')
    : defaultAttachmentSummary(),
  {
    watch: [isAdmin, () => activeSection.value === 'system'],
    default: defaultAttachmentSummary,
  },
)
const attachmentSummary = computed(() => attachmentSummaryData.value.summary)
const attachmentScanner = computed(() => attachmentSummaryData.value.scanner)

const { data: healthData } = useAsyncData<{
  summary: {
    total: number
    healthy: number
    warning: number
    blocked: number
    mailSecretConfigured: boolean
  }
  accounts: Array<{
    id: string
    email: string
    healthStatus: string
    issues: string[]
  }>
}>(
  'settings-admin-account-health',
  async () => activeSection.value === 'health'
    ? await $fetch('/api/admin/account-health')
    : {
        summary: { total: 0, healthy: 0, warning: 0, blocked: 0, mailSecretConfigured: false },
        accounts: [],
      },
  {
    watch: [() => activeSection.value === 'health'],
    default: () => ({
      summary: { total: 0, healthy: 0, warning: 0, blocked: 0, mailSecretConfigured: false },
      accounts: [],
    }),
  },
)
const { data: contactsData, pending: contactsPending, refresh: refreshContacts } = useAsyncData<ContactsResponse>(
  'settings-admin-contacts',
  async () => activeSection.value === 'contacts'
    ? await $fetch<ContactsResponse>(isAdmin.value ? '/api/admin/contacts' : '/api/contacts', {
        query: {
          scope: isAdmin.value ? contactScopeFilter.value : (contactScopeFilter.value === 'shared' ? 'all' : contactScopeFilter.value),
          q: contactSearch.value || undefined,
          take: 100,
        },
      })
    : { contacts: [] },
  {
    watch: [isAdmin, () => activeSection.value === 'contacts', contactScopeFilter, contactSearch],
    default: () => ({ contacts: [] }),
  },
)
const { data: rulesData, refresh: refreshRules } = useAsyncData<MailRulesResponse>(
  'settings-rules',
  async () => activeSection.value === 'rules' ? await $fetch<MailRulesResponse>('/api/rules') : { rules: [] },
  { watch: [() => activeSection.value === 'rules'], default: () => ({ rules: [] }) },
)
const { data: executionsData, refresh: refreshExecutions } = useAsyncData<MailRuleExecutionsResponse>(
  'settings-rule-executions',
  async () => activeSection.value === 'rules' ? await $fetch<MailRuleExecutionsResponse>('/api/rule-executions') : { executions: [] },
  { watch: [() => activeSection.value === 'rules'], default: () => ({ executions: [] }) },
)
const { data: notificationRulesData, refresh: refreshNotificationRules } = useAsyncData<NotificationRulesResponse>(
  'settings-notification-rules',
  async () => activeSection.value === 'notifications' ? await $fetch<NotificationRulesResponse>('/api/notifications/rules') : { rules: [] },
  { watch: [() => activeSection.value === 'notifications'], default: () => ({ rules: [] }) },
)
const { data: notificationLogsData, refresh: refreshNotificationLogs } = useAsyncData<NotificationLogsResponse>(
  'settings-notification-logs',
  async () => activeSection.value === 'notifications' ? await $fetch<NotificationLogsResponse>('/api/notifications/logs') : { logs: [] },
  { watch: [() => activeSection.value === 'notifications'], default: () => ({ logs: [] }) },
)
const { data: templatesData, refresh: refreshTemplates } = useAsyncData<TemplatesResponse>(
  'settings-templates',
  async () => activeSection.value === 'templates' ? await $fetch<TemplatesResponse>('/api/templates') : { templates: [] },
  { watch: [() => activeSection.value === 'templates'], default: () => ({ templates: [] }) },
)
const { data: signaturesData, refresh: refreshSignatures } = useAsyncData<SignaturesResponse>(
  'settings-signatures',
  async () => activeSection.value === 'templates' ? await $fetch<SignaturesResponse>('/api/signatures') : { signatures: [] },
  { watch: [() => activeSection.value === 'templates'], default: () => ({ signatures: [] }) },
)

watch(
  () => systemData.value.settings,
  (settings) => Object.assign(systemForm, settings),
  { deep: true },
)

const sections = [
  { id: 'accounts', group: '邮箱与偏好', label: '邮箱账号', description: '连接、参数、诊断、同步', icon: Settings },
  { id: 'security', group: '邮箱与偏好', label: '账号安全', description: '修改登录密码', icon: KeyRound },
  { id: 'reading', group: '邮箱与偏好', label: '阅读与外观', description: '字体、字号与移动端手势', icon: Type },
  { id: 'rules', group: '邮箱与偏好', label: '标签与规则', description: '自动归档、星标、标签', icon: ListChecks },
  { id: 'templates', group: '邮箱与偏好', label: '模板与签名', description: '常用回复和默认签名', icon: BookOpen },
  { id: 'notifications', group: '邮箱与偏好', label: '通知策略', description: '浏览器通知和 Webhook', icon: Bell },
  { id: 'data', group: '邮箱与偏好', label: '数据导入导出', description: '配置备份、跨机迁移与恢复', icon: Download },
  { id: 'users', group: '团队与权限', label: '用户管理', description: '用户、权限、共享邮箱', icon: Users },
  { id: 'groups', group: '团队与权限', label: '用户组', description: '角色模板和继承权限', icon: ShieldCheck },
  { id: 'authorizations', group: '团队与权限', label: '授权总览', description: '按用户或邮箱查看权限', icon: ShieldCheck },
  { id: 'sessions', group: '团队与权限', label: '登录会话', description: '活跃设备与强制下线', icon: Users },
  { id: 'connect', group: 'Agent 平台', label: '应用连接', description: 'Orbit 待办授权与密钥', icon: KeyRound },
  { id: 'agents', group: 'Agent 平台', label: 'Agent 与 MCP', description: 'API key、MCP、确认操作', icon: Bot },
  { id: 'ai', group: 'Agent 平台', label: 'AI 助手', description: 'API URL、Key 与模型选择', icon: Sparkles },
  { id: 'system', group: '系统与运维', label: '系统设置', description: '同步、安全、附件、Agent', icon: Settings },
  { id: 'health', group: '系统与运维', label: '账号健康', description: 'IMAP、SMTP、队列状态', icon: HeartPulse },
  { id: 'retry', group: '系统与运维', label: '重试任务', description: '同步和发信失败重试', icon: FileText },
  { id: 'audit', group: '系统与运维', label: '审计日志', description: '关键操作追踪', icon: ScrollText },
  { id: 'deployment', group: '系统与运维', label: '部署与备份', description: 'MAIL_SECRET、Docker、HTTPS', icon: FileText },
] satisfies Array<{ id: SectionId, group: string, label: string, description: string, icon: Component }>

const PERSONAL_SECTION_IDS = new Set<SectionId>([
  'accounts',
  'security',
  'reading',
  'rules',
  'templates',
  'notifications',
  'data',
  'connect',
  'agents',
  'ai',
  'health',
  'retry',
])
const visibleSections = computed(() =>
  isAdmin.value ? sections : sections.filter((item) => PERSONAL_SECTION_IDS.has(item.id)),
)
const sectionGroupOrder = ['邮箱与偏好', '团队与权限', 'Agent 平台', '系统与运维'] as const
const sectionGroups = computed(() =>
  sectionGroupOrder
    .map((group) => ({
      group,
      items: visibleSections.value.filter((item) => item.group === group),
    }))
    .filter((entry) => entry.items.length > 0),
)

watch(isAdmin, (admin) => {
  if (!admin && !PERSONAL_SECTION_IDS.has(activeSection.value)) {
    activeSection.value = 'accounts'
  }
}, { immediate: true })

const prefsSearch = ref('')
const accountDetailTab = ref<'config' | 'sync' | 'diagnostics'>(props.initialAccountTab ?? 'config')
const systemSubTab = ref<'general' | 'mail' | 'storage'>('general')
const showCreateContact = ref(false)

const selectedAccountGuide = computed(() => {
  const account = selectedAccount.value
  if (!account || !hasAccountIssue(account)) return null
  return buildDiagnosticGuide(account.lastError || '账号状态异常，请测试连接排查')
})

const filteredSections = computed(() => {
  const q = prefsSearch.value.trim().toLowerCase()
  if (!q) return []
  return visibleSections.value.filter((item) =>
    item.label.toLowerCase().includes(q)
    || item.description.toLowerCase().includes(q)
    || item.group.toLowerCase().includes(q),
  )
})

const accountAvatarPalette = ['bg-blue-600', 'bg-emerald-600', 'bg-amber-600', 'bg-rose-600', 'bg-indigo-600']

function accountAvatarBg(id: string) {
  const hash = [...id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0)
  return accountAvatarPalette[hash % accountAvatarPalette.length]
}

function openAccountDetail(accountId: string, tab: 'config' | 'sync' | 'diagnostics' = 'config') {
  selectedAccountId.value = accountId
  accountViewMode.value = 'detail'
  accountDetailTab.value = tab
}

function openAddAccount() {
  showAccountForm.value = true
  accountViewMode.value = 'connect'
}

function selectPrefsSection(id: SectionId) {
  activeSection.value = id
  prefsSearch.value = ''
  if (id === 'accounts') {
    accountViewMode.value = 'list'
  }
}

watch(
  () => route.query.section,
  (section) => {
    const nextSection = normalizeSectionId(section)
    if (nextSection !== activeSection.value) {
      activeSection.value = nextSection
    }
  },
)

watch(activeSection, async (section) => {
  if (!props.embedded && route.query.section !== section) {
    void router.replace({
      query: {
        ...route.query,
        section,
      },
    })
  }

  await nextTick()
  settingsContent.value?.scrollTo({ top: 0, left: 0 })
  if (import.meta.client) window.scrollTo({ top: 0, left: 0 })
})

const activeSectionMeta = computed(() => sections.find((section) => section.id === activeSection.value) ?? sections[0])
const healthSummary = computed(() => healthData.value.summary)
const problemAccounts = computed(() => healthData.value.accounts.filter((account) => account.healthStatus !== 'healthy').slice(0, 6))
const contacts = computed(() => contactsData.value.contacts)
const rules = computed(() => rulesData.value.rules)
const ruleExecutions = computed(() => executionsData.value.executions)
const notificationRules = computed(() => notificationRulesData.value.rules)
const notificationLogs = computed(() => notificationLogsData.value.logs)
const templates = computed(() => templatesData.value.templates)
const signatures = computed(() => signaturesData.value.signatures)

const syncIntervalMinutes = computed({
  get: () => Math.round(systemForm.syncIntervalMs / 60_000),
  set: (value: number) => {
    systemForm.syncIntervalMs = Math.max(1, Math.trunc(Number(value) || 0)) * 60_000
  },
})

const maxAttachmentDownloadMb = computed({
  get: () => Math.round(systemForm.maxAttachmentDownloadBytes / 1024 / 1024),
  set: (value: number) => {
    systemForm.maxAttachmentDownloadBytes = Math.max(1, Math.trunc(Number(value) || 0)) * 1024 * 1024
  },
})

const largeAttachmentConfirmMb = computed({
  get: () => Math.round(systemForm.largeAttachmentConfirmBytes / 1024 / 1024),
  set: (value: number) => {
    systemForm.largeAttachmentConfirmBytes = Math.max(1, Math.trunc(Number(value) || 0)) * 1024 * 1024
  },
})

async function refreshSettingsState() {
  await Promise.all([refreshAccounts(), refreshDiagnosticsState()])
}

async function refreshAfterImport() {
  await Promise.all([
    refreshAccounts(),
    refreshContacts(),
    refreshRules(),
    refreshNotificationRules(),
    refreshTemplates(),
    refreshSignatures(),
    refreshSystemSettings(),
  ])
}

async function createAccount() {
  await createAccountBase()
  await refreshDiagnosticsState()
  emit('accountsChanged')
}

async function saveAccountSettings() {
  await saveAccountSettingsBase()
  await refreshDiagnosticsState()
  emit('accountsChanged')
}

async function updateSelectedAccount(payload: Parameters<typeof updateSelectedAccountBase>[0]) {
  await updateSelectedAccountBase(payload)
  await refreshDiagnosticsState()
  emit('accountsChanged')
}

async function deleteSelectedAccount() {
  await deleteSelectedAccountBase()
  await refreshDiagnosticsState()
  emit('accountsChanged')
}

async function revokeSelectedAccountAgentAuthorization(authorizationId: string) {
  if (!selectedAccountId.value) return
  operationNotice.value = ''
  try {
    await $fetch(`/api/accounts/${selectedAccountId.value}/agent-permissions/${authorizationId}`, { method: 'DELETE' })
    operationNotice.value = 'Agent 邮箱授权已撤销'
    await refreshAccounts()
  } catch (error) {
    operationNotice.value = `撤销 Agent 授权失败：${getErrorMessage(error)}`
  }
}

async function saveSystemSettings() {
  systemNotice.value = ''
  try {
    const result = await $fetch<{ settings: SystemSettings }>('/api/admin/system-settings', {
      method: 'PATCH',
      body: systemForm,
    })
    Object.assign(systemForm, result.settings)
    systemNotice.value = '系统设置已保存'
    await refreshSystemSettings()
  } catch (error) {
    systemNotice.value = getErrorMessage(error)
  }
}

async function runAttachmentCleanup(dryRun: boolean) {
  systemNotice.value = ''
  attachmentCleanupResult.value = null
  try {
    const result = await $fetch<{ result: Record<string, unknown> }>('/api/admin/attachments/cleanup', {
      method: 'POST',
      body: { dryRun },
    })
    attachmentCleanupResult.value = result.result
    systemNotice.value = dryRun ? '附件清理预览已生成' : '附件清理已执行'
    await refreshAttachmentSummary()
  } catch (error) {
    systemNotice.value = getErrorMessage(error)
  }
}

async function exportAttachmentCleanupReport() {
  systemNotice.value = ''
  try {
    const response = await fetch('/api/admin/attachments/cleanup-report', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Koi-Action': 'true',
      },
      body: JSON.stringify({ dryRun: true }),
    })
    if (!response.ok) {
      throw new Error(await response.text())
    }
    const blob = await response.blob()
    const disposition = response.headers.get('content-disposition') || ''
    const filename = /filename="([^"]+)"/.exec(disposition)?.[1] || `attachment-cleanup-preview-${new Date().toISOString().slice(0, 10)}.json`
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    systemNotice.value = '附件清理报告已导出'
  } catch (error) {
    systemNotice.value = getErrorMessage(error)
  }
}

async function rescanAttachmentById() {
  const id = attachmentRescanId.value.trim()
  if (!id) {
    systemNotice.value = '请输入附件 ID'
    return
  }
  systemNotice.value = ''
  attachmentRescanResult.value = null
  try {
    const result = await $fetch<{ attachment: Record<string, unknown> }>(`/api/attachments/${encodeURIComponent(id)}/scan`, {
      method: 'POST',
    })
    attachmentRescanResult.value = result.attachment
    systemNotice.value = '附件重新扫描完成'
    await refreshAttachmentSummary()
  } catch (error) {
    systemNotice.value = getErrorMessage(error)
  }
}

async function rescanAttachmentsByStatus() {
  systemNotice.value = ''
  attachmentRescanResult.value = null
  try {
    const result = await $fetch<{ result: Record<string, unknown> }>('/api/admin/attachments/rescan', {
      method: 'POST',
      body: {
        statuses: attachmentRescanStatuses.value,
        limit: attachmentRescanLimit.value,
      },
    })
    attachmentRescanResult.value = result.result
    systemNotice.value = '批量重新扫描完成'
    await refreshAttachmentSummary()
  } catch (error) {
    systemNotice.value = getErrorMessage(error)
  }
}

async function saveContact() {
  contactsNotice.value = ''
  if (!contactForm.email.trim()) {
    contactsNotice.value = '请输入邮箱地址'
    return
  }
  try {
    await $fetch(isAdmin.value ? '/api/admin/contacts' : '/api/contacts', {
      method: 'POST',
      body: {
        email: contactForm.email,
        displayName: contactForm.displayName,
        company: contactForm.company,
        notes: contactForm.notes,
        labels: splitLabels(contactForm.labelsText),
        scope: isAdmin.value ? contactForm.scope : 'personal',
      },
    })
    Object.assign(contactForm, {
      email: '',
      displayName: '',
      company: '',
      notes: '',
      labelsText: '',
      scope: isAdmin.value ? 'shared' : 'personal',
    })
    contactsNotice.value = '联系人已保存'
    await refreshContacts()
  } catch (error) {
    contactsNotice.value = getErrorMessage(error)
  }
}

async function deleteContact(contact: ContactItem) {
  contactsNotice.value = ''
  try {
    await $fetch(`/api/contacts/${contact.id}`, { method: 'DELETE' })
    contactsNotice.value = '联系人已删除'
    await refreshContacts()
  } catch (error) {
    contactsNotice.value = getErrorMessage(error)
  }
}

async function createRule() {
  rulesNotice.value = ''
  if (!ruleForm.name.trim()) {
    rulesNotice.value = '请输入规则名称'
    return
  }
  try {
    await $fetch('/api/rules', {
      method: 'POST',
      body: {
        name: ruleForm.name,
        status: ruleForm.status,
        fromContains: ruleForm.fromContains,
        toContains: ruleForm.toContains,
        subjectContains: ruleForm.subjectContains,
        hasAttachment: ruleForm.hasAttachment === 'any' ? null : ruleForm.hasAttachment === 'true',
        addLabels: splitLabels(ruleForm.addLabelsText),
        archive: ruleForm.archive,
        markRead: ruleForm.markRead,
        flag: ruleForm.flag,
        assignToAgentAccountId: ruleForm.assignToAgentAccountId || null,
      },
    })
    Object.assign(ruleForm, {
      name: '',
      status: 'active',
      fromContains: '',
      toContains: '',
      subjectContains: '',
      hasAttachment: 'any',
      addLabelsText: '',
      archive: false,
      markRead: false,
      flag: false,
      assignToAgentAccountId: '',
    })
    rulesNotice.value = '规则已创建'
    await refreshRules()
  } catch (error) {
    rulesNotice.value = getErrorMessage(error)
  }
}

async function runRules() {
  rulesNotice.value = ''
  try {
    const result = await $fetch<{ scanned: number, applied: number }>('/api/rules/run', { method: 'POST' })
    rulesNotice.value = `已扫描 ${result.scanned} 封邮件，执行 ${result.applied} 次规则`
    await Promise.all([refreshRules(), refreshExecutions()])
  } catch (error) {
    rulesNotice.value = getErrorMessage(error)
  }
}

async function deleteRule(rule: MailRuleItem) {
  rulesNotice.value = ''
  try {
    await $fetch(`/api/rules/${rule.id}`, { method: 'DELETE' })
    rulesNotice.value = '规则已删除'
    await Promise.all([refreshRules(), refreshExecutions()])
  } catch (error) {
    rulesNotice.value = getErrorMessage(error)
  }
}

async function createNotificationRule() {
  notificationsNotice.value = ''
  if (!notificationForm.name.trim()) {
    notificationsNotice.value = '请输入通知规则名称'
    return
  }
  try {
    await $fetch('/api/notifications/rules', {
      method: 'POST',
      body: {
        name: notificationForm.name,
        status: notificationForm.status,
        accountId: notificationForm.accountId || null,
        fromContains: notificationForm.fromContains,
        subjectContains: notificationForm.subjectContains,
        keyword: notificationForm.keyword,
        browserEnabled: notificationForm.browserEnabled,
        webhookUrl: notificationForm.webhookUrl,
      },
    })
    Object.assign(notificationForm, {
      name: '',
      status: 'active',
      accountId: '',
      fromContains: '',
      subjectContains: '',
      keyword: '',
      browserEnabled: true,
      webhookUrl: '',
    })
    notificationsNotice.value = '通知规则已创建'
    await refreshNotificationRules()
  } catch (error) {
    notificationsNotice.value = getErrorMessage(error)
  }
}

async function deleteNotificationRule(rule: NotificationRuleItem) {
  notificationsNotice.value = ''
  try {
    await $fetch(`/api/notifications/rules/${rule.id}`, { method: 'DELETE' })
    notificationsNotice.value = '通知规则已删除'
    await Promise.all([refreshNotificationRules(), refreshNotificationLogs()])
  } catch (error) {
    notificationsNotice.value = getErrorMessage(error)
  }
}

function requestBrowserPermission() {
  if (!import.meta.client || !('Notification' in window)) {
    notificationsNotice.value = '当前浏览器不支持通知'
    return
  }
  Notification.requestPermission()
    .then((permission) => {
      notificationsNotice.value = permission === 'granted' ? '浏览器通知已允许' : '浏览器通知未允许'
    })
    .catch(() => {
      notificationsNotice.value = '浏览器通知授权失败'
    })
}

async function createSignature() {
  templatesNotice.value = ''
  try {
    await $fetch('/api/signatures', {
      method: 'POST',
      body: {
        name: signatureForm.name,
        accountId: signatureForm.accountId || null,
        contentText: signatureForm.contentText,
        contentHtml: signatureForm.contentHtml,
        isDefault: signatureForm.isDefault,
      },
    })
    Object.assign(signatureForm, { name: '', accountId: '', contentText: '', contentHtml: '', isDefault: true })
    templatesNotice.value = '签名已保存'
    await refreshSignatures()
  } catch (error) {
    templatesNotice.value = getErrorMessage(error)
  }
}

async function deleteSignature(signature: MailSignatureItem) {
  templatesNotice.value = ''
  try {
    await $fetch(`/api/signatures/${signature.id}`, { method: 'DELETE' })
    templatesNotice.value = '签名已删除'
    await refreshSignatures()
  } catch (error) {
    templatesNotice.value = getErrorMessage(error)
  }
}

async function createTemplate() {
  templatesNotice.value = ''
  try {
    await $fetch('/api/templates', {
      method: 'POST',
      body: {
        name: templateForm.name,
        category: templateForm.category,
        subject: templateForm.subject,
        bodyText: templateForm.bodyText,
        bodyHtml: templateForm.bodyHtml,
      },
    })
    Object.assign(templateForm, { name: '', category: '', subject: '', bodyText: '', bodyHtml: '' })
    templatesNotice.value = '模板已保存'
    await refreshTemplates()
  } catch (error) {
    templatesNotice.value = getErrorMessage(error)
  }
}

async function deleteTemplate(template: MailTemplateItem) {
  templatesNotice.value = ''
  try {
    await $fetch(`/api/templates/${template.id}`, { method: 'DELETE' })
    templatesNotice.value = '模板已删除'
    await refreshTemplates()
  } catch (error) {
    templatesNotice.value = getErrorMessage(error)
  }
}

function resetSystemSettings() {
  Object.assign(systemForm, systemData.value.defaults)
}

function defaultSystemSettings(): SystemSettings {
  return {
    syncIntervalMs: 300_000,
    sessionTtlDays: 7,
    remoteImageDefaultPolicy: 'block',
    allowUserSend: true,
    allowAgentAutoExecute: false,
    maxBodyTextChars: 200_000,
    maxBodyHtmlChars: 500_000,
    largeAttachmentConfirmBytes: 10 * 1024 * 1024,
    maxAttachmentDownloadBytes: 100 * 1024 * 1024,
    orphanDraftAttachmentTtlDays: 7,
    oversizedAttachmentContentTtlDays: 30,
    agentRateLimitPerMinute: 60,
  }
}

function splitLabels(value: string) {
  return value.split(/[,，]/).map((item) => item.trim()).filter(Boolean)
}

function scopeLabel(scope: string) {
  return scope === 'shared' ? '共享' : '个人'
}

function attachmentSourceLabel(source: string) {
  if (source === 'incoming') return '收信'
  if (source === 'outgoing') return '发信'
  if (source === 'draft') return '草稿'
  return source || '未知'
}

function attachmentScanStatusLabel(status: string) {
  if (status === 'pending') return '待扫描'
  if (status === 'clean') return '已通过'
  if (status === 'infected') return '已拦截'
  if (status === 'skipped') return '已跳过'
  return status || '未知'
}

function attachmentScanVerdictLabel(verdict?: string | null) {
  if (verdict === 'external_scan_failed') return '外部扫描失败'
  if (verdict === 'content_unavailable') return '内容不可用'
  if (verdict === 'blocked_file_type') return '类型被拦截'
  if (verdict === 'eicar_test_signature') return '测试病毒特征'
  if (verdict === 'clamav_clean') return 'ClamAV 通过'
  if (verdict === 'clamav_infected') return 'ClamAV 拦截'
  if (verdict === 'local_policy_clean') return '本地策略通过'
  return verdict || '未知结论'
}

function attachmentScannerLabel(scanner: AttachmentSummaryResponse['scanner']) {
  if (scanner.provider === 'clamav') {
    if (scanner.reachable === true) return 'ClamAV 可连接'
    if (scanner.reachable === false) return 'ClamAV 不可连接'
    return 'ClamAV 未探测'
  }
  return '本地策略'
}

function attachmentScannerDetail(scanner: AttachmentSummaryResponse['scanner']) {
  const endpoint = scanner.host && scanner.port ? `${scanner.host}:${scanner.port}` : ''
  const policy = scanner.failClosed ? '失败时阻止' : '失败时跳过'
  return [endpoint, scanner.configured ? policy : '', scanner.detail].filter(Boolean).join(' / ')
}

function attachmentDownloadDetail(log: AttachmentSummaryResponse['recentDownloads'][number]) {
  const metadata = log.metadata ?? {}
  const filename = typeof metadata.filename === 'string' ? metadata.filename : '附件'
  const size = typeof metadata.size === 'number' ? formatAttachmentSize(metadata.size) : ''
  return [filename, size].filter(Boolean).join(' / ')
}

function getErrorMessage(error: unknown) {
  if (error && typeof error === 'object' && 'data' in error) {
    const data = (error as { data?: { statusMessage?: string, message?: string } }).data
    return data?.statusMessage || data?.message || '操作失败'
  }
  if (error instanceof Error) return error.message
  return '操作失败'
}

function normalizeSectionId(value: unknown): SectionId {
  const candidate = typeof value === 'string' ? value : ''
  const validSections: SectionId[] = [
    'accounts',
    'security',
    'reading',
    'health',
    'system',
    'contacts',
    'rules',
    'notifications',
    'templates',
    'users',
    'groups',
    'authorizations',
    'connect',
    'agents',
    'ai',
    'audit',
    'sessions',
    'retry',
    'data',
    'deployment',
  ]
  return validSections.includes(candidate as SectionId) ? candidate as SectionId : 'accounts'
}
function goBackToMailbox() {
  if (typeof window !== 'undefined') {
    const historyBack = typeof window.history.state?.back === 'string' ? window.history.state.back : ''
    if (historyBack && historyBack.startsWith('/') && !historyBack.startsWith('/settings')) {
      router.back()
      return
    }
  }
  void router.push({ name: 'mailbox' })
}
</script>

<template>
  <div :class="props.embedded ? 'flex h-full min-h-0 flex-col bg-[var(--koi-sheet)] text-foreground' : 'flex min-h-dvh flex-col bg-[var(--koi-sheet)] text-foreground md:h-dvh md:overflow-hidden'">
    <!-- Dedicated Top Header Bar (Zero overlap with content buttons) -->
    <header class="flex h-[54px] shrink-0 items-center justify-between gap-3 border-b border-border/70 bg-[var(--koi-canvas-elevated)] px-4 md:px-5">
      <div class="flex min-w-0 flex-1 items-center gap-3 md:gap-4">
        <button
          v-if="!props.embedded"
          type="button"
          class="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]"
          aria-label="返回邮件"
          @click="goBackToMailbox"
        >
          <ArrowLeft class="size-4" />
        </button>
        <h1 class="shrink-0 text-[14.5px] font-semibold tracking-tight text-foreground">偏好设置</h1>

        <div class="relative flex w-44 max-w-full items-center sm:w-64">
          <Search class="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
          <input
            v-model="prefsSearch"
            type="text"
            class="h-8 w-full rounded-[9px] border border-border/70 bg-[var(--koi-sheet)] pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground focus:border-foreground/30 focus:outline-none"
            placeholder="搜索设置项..."
          >
          <button
            v-if="prefsSearch"
            type="button"
            class="absolute right-2 inline-flex size-4 items-center justify-center text-muted-foreground hover:text-foreground"
            aria-label="清空搜索"
            @click="prefsSearch = ''"
          >
            <X class="size-3" />
          </button>
        </div>
      </div>

      <button
        v-if="props.embedded"
        type="button"
        class="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]"
        title="关闭 (Esc)"
        aria-label="关闭设置"
        @click="emit('close')"
      >
        <X class="size-4" />
      </button>
    </header>

    <!-- Body Split: Grouped Sidebar + Scrollable Content -->
    <div class="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
      <aside class="flex w-full shrink-0 gap-1.5 overflow-x-auto border-b border-border/70 bg-[var(--koi-canvas-elevated)] px-3 py-2.5 md:w-[214px] md:flex-col md:gap-4 md:overflow-y-auto md:overflow-x-hidden md:border-b-0 md:border-r md:px-3 md:py-4">
        <div
          v-for="group in sectionGroups"
          :key="group.group"
          class="flex shrink-0 items-center gap-1 md:block"
        >
          <div class="hidden px-2.5 pb-1.5 text-[11px] font-medium text-muted-foreground md:block">
            {{ group.group }}
          </div>
          <button
            v-for="section in group.items"
            :key="section.id"
            class="flex h-8 shrink-0 items-center gap-2 rounded-[9px] px-2.5 text-left text-[12.5px] transition-all md:mb-0.5 md:w-full"
            :class="activeSection === section.id && !prefsSearch ? 'koi-row-selected font-medium text-foreground' : 'text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]'"
            :aria-current="activeSection === section.id ? 'page' : undefined"
            type="button"
            @click="selectPrefsSection(section.id)"
          >
            <component :is="section.icon" class="size-3.5 shrink-0 opacity-80" />
            <span class="truncate">{{ section.label }}</span>
          </button>
        </div>
      </aside>

      <main ref="settingsContent" class="min-w-0 flex-1 overflow-y-auto">
        <div class="mx-auto flex w-full max-w-[780px] flex-col gap-5 px-5 py-6 md:px-9 md:py-7">
          <!-- Search Results View -->
          <template v-if="prefsSearch.trim()">
            <div>
              <h2 class="text-[18px] font-semibold tracking-tight">搜索结果</h2>
              <p class="mt-1 text-xs text-muted-foreground">匹配 “{{ prefsSearch.trim() }}” 的设置项（{{ filteredSections.length }}）</p>
            </div>
            <div v-if="filteredSections.length" class="koi-inset-group overflow-hidden rounded-[13px]">
              <button
                v-for="section in filteredSections"
                :key="section.id"
                type="button"
                class="flex w-full items-center justify-between gap-3 border-b border-border/60 px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-black/[0.035] dark:hover:bg-white/[0.045]"
                @click="selectPrefsSection(section.id)"
              >
                <div class="flex min-w-0 items-center gap-3">
                  <component :is="section.icon" class="size-4 shrink-0 text-muted-foreground" />
                  <div class="min-w-0">
                    <div class="truncate text-[13px] font-medium text-foreground">{{ section.label }}</div>
                    <div class="truncate text-xs text-muted-foreground">{{ section.group }} · {{ section.description }}</div>
                  </div>
                </div>
                <ChevronRight class="size-4 shrink-0 text-muted-foreground/60" />
              </button>
            </div>
            <div v-else class="py-10 text-center text-xs text-muted-foreground">
              没有找到匹配的设置项
            </div>
          </template>

          <template v-else>
            <header v-if="activeSection !== 'accounts' && !(activeSection === 'contacts' && showCreateContact) && !isChildSubview" class="flex items-center justify-between gap-3">
              <div class="min-w-0">
                <h2 class="truncate text-[18px] font-semibold tracking-tight">{{ activeSectionMeta.label }}</h2>
                <p class="mt-0.5 truncate text-xs text-muted-foreground">{{ activeSectionMeta.description }}</p>
              </div>
            </header>

            <!-- Accounts Section: macOS Sequoia Inset List + Drill-Down Detail -->
            <section v-if="activeSection === 'accounts'" class="grid gap-5">
              <!-- 1. Accounts Overview List -->
              <template v-if="accountViewMode === 'list'">
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <div class="min-w-0">
                    <h2 class="text-[18px] font-semibold tracking-tight">邮箱账号</h2>
                    <p class="mt-0.5 text-xs text-muted-foreground">点击任意邮箱查看连接参数、同步状态与诊断信息</p>
                  </div>
                  <button
                    type="button"
                    class="inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
                    @click="openAddAccount"
                  >
                    <Plus class="size-3.5" />
                    添加邮箱
                  </button>
                </div>

                <div v-if="accounts.length" class="koi-inset-group overflow-hidden rounded-[13px]">
                  <button
                    v-for="account in accounts"
                    :key="account.id"
                    type="button"
                    class="flex w-full items-center justify-between gap-3 border-b border-border/60 px-4 py-3.5 text-left transition-colors last:border-b-0 hover:bg-black/[0.035] dark:hover:bg-white/[0.045]"
                    @click="openAccountDetail(account.id, hasAccountIssue(account) ? 'diagnostics' : 'config')"
                  >
                    <div class="flex min-w-0 items-center gap-3">
                      <div class="relative flex size-9 shrink-0 items-center justify-center rounded-[10px] border border-border/70 bg-[var(--koi-sheet)] shadow-xs">
                        <ProviderIcon :provider-key="detectAccountProvider(account).key" size="md" />
                        <span
                          class="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-[var(--koi-sheet)]"
                          :style="{ backgroundColor: resolveAccountColor(account) }"
                        />
                      </div>
                      <div class="min-w-0">
                        <div class="truncate text-[13.5px] font-medium text-foreground">
                          {{ getAccountSidebarLabel(account) }}
                        </div>
                        <div class="mt-0.5 truncate text-xs text-muted-foreground">
                          <span v-if="account.alias?.trim()">{{ account.email }} · </span>
                          {{ detectAccountProvider(account).label }}
                          <span v-if="account.isAgentDedicated"> · Agent 专属</span>
                        </div>
                        <div
                          v-if="hasAccountIssue(account)"
                          class="mt-1 flex items-center gap-1 truncate text-[11.5px] text-amber-700 dark:text-amber-300"
                        >
                          <AlertTriangle class="size-3 shrink-0" />
                          <span class="truncate">{{ getAccountErrorSummary(account) }}</span>
                        </div>
                      </div>
                    </div>

                    <div class="flex shrink-0 items-center gap-2.5">
                      <span class="hidden items-center gap-1.5 text-xs sm:inline-flex" :class="hasAccountIssue(account) ? 'font-medium text-amber-700 dark:text-amber-300' : 'text-muted-foreground'">
                        <span
                          class="size-1.5 rounded-full"
                          :class="hasAccountIssue(account) ? 'bg-amber-500' : account.syncEnabled === false ? 'bg-zinc-400' : 'bg-emerald-500'"
                        />
                        {{ hasAccountIssue(account) ? '需检查' : account.idleEnabled ? '实时推送' : account.syncEnabled === false ? '已暂停' : '定时同步' }}
                      </span>
                      <ChevronRight class="size-4 text-muted-foreground/50" />
                    </div>
                  </button>
                </div>

                <div v-else class="koi-inset-group rounded-[13px] px-6 py-10 text-center">
                  <div class="text-sm font-medium text-foreground">还没有连接任何邮箱</div>
                  <p class="mt-1 text-xs text-muted-foreground">支持 Gmail / Outlook OAuth 或自定义 IMAP/SMTP 接入</p>
                  <button
                    type="button"
                    class="mt-4 inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground"
                    @click="openAddAccount"
                  >
                    <Plus class="size-3.5" />
                    连接第一个邮箱
                  </button>
                </div>

                <p class="px-1 text-xs text-muted-foreground">
                  支持 QQ、网易 163/126、Gmail、Outlook、腾讯/阿里/网易企业邮及任意标准 IMAP / SMTP 邮箱服务。
                </p>
              </template>

              <!-- 2. Add / Connect New Account Drill-in -->
              <template v-else-if="accountViewMode === 'connect'">
                <div class="flex items-center justify-between">
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                    @click="accountViewMode = 'list'"
                  >
                    <ChevronLeft class="size-4" />
                    返回账号列表
                  </button>
                </div>

                <AccountConnectForm
                  v-model:selected-account-id="selectedAccountId"
                  v-model:show-account-form="showAccountForm"
                  v-model:new-account="newAccount"
                  :accounts="accounts"
                  :selected-account="selectedAccount"
                  :is-admin="isAdmin"
                  :is-creating-account="isCreatingAccount"
                  @create="createAccount"
                />
              </template>

              <!-- 3. Single Account Drill-Down Detail with Clean Sub-Tabs -->
              <template v-else>
                <div>
                  <button
                    type="button"
                    class="mb-2 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                    @click="accountViewMode = 'list'"
                  >
                    <ChevronLeft class="size-4" />
                    返回账号列表
                  </button>
                  <div class="flex items-center gap-2.5">
                    <ProviderIcon
                      v-if="selectedAccount"
                      :provider-key="detectAccountProvider(selectedAccount).key"
                      size="md"
                    />
                    <h2 class="truncate text-[18px] font-semibold tracking-tight">{{ selectedAccount?.alias?.trim() || selectedAccount?.email || '邮箱详情' }}</h2>
                  </div>
                  <p class="mt-0.5 text-xs text-muted-foreground">
                    <span v-if="selectedAccount?.alias?.trim()">{{ selectedAccount.email }} · </span>
                    {{ selectedAccount?.access?.canWrite === false ? '此邮箱为只读共享，可在收件箱查看邮件和附件。' : '管理外观、连接参数、同步策略与连接诊断' }}
                  </p>
                </div>

                <template v-if="selectedAccount?.access?.canWrite !== false">
                <div
                  v-if="selectedAccountGuide && accountDetailTab !== 'diagnostics'"
                  class="flex flex-wrap items-start justify-between gap-3 rounded-[13px] border border-amber-500/30 bg-amber-500/[0.08] p-3.5 text-xs"
                >
                  <div class="flex min-w-0 flex-1 items-start gap-2.5">
                    <AlertTriangle class="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <div class="min-w-0 space-y-1">
                      <div class="font-semibold text-amber-900 dark:text-amber-200">{{ selectedAccountGuide.title }}</div>
                      <div class="text-amber-900/85 dark:text-amber-100/85">{{ selectedAccountGuide.whatToCheck }}</div>
                    </div>
                  </div>
                  <div class="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      class="inline-flex h-7 items-center rounded-lg border border-amber-500/40 bg-[var(--koi-sheet)] px-2.5 text-[11.5px] font-medium text-amber-900 transition-colors hover:bg-amber-500/10 dark:text-amber-200"
                      @click="testSelectedAccount()"
                    >
                      测试 IMAP
                    </button>
                    <button
                      type="button"
                      class="inline-flex h-7 items-center rounded-lg bg-amber-600 px-2.5 text-[11.5px] font-medium text-white transition-opacity hover:opacity-90"
                      @click="accountDetailTab = 'diagnostics'"
                    >
                      查看排查步骤
                    </button>
                  </div>
                </div>

                <div class="flex items-end gap-5 border-b border-border/70">
                  <button
                    type="button"
                    class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
                    :class="accountDetailTab === 'config' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
                    @click="accountDetailTab = 'config'"
                  >
                    连接与基本配置
                  </button>
                  <button
                    type="button"
                    class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
                    :class="accountDetailTab === 'sync' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
                    @click="accountDetailTab = 'sync'"
                  >
                    同步与控制
                  </button>
                  <button
                    type="button"
                    class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
                    :class="accountDetailTab === 'diagnostics' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
                    @click="accountDetailTab = 'diagnostics'"
                  >
                    诊断信息
                  </button>
                </div>

                <AccountSettingsForm
                  v-if="accountDetailTab === 'config'"
                  v-model:account-settings="accountSettings"
                  :selected-account="selectedAccount"
                  :selected-account-id="selectedAccountId"
                  :is-saving-account-settings="isSavingAccountSettings"
                  :is-admin="isAdmin"
                  @save="saveAccountSettings"
                  @revoke-agent="revokeSelectedAccountAgentAuthorization"
                  @update-agent-dedicated="updateSelectedAccount"
                />

                <AccountSyncControls
                  v-else-if="accountDetailTab === 'sync'"
                  :selected-account="selectedAccount"
                  :selected-account-id="selectedAccountId"
                  :selected-watcher="selectedWatcher"
                  :is-testing-account="isTestingAccount"
                  :is-testing-smtp-account="isTestingSmtpAccount"
                  :is-syncing-account="isSyncingAccount"
                  :is-deleting-account="isDeletingAccount"
                  @refresh="refreshSettingsState"
                  @test-imap="testSelectedAccount"
                  @test-smtp="testSelectedSmtpAccount"
                  @sync="syncSelectedAccount"
                  @toggle-sync="updateSelectedAccount({ syncEnabled: !selectedAccount?.syncEnabled })"
                  @toggle-idle="updateSelectedAccount({ idleEnabled: !selectedAccount?.idleEnabled })"
                  @start-watcher="startSelectedWatcher"
                  @stop-watcher="stopSelectedWatcher"
                  @delete-account="deleteSelectedAccount"
                />

                <AccountDiagnostics
                  v-else
                  :selected-account="selectedAccount"
                  :diagnostics="diagnostics"
                  :diagnostics-issues="diagnosticsIssues"
                  :selected-watcher="selectedWatcher"
                  :is-testing-account="isTestingAccount"
                  :is-testing-smtp-account="isTestingSmtpAccount"
                  :is-syncing-account="isSyncingAccount"
                  @test-imap="testSelectedAccount"
                  @test-smtp="testSelectedSmtpAccount"
                  @sync="syncSelectedAccount"
                  @go-config="accountDetailTab = 'config'"
                />
                </template>
              </template>
            </section>

        <AccountSecurityPanel
          v-else-if="activeSection === 'security'"
          :user="authState?.user ?? null"
        />

        <ReadingPreferencesPanel
          v-else-if="activeSection === 'reading'"
        />

        <AccountHealthPanel
          v-else-if="activeSection === 'health'"
          :summary="healthSummary"
          :accounts="problemAccounts"
        />

        <section v-else-if="activeSection === 'system'" class="flex flex-col gap-5">
          <div v-if="systemPending" class="koi-inset-group rounded-[13px] p-8 text-center text-xs text-muted-foreground">
            正在加载系统设置...
          </div>
          <template v-else>
            <div class="flex flex-wrap items-end justify-between gap-3 border-b border-border/70">
              <div class="flex items-center gap-5">
                <button
                  type="button"
                  class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
                  :class="systemSubTab === 'general' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
                  @click="systemSubTab = 'general'"
                >
                  通用与权限
                </button>
                <button
                  type="button"
                  class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
                  :class="systemSubTab === 'mail' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
                  @click="systemSubTab = 'mail'"
                >
                  邮件与附件策略
                </button>
                <button
                  type="button"
                  class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
                  :class="systemSubTab === 'storage' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
                  @click="systemSubTab = 'storage'"
                >
                  存储与安全扫描
                </button>
              </div>
              <div v-if="systemSubTab !== 'storage'" class="mb-2 flex items-center gap-2">
                <button type="button" class="h-8 rounded-[9px] px-3 text-xs font-medium text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]" @click="resetSystemSettings">
                  恢复默认
                </button>
                <button type="button" class="inline-flex h-8 items-center rounded-[9px] bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90" @click="saveSystemSettings">
                  保存设置
                </button>
              </div>
            </div>

            <!-- System Tab 1: General & Permissions -->
            <template v-if="systemSubTab === 'general'">
              <div class="grid gap-2">
                <div class="px-1 text-xs font-medium text-muted-foreground">同步与会话</div>
                <div class="koi-inset-group divide-y divide-border/60 rounded-[13px]">
                  <div class="flex items-center justify-between gap-4 px-4 py-3.5">
                    <div>
                      <div class="text-[13px] font-medium text-foreground">后台同步间隔（分钟）</div>
                      <div class="text-xs text-muted-foreground">实时推送之外的全局兜底轮询频率</div>
                    </div>
                    <Input v-model.number="syncIntervalMinutes" type="number" min="1" max="1440" class="h-8 w-24 rounded-[9px] bg-[var(--koi-sheet)] text-right text-xs tabular-nums" />
                  </div>
                  <div class="flex items-center justify-between gap-4 px-4 py-3.5">
                    <div>
                      <div class="text-[13px] font-medium text-foreground">登录会话有效期（天）</div>
                      <div class="text-xs text-muted-foreground">超过设定天数后需重新验证登录</div>
                    </div>
                    <Input v-model.number="systemForm.sessionTtlDays" type="number" min="1" max="90" class="h-8 w-24 rounded-[9px] bg-[var(--koi-sheet)] text-right text-xs tabular-nums" />
                  </div>
                </div>
              </div>

              <div class="grid gap-2">
                <div class="px-1 text-xs font-medium text-muted-foreground">发信权限与 Agent 管控</div>
                <div class="koi-inset-group divide-y divide-border/60 rounded-[13px]">
                  <div class="flex items-center justify-between gap-4 px-4 py-3.5">
                    <div>
                      <div class="text-[13px] font-medium text-foreground">允许普通用户发信</div>
                      <div class="text-xs text-muted-foreground">关闭后，仅管理员可使用发信、草稿与发送重试能力</div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      :aria-checked="systemForm.allowUserSend"
                      class="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors"
                      :class="systemForm.allowUserSend ? 'bg-primary' : 'bg-black/15 dark:bg-white/20'"
                      @click="systemForm.allowUserSend = !systemForm.allowUserSend"
                    >
                      <span class="pointer-events-none mt-0.5 inline-block size-4 rounded-full bg-white shadow-sm transition-transform dark:bg-zinc-950" :class="systemForm.allowUserSend ? 'translate-x-[18px]' : 'translate-x-0.5'" />
                    </button>
                  </div>

                  <div class="flex items-center justify-between gap-4 px-4 py-3.5">
                    <div>
                      <div class="text-[13px] font-medium text-foreground">允许 Agent 自动执行写操作</div>
                      <div class="text-xs text-muted-foreground">关闭后，Agent 发信与回复将统一进入待确认审批队列</div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      :aria-checked="systemForm.allowAgentAutoExecute"
                      class="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors"
                      :class="systemForm.allowAgentAutoExecute ? 'bg-primary' : 'bg-black/15 dark:bg-white/20'"
                      @click="systemForm.allowAgentAutoExecute = !systemForm.allowAgentAutoExecute"
                    >
                      <span class="pointer-events-none mt-0.5 inline-block size-4 rounded-full bg-white shadow-sm transition-transform dark:bg-zinc-950" :class="systemForm.allowAgentAutoExecute ? 'translate-x-[18px]' : 'translate-x-0.5'" />
                    </button>
                  </div>

                  <div class="flex items-center justify-between gap-4 px-4 py-3.5">
                    <div>
                      <div class="text-[13px] font-medium text-foreground">Agent API 速率限制（次/分钟）</div>
                      <div class="text-xs text-muted-foreground">限制单个 Agent 凭证每分钟最大调用次数</div>
                    </div>
                    <Input v-model.number="systemForm.agentRateLimitPerMinute" type="number" min="1" max="600" class="h-8 w-24 rounded-[9px] bg-[var(--koi-sheet)] text-right text-xs tabular-nums" />
                  </div>
                </div>
              </div>
            </template>

            <!-- System Tab 2: Mail Content & Attachment Policy -->
            <template v-else-if="systemSubTab === 'mail'">
              <div class="koi-inset-group divide-y divide-border/60 rounded-[13px]">
                <div class="flex items-center justify-between gap-4 px-4 py-3.5">
                  <div>
                    <div class="text-[13px] font-medium text-foreground">远程图片默认策略</div>
                    <div class="text-xs text-muted-foreground">阻止外链追踪像素，或默认通过代理安全加载</div>
                  </div>
                  <select v-model="systemForm.remoteImageDefaultPolicy" class="h-8 rounded-[9px] border border-input bg-[var(--koi-sheet)] px-2.5 text-xs text-foreground">
                    <option value="block">默认阻止</option>
                    <option value="allow">通过代理加载</option>
                  </select>
                </div>

                <div class="flex items-center justify-between gap-4 px-4 py-3.5">
                  <div>
                    <div class="text-[13px] font-medium text-foreground">Agent 大附件确认阈值（MB）</div>
                    <div class="text-xs text-muted-foreground">超过此大小触发人工确认</div>
                  </div>
                  <Input v-model.number="largeAttachmentConfirmMb" type="number" min="1" max="100" class="h-8 w-24 rounded-[9px] bg-[var(--koi-sheet)] text-right text-xs tabular-nums" />
                </div>

                <div class="flex items-center justify-between gap-4 px-4 py-3.5">
                  <div>
                    <div class="text-[13px] font-medium text-foreground">单附件下载上限（MB）</div>
                    <div class="text-xs text-muted-foreground">超过上限的附件不提供在线下载</div>
                  </div>
                  <Input v-model.number="maxAttachmentDownloadMb" type="number" min="1" max="100" class="h-8 w-24 rounded-[9px] bg-[var(--koi-sheet)] text-right text-xs tabular-nums" />
                </div>

                <div class="flex items-center justify-between gap-4 px-4 py-3.5">
                  <div>
                    <div class="text-[13px] font-medium text-foreground">未绑定草稿附件保留（天）</div>
                    <div class="text-xs text-muted-foreground">0 表示不自动删除</div>
                  </div>
                  <Input v-model.number="systemForm.orphanDraftAttachmentTtlDays" type="number" min="0" max="3650" class="h-8 w-24 rounded-[9px] bg-[var(--koi-sheet)] text-right text-xs tabular-nums" />
                </div>

                <div class="flex items-center justify-between gap-4 px-4 py-3.5">
                  <div>
                    <div class="text-[13px] font-medium text-foreground">超限附件内容保留（天）</div>
                    <div class="text-xs text-muted-foreground">到期仅清空文件内容，保留元数据</div>
                  </div>
                  <Input v-model.number="systemForm.oversizedAttachmentContentTtlDays" type="number" min="0" max="3650" class="h-8 w-24 rounded-[9px] bg-[var(--koi-sheet)] text-right text-xs tabular-nums" />
                </div>

                <div class="flex items-center justify-between gap-4 px-4 py-3.5">
                  <div>
                    <div class="text-[13px] font-medium text-foreground">正文保存上限（纯文本 / HTML 字符）</div>
                    <div class="text-xs text-muted-foreground">防止超大邮件撑爆本地 SQLite 存储</div>
                  </div>
                  <div class="flex items-center gap-2">
                    <Input v-model.number="systemForm.maxBodyTextChars" type="number" min="10000" max="2000000" step="10000" class="h-8 w-24 rounded-[9px] bg-[var(--koi-sheet)] text-right text-xs tabular-nums" />
                    <span class="text-xs text-muted-foreground">/</span>
                    <Input v-model.number="systemForm.maxBodyHtmlChars" type="number" min="10000" max="5000000" step="10000" class="h-8 w-24 rounded-[9px] bg-[var(--koi-sheet)] text-right text-xs tabular-nums" />
                  </div>
                </div>
              </div>
            </template>

            <!-- System Tab 3: Storage, Cleanup & Scanner -->
            <template v-else>
              <div class="koi-inset-group divide-y divide-border/60 rounded-[13px]">
                <div class="grid grid-cols-2 divide-x divide-border/60 sm:grid-cols-4">
                  <div class="p-3.5">
                    <div class="text-[11px] text-muted-foreground">附件总数</div>
                    <div class="mt-1 text-lg font-semibold tabular-nums">{{ attachmentSummary.total }}</div>
                    <div class="text-[11px] text-muted-foreground">已存 {{ attachmentSummary.stored }} · PDF {{ attachmentSummary.pdf }}</div>
                  </div>
                  <div class="p-3.5">
                    <div class="text-[11px] text-muted-foreground">占用空间</div>
                    <div class="mt-1 text-lg font-semibold tabular-nums">{{ formatAttachmentSize(attachmentSummary.totalBytes) }}</div>
                    <div class="text-[11px] text-muted-foreground">不可用 {{ attachmentSummary.contentUnavailable }}</div>
                  </div>
                  <div class="p-3.5">
                    <div class="text-[11px] text-muted-foreground">安全扫描</div>
                    <div class="mt-1 text-sm font-semibold" :class="attachmentScanner.reachable === false ? 'text-amber-600 dark:text-amber-400' : 'text-foreground'">
                      {{ attachmentScannerLabel(attachmentScanner) }}
                    </div>
                    <div class="text-[11px] text-muted-foreground">拦截 {{ attachmentSummary.infected }} · 待扫 {{ attachmentSummary.pending }}</div>
                  </div>
                  <div class="p-3.5">
                    <div class="text-[11px] text-muted-foreground">下载审计</div>
                    <div class="mt-1 text-lg font-semibold tabular-nums">{{ attachmentSummary.downloadCount }}</div>
                    <div class="text-[11px] text-muted-foreground">近期 {{ attachmentSummaryData.recentDownloads.length }} 条</div>
                  </div>
                </div>

                <div v-if="attachmentSummaryData.bySource.length" class="flex flex-wrap gap-2 px-4 py-2 text-xs text-muted-foreground">
                  <span v-for="item in attachmentSummaryData.bySource" :key="item.source" class="rounded-lg bg-muted px-2 py-1">
                    {{ attachmentSourceLabel(item.source) }} · {{ item.count }} 个 · {{ formatAttachmentSize(item.bytes) }}
                  </span>
                </div>
                <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <span class="text-xs text-muted-foreground">清理过期孤儿草稿附件与超限旧附件</span>
                  <div class="flex flex-wrap items-center gap-2">
                    <button type="button" class="h-8 rounded-[9px] border border-border/80 bg-[var(--koi-sheet)] px-2.5 text-xs hover:bg-black/[0.035]" @click="refreshAttachmentSummary()">刷新</button>
                    <button type="button" class="h-8 rounded-[9px] border border-border/80 bg-[var(--koi-sheet)] px-2.5 text-xs hover:bg-black/[0.035]" @click="runAttachmentCleanup(true)">预览清理</button>
                    <button type="button" class="h-8 rounded-[9px] border border-border/80 bg-[var(--koi-sheet)] px-2.5 text-xs hover:bg-black/[0.035]" @click="exportAttachmentCleanupReport">导出报告</button>
                    <button type="button" class="h-8 rounded-[9px] bg-primary px-3 text-xs font-medium text-primary-foreground" @click="runAttachmentCleanup(false)">执行清理</button>
                  </div>
                </div>
              </div>

              <pre v-if="attachmentCleanupResult" class="max-h-48 overflow-auto rounded-xl bg-zinc-950 p-3.5 text-xs text-zinc-100">{{ JSON.stringify(attachmentCleanupResult, null, 2) }}</pre>

              <div class="grid gap-2">
                <div class="px-1 text-xs font-medium text-muted-foreground">手动重新扫描</div>
                <div class="koi-inset-group grid gap-3 rounded-[13px] p-4">
                  <div class="flex gap-2">
                    <Input v-model="attachmentRescanId" class="h-9 flex-1 rounded-[9px] bg-[var(--koi-sheet)] text-xs" placeholder="输入单个附件 ID 立即重扫" />
                    <button type="button" class="h-9 shrink-0 rounded-[9px] border border-border/80 bg-[var(--koi-sheet)] px-3 text-xs font-medium hover:bg-black/[0.035]" @click="rescanAttachmentById">
                      重扫单个
                    </button>
                  </div>
                  <div class="flex flex-wrap items-center gap-3 border-t border-border/60 pt-3 text-xs text-muted-foreground">
                    <label class="flex cursor-pointer items-center gap-1.5"><input v-model="attachmentRescanStatuses" value="pending" type="checkbox"> 待扫描</label>
                    <label class="flex cursor-pointer items-center gap-1.5"><input v-model="attachmentRescanStatuses" value="skipped" type="checkbox"> 跳过</label>
                    <label class="flex cursor-pointer items-center gap-1.5"><input v-model="attachmentRescanStatuses" value="infected" type="checkbox"> 已拦截</label>
                    <div class="ml-auto flex items-center gap-2">
                      <span>上限</span>
                      <Input v-model.number="attachmentRescanLimit" type="number" min="1" max="200" class="h-8 w-20 rounded-[9px] bg-[var(--koi-sheet)] text-xs" />
                      <button type="button" class="h-8 rounded-[9px] bg-primary px-3 text-xs font-medium text-primary-foreground" @click="rescanAttachmentsByStatus">
                        批量重扫
                      </button>
                    </div>
                  </div>
                  <pre v-if="attachmentRescanResult" class="max-h-48 overflow-auto rounded-xl bg-zinc-950 p-3 text-xs text-zinc-100">{{ JSON.stringify(attachmentRescanResult, null, 2) }}</pre>
                </div>
              </div>

              <div v-if="attachmentSummaryData.recentDownloads.length" class="grid gap-2">
                <div class="px-1 text-xs font-medium text-muted-foreground">最近附件下载记录</div>
                <div class="koi-inset-group divide-y divide-border/60 overflow-hidden rounded-[13px]">
                  <div
                    v-for="log in attachmentSummaryData.recentDownloads.slice(0, 5)"
                    :key="log.id"
                    class="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                  >
                    <div class="min-w-0">
                      <div class="truncate font-medium text-foreground">{{ attachmentDownloadDetail(log) }}</div>
                      <div class="truncate text-muted-foreground">{{ log.actorEmail || '未知用户' }} · {{ log.action }}</div>
                    </div>
                    <span class="shrink-0 rounded-full px-2 py-0.5 text-[10.5px]" :class="log.status === 'success' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/10 text-red-700 dark:text-red-300'">
                      {{ log.status === 'success' ? '成功' : '失败' }}
                    </span>
                  </div>
                </div>
              </div>
            </template>
          </template>
        </section>

        <!-- Contacts Section: Tabbed Inset List + Drill-in Create Form -->
        <section v-else-if="activeSection === 'contacts'" class="flex flex-col gap-5">
          <template v-if="showCreateContact">
            <div>
              <button type="button" class="mb-2 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground" @click="showCreateContact = false">
                <ChevronLeft class="size-4" />
                返回联系人列表
              </button>
              <h2 class="text-[18px] font-semibold tracking-tight">新增或更新联系人</h2>
            </div>

            <form class="flex flex-col gap-4" @submit.prevent="saveContact().then(() => { showCreateContact = false })">
              <div class="koi-inset-group grid gap-3.5 rounded-[13px] p-4">
                <div class="grid gap-3.5 sm:grid-cols-2">
                  <label class="grid gap-1.5">
                    <span class="text-xs font-medium text-foreground/85">邮箱地址</span>
                    <Input v-model="contactForm.email" type="email" class="h-9 rounded-[9px] bg-[var(--koi-sheet)] text-[13px]" placeholder="name@example.com" required />
                  </label>
                  <label class="grid gap-1.5">
                    <span class="text-xs font-medium text-foreground/85">姓名</span>
                    <Input v-model="contactForm.displayName" class="h-9 rounded-[9px] bg-[var(--koi-sheet)] text-[13px]" placeholder="联系人姓名" />
                  </label>
                </div>

                <div class="grid gap-3.5 sm:grid-cols-2">
                  <label class="grid gap-1.5">
                    <span class="text-xs font-medium text-foreground/85">公司 / 组织</span>
                    <Input v-model="contactForm.company" class="h-9 rounded-[9px] bg-[var(--koi-sheet)] text-[13px]" placeholder="可选" />
                  </label>
                  <label class="grid gap-1.5">
                    <span class="text-xs font-medium text-foreground/85">可见范围</span>
                    <select v-model="contactForm.scope" class="h-9 rounded-[9px] border border-input bg-[var(--koi-sheet)] px-2.5 text-[13px] text-foreground">
                      <option value="shared">共享联系人</option>
                      <option value="personal">管理员个人联系人</option>
                    </select>
                  </label>
                </div>

                <label class="grid gap-1.5">
                  <span class="text-xs font-medium text-foreground/85">标签</span>
                  <Input v-model="contactForm.labelsText" class="h-9 rounded-[9px] bg-[var(--koi-sheet)] text-[13px]" placeholder="多个标签用逗号分隔" />
                </label>

                <label class="grid gap-1.5">
                  <span class="text-xs font-medium text-foreground/85">备注</span>
                  <textarea v-model="contactForm.notes" class="min-h-20 rounded-[9px] border border-input bg-[var(--koi-sheet)] px-3 py-2 text-[13px] outline-none focus:border-foreground" placeholder="补充信息..." />
                </label>
              </div>

              <div class="flex justify-end gap-2">
                <button type="button" class="h-9 rounded-[9px] px-3.5 text-xs font-medium text-muted-foreground hover:bg-black/[0.045]" @click="showCreateContact = false">取消</button>
                <button type="submit" class="inline-flex h-9 items-center rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground">保存联系人</button>
              </div>
            </form>
          </template>

          <template v-else>
            <div class="flex flex-wrap items-end justify-between gap-3 border-b border-border/70">
              <div class="flex items-center gap-5">
                <button
                  type="button"
                  class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
                  :class="contactScopeFilter === 'shared' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
                  @click="contactScopeFilter = 'shared'"
                >
                  共享联系人
                </button>
                <button
                  type="button"
                  class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
                  :class="contactScopeFilter === 'personal' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
                  @click="contactScopeFilter = 'personal'"
                >
                  个人联系人
                </button>
                <button
                  type="button"
                  class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
                  :class="contactScopeFilter === 'all' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
                  @click="contactScopeFilter = 'all'"
                >
                  全部
                </button>
              </div>

              <div class="mb-2 flex items-center gap-2">
                <Input v-model="contactSearch" class="h-8 w-40 rounded-[9px] bg-[var(--koi-sheet-subtle)] text-xs" placeholder="搜索联系人..." />
                <button type="button" class="inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-primary px-3 text-xs font-medium text-primary-foreground" @click="showCreateContact = true">
                  <Plus class="size-3.5" />
                  新增联系人
                </button>
              </div>
            </div>

            <div v-if="contactsPending" class="koi-inset-group rounded-[13px] py-10 text-center text-xs text-muted-foreground">加载中...</div>
            <div v-else-if="!contacts.length" class="koi-inset-group rounded-[13px] px-6 py-12 text-center">
              <div class="text-sm font-medium text-foreground">暂无联系人</div>
              <p class="mt-1 text-xs text-muted-foreground">添加常用收件人，写信时支持自动补全</p>
              <button type="button" class="mt-4 inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground" @click="showCreateContact = true">
                <Plus class="size-3.5" />
                新增联系人
              </button>
            </div>
            <div v-else class="koi-inset-group divide-y divide-border/60 overflow-hidden rounded-[13px]">
              <div v-for="contact in contacts" :key="contact.id" class="flex items-center justify-between gap-3 px-4 py-3">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="text-[13.5px] font-medium text-foreground">{{ contact.displayName || contact.email }}</span>
                    <span class="rounded-full bg-black/[0.06] px-2 py-0.5 text-[10.5px] text-muted-foreground dark:bg-white/[0.08]">{{ scopeLabel(contact.scope) }}</span>
                    <span v-if="contact.source === 'history'" class="text-[11px] text-muted-foreground">历史导入</span>
                  </div>
                  <div class="mt-0.5 truncate text-xs text-muted-foreground">
                    {{ contact.email }}<span v-if="contact.company"> · {{ contact.company }}</span>
                  </div>
                </div>
                <button type="button" class="h-7 rounded-lg px-2.5 text-xs text-red-600 hover:bg-red-500/10" @click="deleteContact(contact)">删除</button>
              </div>
            </div>
          </template>
        </section>

        <RulesPanel
          v-else-if="activeSection === 'rules'"
          :form="ruleForm"
          :accounts="dedicatedAgentAccounts"
          :rules="rules"
          :executions="ruleExecutions"
          @create="createRule"
          @run="runRules"
          @delete="deleteRule"
          @subview-change="isChildSubview = $event"
        />

        <NotificationsPanel
          v-else-if="activeSection === 'notifications'"
          :form="notificationForm"
          :accounts="accounts"
          :rules="notificationRules"
          :logs="notificationLogs"
          @create="createNotificationRule"
          @request-permission="requestBrowserPermission"
          @delete="deleteNotificationRule"
          @subview-change="isChildSubview = $event"
        />

        <TemplatesPanel
          v-else-if="activeSection === 'templates'"
          :signature-form="signatureForm"
          :template-form="templateForm"
          :accounts="accounts"
          :signatures="signatures"
          :templates="templates"
          @create-signature="createSignature"
          @delete-signature="deleteSignature"
          @create-template="createTemplate"
          @delete-template="deleteTemplate"
          @subview-change="isChildSubview = $event"
        />

        <UserManagementPanel v-else-if="activeSection === 'users'" />
        <UserGroupsPanel v-else-if="activeSection === 'groups'" />
        <AuthorizationsPanel v-else-if="activeSection === 'authorizations'" />
        <ConnectSettingsPanel v-else-if="activeSection === 'connect'" />
        <AgentManagementPanel v-else-if="activeSection === 'agents'" />
        <AiSettingsPanel v-else-if="activeSection === 'ai'" />
        <AuditLogsPanel v-else-if="activeSection === 'audit'" />
        <SessionsPanel v-else-if="activeSection === 'sessions'" />
        <RetryJobsPanel v-else-if="activeSection === 'retry'" />
        <DataTransferPanel v-else-if="activeSection === 'data'" :is-admin="isAdmin" @imported="refreshAfterImport" />

            <section v-else class="koi-inset-group rounded-[13px] p-4">
              <h3 class="text-sm font-semibold">部署与备份</h3>
              <div class="mt-3 grid gap-3 text-sm text-muted-foreground">
                <p class="text-pretty">部署与备份内容已整理在 `BACKUP_AND_DEPLOYMENT.md`，覆盖 Docker、HTTPS、MAIL_SECRET、SQLite、OAuth、systemd、pm2 和生产文件监听。</p>
                <div class="rounded-lg border border-border/70 bg-[var(--koi-sheet)] p-3">
                  <div class="font-medium text-foreground">当前设置中心说明</div>
                  <div class="mt-1">该文档作为运维手册保留；设置中心只展示部署状态和关键要求，不再把用户带离当前页面。</div>
                </div>
              </div>
            </section>
          </template>
        </div>
      </main>
    </div>
  </div>
</template>
