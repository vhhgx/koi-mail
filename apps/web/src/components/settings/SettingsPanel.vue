<script setup lang="ts">
import {
  ArrowLeft,
  Bell,
  Bot,
  BookOpen,
  Contact,
  Download,
  FileText,
  HeartPulse,
  ListChecks,
  Paperclip,
  ScrollText,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-vue-next'
import { ref } from 'vue'
import type { Component } from 'vue'
import { formatAttachmentSize } from '~/composables/useMailFormatters'
import type {
  ContactItem,
  ContactsResponse,
  MailRuleExecutionsResponse,
  MailRuleItem,
  MailSignatureItem,
  MailTemplateItem,
  MailRulesResponse,
  NotificationLogItem,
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
  | 'health'
  | 'system'
  | 'contacts'
  | 'rules'
  | 'notifications'
  | 'templates'
  | 'users'
  | 'groups'
  | 'authorizations'
  | 'agents'
  | 'audit'
  | 'sessions'
  | 'retry'
  | 'deployment'

const props = withDefaults(defineProps<{
  embedded?: boolean
  initialAccountId?: string | null
}>(), {
  embedded: false,
  initialAccountId: null,
})

const emit = defineEmits<{
  close: []
}>()

const route = useRoute()
const router = useRouter()
const activeSection = ref<SectionId>(normalizeSectionId(route.query.section))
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
  isDefault: true,
})
const templateForm = reactive({
  name: '',
  category: '',
  subject: '',
  bodyText: '',
})

function setNotice(message: string) {
  operationNotice.value = message
}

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
} = await useAccounts({
  initialAccountId: props.initialAccountId ?? (typeof route.query.accountId === 'string' ? route.query.accountId : null),
  syncRouteQuery: !props.embedded,
  setNotice,
})
const dedicatedAgentAccounts = computed(() => accounts.value.filter((account) => account.isAgentDedicated))

const {
  selectedWatcher,
  diagnostics,
  diagnosticsIssues,
  refreshDiagnosticsState,
} = await useDiagnostics(selectedAccountId)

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

const { data: systemData, pending: systemPending, refresh: refreshSystemSettings } = await useFetch<{ settings: SystemSettings, defaults: SystemSettings }>('/api/admin/system-settings', {
  default: () => ({
    settings: defaultSystemSettings(),
    defaults: defaultSystemSettings(),
  }),
})
const systemForm = reactive<SystemSettings>({ ...systemData.value.settings })
const { data: attachmentSummaryData, refresh: refreshAttachmentSummary } = await useFetch<AttachmentSummaryResponse>('/api/admin/attachments/summary', {
  default: () => ({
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
  }),
})
const attachmentSummary = computed(() => attachmentSummaryData.value.summary)
const attachmentScanner = computed(() => attachmentSummaryData.value.scanner)

const { data: healthData } = await useFetch<{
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
}>('/api/admin/account-health', {
  default: () => ({
    summary: { total: 0, healthy: 0, warning: 0, blocked: 0, mailSecretConfigured: false },
    accounts: [],
  }),
})
const { data: contactsData, pending: contactsPending, refresh: refreshContacts } = await useFetch<ContactsResponse>('/api/admin/contacts', {
  query: computed(() => ({
    scope: contactScopeFilter.value,
    q: contactSearch.value || undefined,
    take: 100,
  })),
  watch: [contactScopeFilter, contactSearch],
  default: () => ({ contacts: [] }),
})
const { data: rulesData, refresh: refreshRules } = await useFetch<MailRulesResponse>('/api/rules', { default: () => ({ rules: [] }) })
const { data: executionsData, refresh: refreshExecutions } = await useFetch<MailRuleExecutionsResponse>('/api/rule-executions', {
  default: () => ({ executions: [] }),
})
const { data: notificationRulesData, refresh: refreshNotificationRules } = await useFetch<NotificationRulesResponse>('/api/notifications/rules', { default: () => ({ rules: [] }) })
const { data: notificationLogsData, refresh: refreshNotificationLogs } = await useFetch<NotificationLogsResponse>('/api/notifications/logs', { default: () => ({ logs: [] }) })
const { data: templatesData, refresh: refreshTemplates } = await useFetch<TemplatesResponse>('/api/templates', { default: () => ({ templates: [] }) })
const { data: signaturesData, refresh: refreshSignatures } = await useFetch<SignaturesResponse>('/api/signatures', { default: () => ({ signatures: [] }) })

watch(
  () => systemData.value.settings,
  (settings) => Object.assign(systemForm, settings),
  { deep: true },
)

const sections = [
  { id: 'accounts', label: '邮箱账号', description: '连接、参数、诊断、同步', icon: Settings },
  { id: 'health', label: '账号健康', description: 'IMAP、SMTP、队列状态', icon: HeartPulse },
  { id: 'system', label: '系统设置', description: '同步、安全、附件、Agent', icon: Settings },
  { id: 'contacts', label: '联系人', description: '个人与共享地址簿', icon: Contact },
  { id: 'rules', label: '标签与规则', description: '自动归档、星标、标签', icon: ListChecks },
  { id: 'notifications', label: '通知', description: '浏览器通知和 Webhook', icon: Bell },
  { id: 'templates', label: '模板与签名', description: '常用回复和默认签名', icon: BookOpen },
  { id: 'users', label: '用户管理', description: '用户、权限、共享邮箱', icon: Users },
  { id: 'groups', label: '用户组', description: '角色模板和继承权限', icon: ShieldCheck },
  { id: 'authorizations', label: '授权总览', description: '按用户或邮箱查看权限', icon: ShieldCheck },
  { id: 'agents', label: 'Agent 管理', description: 'API key、MCP、确认操作', icon: Bot },
  { id: 'audit', label: '审计日志', description: '关键操作追踪', icon: ScrollText },
  { id: 'sessions', label: '会话管理', description: '登录会话和强制下线', icon: Users },
  { id: 'retry', label: '重试任务', description: '同步和发信失败重试', icon: FileText },
  { id: 'deployment', label: '部署与备份', description: 'MAIL_SECRET、Docker、HTTPS', icon: FileText },
] satisfies Array<{ id: SectionId, label: string, description: string, icon: Component }>

watch(
  () => route.query.section,
  (section) => {
    const nextSection = normalizeSectionId(section)
    if (nextSection !== activeSection.value) {
      activeSection.value = nextSection
    }
  },
)

watch(activeSection, (section) => {
  if (props.embedded || route.query.section === section) return
  void router.replace({
    query: {
      ...route.query,
      section,
    },
  })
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

async function createAccount() {
  await createAccountBase()
  await refreshDiagnosticsState()
}

async function saveAccountSettings() {
  await saveAccountSettingsBase()
  await refreshDiagnosticsState()
}

async function updateSelectedAccount(payload: Parameters<typeof updateSelectedAccountBase>[0]) {
  await updateSelectedAccountBase(payload)
  await refreshDiagnosticsState()
}

async function deleteSelectedAccount() {
  await deleteSelectedAccountBase()
  await refreshDiagnosticsState()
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
      headers: { 'Content-Type': 'application/json' },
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
  try {
    await $fetch('/api/admin/contacts', {
      method: 'POST',
      body: {
        email: contactForm.email,
        displayName: contactForm.displayName,
        company: contactForm.company,
        notes: contactForm.notes,
        labels: splitLabels(contactForm.labelsText),
        scope: contactForm.scope,
      },
    })
    Object.assign(contactForm, {
      email: '',
      displayName: '',
      company: '',
      notes: '',
      labelsText: '',
      scope: 'shared',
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
        isDefault: signatureForm.isDefault,
      },
    })
    Object.assign(signatureForm, { name: '', accountId: '', contentText: '', isDefault: true })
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
      body: templateForm,
    })
    Object.assign(templateForm, { name: '', category: '', subject: '', bodyText: '' })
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
    maxAttachmentDownloadBytes: 50 * 1024 * 1024,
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

function accountLabel(accountId?: string | null) {
  if (!accountId) return '全部邮箱'
  return accounts.value.find((account) => account.id === accountId)?.email ?? '指定邮箱'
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

function ruleConditionText(rule: MailRuleItem) {
  return [
    rule.fromContains ? `发件人包含 ${rule.fromContains}` : '',
    rule.toContains ? `收件人包含 ${rule.toContains}` : '',
    rule.subjectContains ? `主题包含 ${rule.subjectContains}` : '',
    typeof rule.hasAttachment === 'boolean' ? (rule.hasAttachment ? '有附件' : '无附件') : '',
  ].filter(Boolean).join('；') || '无条件'
}

function ruleActionText(rule: MailRuleItem) {
  return [
    ...rule.addLabels.map((label) => `添加标签 ${label}`),
    rule.archive ? '归档' : '',
    rule.markRead ? '标记已读' : '',
    rule.flag ? '星标' : '',
    rule.assignToAgentAccountId ? `分派到 ${dedicatedAgentAccounts.value.find((account) => account.id === rule.assignToAgentAccountId)?.email ?? '专属 Agent 邮箱'}` : '',
  ].filter(Boolean).join('；') || '无动作'
}

function notificationConditionText(rule: NotificationRuleItem) {
  return [
    rule.accountId ? accountLabel(rule.accountId) : '',
    rule.fromContains ? `发件人包含 ${rule.fromContains}` : '',
    rule.subjectContains ? `主题包含 ${rule.subjectContains}` : '',
    rule.keyword ? `关键词 ${rule.keyword}` : '',
  ].filter(Boolean).join('；') || '全部新邮件'
}

function notificationChannelText(rule: NotificationRuleItem) {
  return [
    rule.browserEnabled ? '浏览器' : '',
    rule.webhookUrl ? 'Webhook' : '',
  ].filter(Boolean).join(' / ') || '未配置'
}

function notificationStatusLabel(log: NotificationLogItem) {
  if (log.status === 'sent') return '已发送'
  if (log.status === 'matched') return '已匹配'
  return '失败'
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
    'health',
    'system',
    'contacts',
    'rules',
    'notifications',
    'templates',
    'users',
    'groups',
    'authorizations',
    'agents',
    'audit',
    'sessions',
    'retry',
    'deployment',
  ]
  return validSections.includes(candidate as SectionId) ? candidate as SectionId : 'accounts'
}
</script>

<template>
  <div :class="props.embedded ? 'flex h-full min-h-0 bg-[#f4f5f8] text-foreground dark:bg-[#080808]' : 'flex min-h-dvh bg-slate-50 text-foreground dark:bg-[#080808]'">
    <aside class="flex w-[232px] shrink-0 flex-col border-r border-border/70 bg-zinc-950/5 p-3 dark:bg-white/5">
      <div class="mb-4 flex items-center justify-between gap-2 px-2">
        <div class="min-w-0">
          <h1 class="truncate text-base font-semibold">设置</h1>
          <p class="truncate text-xs text-muted-foreground">Lumina Mail</p>
        </div>
        <Button v-if="props.embedded" variant="ghost" size="icon" class="size-8 rounded-md" aria-label="关闭设置" @click="emit('close')">
          <X class="size-4" />
        </Button>
        <Button v-else as="a" href="/" variant="ghost" size="icon" class="size-8 rounded-md" aria-label="返回邮件">
          <ArrowLeft class="size-4" />
        </Button>
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto">
        <button
          v-for="section in sections"
          :key="section.id"
          class="mb-1 flex w-full items-center gap-3 rounded-md px-3 py-2 text-left transition-colors"
          :class="activeSection === section.id ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950' : 'text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-white/10'"
          type="button"
          @click="activeSection = section.id"
        >
          <component :is="section.icon" class="size-4 shrink-0" />
          <span class="min-w-0">
            <span class="block truncate text-sm font-medium">{{ section.label }}</span>
            <span class="block truncate text-[11px] opacity-70">{{ section.description }}</span>
          </span>
        </button>
      </div>
    </aside>

    <main class="min-w-0 flex-1 overflow-y-auto">
      <div class="mx-auto flex w-full max-w-6xl flex-col gap-4 px-6 py-5">
        <header class="flex items-center justify-between gap-3">
          <div class="min-w-0">
            <h2 class="truncate text-xl font-semibold">{{ activeSectionMeta.label }}</h2>
            <p class="truncate text-sm text-muted-foreground">{{ activeSectionMeta.description }}</p>
          </div>
        </header>

        <div v-if="operationNotice" class="rounded-lg border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-700 dark:text-indigo-300">
          {{ operationNotice }}
        </div>

        <section v-if="activeSection === 'accounts'" class="grid gap-4 lg:grid-cols-[320px_1fr]">
          <AccountConnectForm
            v-model:selected-account-id="selectedAccountId"
            v-model:show-account-form="showAccountForm"
            v-model:new-account="newAccount"
            :accounts="accounts"
            :selected-account="selectedAccount"
            :is-creating-account="isCreatingAccount"
            @create="createAccount"
          />

          <div class="grid gap-4 xl:grid-cols-2">
            <AccountSettingsForm
              v-model:account-settings="accountSettings"
              :selected-account="selectedAccount"
              :selected-account-id="selectedAccountId"
              :is-saving-account-settings="isSavingAccountSettings"
              @save="saveAccountSettings"
              @revoke-agent="revokeSelectedAccountAgentAuthorization"
              @update-agent-dedicated="updateSelectedAccount"
            />

            <AccountDiagnostics
              :diagnostics="diagnostics"
              :diagnostics-issues="diagnosticsIssues"
              :selected-watcher="selectedWatcher"
            />

            <AccountSyncControls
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
          </div>
        </section>

        <section v-else-if="activeSection === 'health'" class="grid gap-4">
          <div class="grid gap-3 sm:grid-cols-4">
            <div class="rounded-lg border border-border bg-background p-4">
              <div class="text-xs text-muted-foreground">账号总数</div>
              <div class="mt-2 text-2xl font-semibold tabular-nums">{{ healthSummary.total }}</div>
            </div>
            <div class="rounded-lg border border-border bg-background p-4">
              <div class="text-xs text-muted-foreground">健康</div>
              <div class="mt-2 text-2xl font-semibold text-emerald-600 tabular-nums">{{ healthSummary.healthy }}</div>
            </div>
            <div class="rounded-lg border border-border bg-background p-4">
              <div class="text-xs text-muted-foreground">需关注</div>
              <div class="mt-2 text-2xl font-semibold text-amber-600 tabular-nums">{{ healthSummary.warning }}</div>
            </div>
            <div class="rounded-lg border border-border bg-background p-4">
              <div class="text-xs text-muted-foreground">受阻</div>
              <div class="mt-2 text-2xl font-semibold text-red-600 tabular-nums">{{ healthSummary.blocked }}</div>
            </div>
          </div>
          <div class="rounded-lg border border-border bg-background p-4">
            <h3 class="text-sm font-semibold">需处理账号</h3>
            <div v-if="!problemAccounts.length" class="mt-4 text-sm text-muted-foreground">当前没有需处理账号。</div>
            <div v-for="account in problemAccounts" :key="account.id" class="mt-3 rounded-md border border-border/70 p-3">
              <div class="font-medium">{{ account.email }}</div>
              <div class="mt-1 text-xs text-muted-foreground">{{ account.issues.join('；') || '状态需关注' }}</div>
            </div>
          </div>
        </section>

        <section v-else-if="activeSection === 'system'" class="grid gap-4">
          <div v-if="systemNotice" class="rounded-lg border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-sm text-indigo-700 dark:text-indigo-300">
            {{ systemNotice }}
          </div>
          <div v-if="systemPending" class="rounded-lg border border-border bg-background p-6 text-sm text-muted-foreground">加载中...</div>
          <template v-else>
            <div class="rounded-lg border border-border bg-background p-4">
              <h3 class="text-sm font-semibold">同步与会话</h3>
              <div class="mt-4 grid gap-3 md:grid-cols-2">
                <label class="grid gap-1 text-sm">
                  <span class="text-muted-foreground">同步间隔（分钟）</span>
                  <Input v-model.number="syncIntervalMinutes" type="number" min="1" max="1440" class="h-10" />
                </label>
                <label class="grid gap-1 text-sm">
                  <span class="text-muted-foreground">会话有效期（天）</span>
                  <Input v-model.number="systemForm.sessionTtlDays" type="number" min="1" max="90" class="h-10" />
                </label>
              </div>
            </div>
            <div class="rounded-lg border border-border bg-background p-4">
              <h3 class="text-sm font-semibold">邮件内容与附件</h3>
              <div class="mt-4 grid gap-3 md:grid-cols-2">
                <label class="grid gap-1 text-sm">
                  <span class="text-muted-foreground">远程图片默认策略</span>
                  <select v-model="systemForm.remoteImageDefaultPolicy" class="h-10 rounded-md border border-input bg-background px-3 text-sm">
                    <option value="block">默认阻止</option>
                    <option value="allow">默认通过代理加载</option>
                  </select>
                </label>
                <label class="grid gap-1 text-sm">
                  <span class="text-muted-foreground">Agent 大附件确认阈值（MB）</span>
                  <Input v-model.number="largeAttachmentConfirmMb" type="number" min="1" max="100" class="h-10" />
                </label>
                <label class="grid gap-1 text-sm">
                  <span class="text-muted-foreground">附件下载上限（MB）</span>
                  <Input v-model.number="maxAttachmentDownloadMb" type="number" min="1" max="100" class="h-10" />
                </label>
                <label class="grid gap-1 text-sm">
                  <span class="text-muted-foreground">未绑定草稿附件保留（天）</span>
                  <Input v-model.number="systemForm.orphanDraftAttachmentTtlDays" type="number" min="0" max="3650" class="h-10" />
                  <span class="text-xs text-muted-foreground">0 表示不自动删除。</span>
                </label>
                <label class="grid gap-1 text-sm">
                  <span class="text-muted-foreground">超下载上限附件内容保留（天）</span>
                  <Input v-model.number="systemForm.oversizedAttachmentContentTtlDays" type="number" min="0" max="3650" class="h-10" />
                  <span class="text-xs text-muted-foreground">只清空内容，保留元数据。</span>
                </label>
                <label class="grid gap-1 text-sm">
                  <span class="text-muted-foreground">纯文本正文保存上限（字符）</span>
                  <Input v-model.number="systemForm.maxBodyTextChars" type="number" min="10000" max="2000000" step="10000" class="h-10" />
                </label>
                <label class="grid gap-1 text-sm">
                  <span class="text-muted-foreground">HTML 正文保存上限（字符）</span>
                  <Input v-model.number="systemForm.maxBodyHtmlChars" type="number" min="10000" max="5000000" step="10000" class="h-10" />
                </label>
              </div>
            </div>
            <div class="rounded-lg border border-border bg-background p-4">
              <h3 class="text-sm font-semibold">附件保留与清理</h3>
              <p class="mt-1 text-xs text-muted-foreground">清理过期未绑定草稿附件，并释放超过下载上限的旧收信附件内容。</p>
              <div class="mt-4 grid gap-3 md:grid-cols-5">
                <div class="rounded-lg border border-border/60 bg-slate-50 p-3 dark:bg-white/5">
                  <div class="flex items-center gap-2 text-xs text-muted-foreground">
                    <Paperclip class="size-3.5" />
                    附件总数
                  </div>
                  <div class="mt-2 text-xl font-semibold tabular-nums">{{ attachmentSummary.total }}</div>
                  <div class="mt-1 text-xs text-muted-foreground">已存内容 {{ attachmentSummary.stored }} 个</div>
                </div>
                <div class="rounded-lg border border-border/60 bg-slate-50 p-3 dark:bg-white/5">
                  <div class="text-xs text-muted-foreground">占用空间</div>
                  <div class="mt-2 text-xl font-semibold tabular-nums">{{ formatAttachmentSize(attachmentSummary.totalBytes) }}</div>
                  <div class="mt-1 text-xs text-muted-foreground">PDF {{ attachmentSummary.pdf }} 个</div>
                </div>
                <div class="rounded-lg border border-border/60 bg-slate-50 p-3 dark:bg-white/5">
                  <div class="text-xs text-muted-foreground">扫描风险</div>
                  <div class="mt-2 text-xl font-semibold tabular-nums">{{ attachmentSummary.infected }}</div>
                  <div class="mt-1 text-xs text-muted-foreground">跳过 {{ attachmentSummary.skipped }} / 待扫 {{ attachmentSummary.pending }}</div>
                </div>
                <div class="rounded-lg border border-border/60 bg-slate-50 p-3 dark:bg-white/5">
                  <div class="text-xs text-muted-foreground">ClamAV 状态</div>
                  <div class="mt-2 text-sm font-semibold" :class="attachmentScanner.reachable === false ? 'text-amber-700 dark:text-amber-300' : ''">
                    {{ attachmentScannerLabel(attachmentScanner) }}
                  </div>
                  <div class="mt-1 line-clamp-2 text-xs text-muted-foreground">{{ attachmentScannerDetail(attachmentScanner) }}</div>
                </div>
                <div class="rounded-lg border border-border/60 bg-slate-50 p-3 dark:bg-white/5">
                  <div class="flex items-center gap-2 text-xs text-muted-foreground">
                    <Download class="size-3.5" />
                    下载审计
                  </div>
                  <div class="mt-2 text-xl font-semibold tabular-nums">{{ attachmentSummary.downloadCount }}</div>
                  <div class="mt-1 text-xs text-muted-foreground">最近记录 {{ attachmentSummaryData.recentDownloads.length }} 条</div>
                </div>
              </div>
              <div v-if="attachmentSummaryData.bySource.length" class="mt-3 flex flex-wrap gap-2">
                <Badge
                  v-for="item in attachmentSummaryData.bySource"
                  :key="item.source"
                  variant="secondary"
                  class="rounded-md px-2 py-1 text-[11px]"
                >
                  {{ attachmentSourceLabel(item.source) }} {{ item.count }} 个 / {{ formatAttachmentSize(item.bytes) }}
                </Badge>
              </div>
              <div class="mt-3 grid gap-2 md:grid-cols-4">
                <div class="rounded-md border border-border/60 px-3 py-2 text-xs">
                  <div class="text-muted-foreground">未扫描记录</div>
                  <div class="mt-1 font-semibold tabular-nums">{{ attachmentSummary.unscanned }}</div>
                </div>
                <div class="rounded-md border border-border/60 px-3 py-2 text-xs">
                  <div class="text-muted-foreground">外部扫描失败</div>
                  <div class="mt-1 font-semibold tabular-nums">{{ attachmentSummary.failed }}</div>
                </div>
                <div class="rounded-md border border-border/60 px-3 py-2 text-xs">
                  <div class="text-muted-foreground">内容不可用</div>
                  <div class="mt-1 font-semibold tabular-nums">{{ attachmentSummary.contentUnavailable }}</div>
                </div>
                <div class="rounded-md border border-border/60 px-3 py-2 text-xs">
                  <div class="text-muted-foreground">扫描状态种类</div>
                  <div class="mt-1 font-semibold tabular-nums">{{ attachmentSummaryData.byScanStatus.length }}</div>
                </div>
              </div>
              <div v-if="attachmentSummaryData.byScanStatus.length || attachmentSummaryData.byScanVerdict.length" class="mt-3 flex flex-wrap gap-2">
                <Badge
                  v-for="item in attachmentSummaryData.byScanStatus"
                  :key="`status-${item.status}`"
                  variant="secondary"
                  class="rounded-md px-2 py-1 text-[11px]"
                >
                  {{ attachmentScanStatusLabel(item.status) }} {{ item.count }} 个
                </Badge>
                <Badge
                  v-for="item in attachmentSummaryData.byScanVerdict"
                  :key="`verdict-${item.verdict}`"
                  variant="outline"
                  class="rounded-md px-2 py-1 text-[11px]"
                >
                  {{ attachmentScanVerdictLabel(item.verdict) }} {{ item.count }} 个
                </Badge>
              </div>
              <div v-if="attachmentSummaryData.recentDownloads.length" class="mt-4 rounded-lg border border-border/60">
                <div class="border-b border-border/60 px-3 py-2 text-xs font-medium text-muted-foreground">最近附件下载</div>
                <div class="divide-y divide-border/60">
                  <div
                    v-for="log in attachmentSummaryData.recentDownloads.slice(0, 5)"
                    :key="log.id"
                    class="flex min-w-0 flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div class="min-w-0">
                      <div class="truncate font-medium">{{ attachmentDownloadDetail(log) }}</div>
                      <div class="mt-0.5 truncate text-muted-foreground">{{ log.actorEmail || '未知用户' }} · {{ log.action }}</div>
                    </div>
                    <Badge variant="secondary" class="rounded-md text-[10px]" :class="log.status === 'success' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/10 text-red-700 dark:text-red-300'">
                      {{ log.status === 'success' ? '成功' : '失败' }}
                    </Badge>
                  </div>
                </div>
              </div>
              <div class="mt-4 flex flex-wrap gap-2">
                <Button variant="outline" class="h-9 rounded-lg" @click="refreshAttachmentSummary()">刷新统计</Button>
                <Button variant="outline" class="h-9 rounded-lg" @click="runAttachmentCleanup(true)">预览清理</Button>
                <Button variant="outline" class="h-9 rounded-lg" @click="exportAttachmentCleanupReport">导出清理报告</Button>
                <Button class="h-9 rounded-lg" @click="runAttachmentCleanup(false)">执行清理</Button>
              </div>
              <pre v-if="attachmentCleanupResult" class="mt-3 max-h-56 overflow-auto rounded-md bg-slate-950 p-3 text-xs text-slate-100">{{ JSON.stringify(attachmentCleanupResult, null, 2) }}</pre>
              <div class="mt-4 grid gap-3 rounded-lg border border-border/60 p-3">
                <div>
                  <div class="text-xs font-medium text-muted-foreground">手动重新扫描</div>
                  <p class="mt-1 text-xs text-muted-foreground">单个附件可按 ID 立即重新扫描；批量重扫默认处理待扫描和跳过扫描附件。</p>
                </div>
                <div class="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto]">
                  <Input v-model="attachmentRescanId" class="h-9" placeholder="附件 ID" />
                  <Button variant="outline" class="h-9 rounded-lg" @click="rescanAttachmentById">重扫单个附件</Button>
                </div>
                <div class="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <label class="flex items-center gap-1.5"><input v-model="attachmentRescanStatuses" value="pending" type="checkbox"> 待扫描</label>
                  <label class="flex items-center gap-1.5"><input v-model="attachmentRescanStatuses" value="skipped" type="checkbox"> 跳过扫描</label>
                  <label class="flex items-center gap-1.5"><input v-model="attachmentRescanStatuses" value="infected" type="checkbox"> 已拦截</label>
                  <label class="ml-auto flex items-center gap-2">
                    <span>批量上限</span>
                    <Input v-model.number="attachmentRescanLimit" type="number" min="1" max="200" class="h-8 w-24" />
                  </label>
                  <Button class="h-9 rounded-lg" @click="rescanAttachmentsByStatus">批量重新扫描</Button>
                </div>
                <pre v-if="attachmentRescanResult" class="max-h-56 overflow-auto rounded-md bg-slate-950 p-3 text-xs text-slate-100">{{ JSON.stringify(attachmentRescanResult, null, 2) }}</pre>
              </div>
            </div>
            <div class="rounded-lg border border-border bg-background p-4">
              <h3 class="text-sm font-semibold">权限与 Agent</h3>
              <div class="mt-4 grid gap-3">
                <label class="flex items-center justify-between gap-3 rounded-md border border-border/60 p-3 text-sm">
                  <span>
                    <span class="block font-medium">允许普通用户发信</span>
                    <span class="text-xs text-muted-foreground">关闭后，只有管理员能使用发信、草稿和发送重试能力。</span>
                  </span>
                  <input v-model="systemForm.allowUserSend" type="checkbox">
                </label>
                <label class="flex items-center justify-between gap-3 rounded-md border border-border/60 p-3 text-sm">
                  <span>
                    <span class="block font-medium">允许 Agent 自动执行写操作</span>
                    <span class="text-xs text-muted-foreground">关闭后，即使 Agent 自身允许免确认，发信和回复仍会进入待确认操作。</span>
                  </span>
                  <input v-model="systemForm.allowAgentAutoExecute" type="checkbox">
                </label>
                <label class="grid gap-1 text-sm md:max-w-xs">
                  <span class="text-muted-foreground">Agent API 速率限制（每分钟）</span>
                  <Input v-model.number="systemForm.agentRateLimitPerMinute" type="number" min="1" max="600" class="h-10" />
                </label>
              </div>
            </div>
            <div class="flex justify-end gap-2">
              <Button variant="outline" class="h-10 rounded-lg" @click="resetSystemSettings">恢复默认值</Button>
              <Button class="h-10 rounded-lg" @click="saveSystemSettings">保存设置</Button>
            </div>
          </template>
        </section>

        <section v-else-if="activeSection === 'contacts'" class="grid gap-4 lg:grid-cols-[340px_1fr]">
          <form class="rounded-lg border border-border bg-background p-4" @submit.prevent="saveContact">
            <h3 class="text-sm font-semibold">新增或更新联系人</h3>
            <div v-if="contactsNotice" class="mt-3 rounded-md border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-700 dark:text-indigo-300">{{ contactsNotice }}</div>
            <div class="mt-4 grid gap-3">
              <Input v-model="contactForm.email" class="h-10" placeholder="邮箱地址" />
              <Input v-model="contactForm.displayName" class="h-10" placeholder="姓名" />
              <Input v-model="contactForm.company" class="h-10" placeholder="公司" />
              <Input v-model="contactForm.labelsText" class="h-10" placeholder="标签，用逗号分隔" />
              <textarea v-model="contactForm.notes" class="min-h-24 rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" placeholder="备注" />
              <select v-model="contactForm.scope" class="h-10 rounded-md border border-input bg-background px-3 text-sm">
                <option value="shared">共享联系人</option>
                <option value="personal">管理员个人联系人</option>
              </select>
              <Button class="h-10 rounded-lg" type="submit">保存联系人</Button>
            </div>
          </form>

          <div class="rounded-lg border border-border bg-background p-4">
            <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h3 class="text-sm font-semibold">联系人列表</h3>
              <div class="flex flex-wrap gap-2">
                <Input v-model="contactSearch" class="h-9 w-48 rounded-lg" placeholder="搜索联系人" />
                <select v-model="contactScopeFilter" class="h-9 rounded-lg border border-input bg-background px-3 text-sm">
                  <option value="shared">共享</option>
                  <option value="personal">个人</option>
                  <option value="all">全部</option>
                </select>
              </div>
            </div>
            <div v-if="contactsPending" class="py-10 text-center text-sm text-muted-foreground">加载中</div>
            <div v-else-if="!contacts.length" class="py-10 text-center text-sm text-muted-foreground">暂无联系人</div>
            <div v-else class="divide-y divide-border">
              <div v-for="contact in contacts" :key="contact.id" class="flex flex-wrap items-center justify-between gap-3 py-3">
                <div class="min-w-0">
                  <div class="flex min-w-0 flex-wrap items-center gap-2">
                    <span class="font-medium">{{ contact.displayName || contact.email }}</span>
                    <Badge variant="secondary" class="text-[10px]">{{ scopeLabel(contact.scope) }}</Badge>
                    <Badge v-if="contact.source === 'history'" variant="outline" class="text-[10px]">历史导入</Badge>
                  </div>
                  <div class="mt-1 truncate text-sm text-muted-foreground">{{ contact.email }}</div>
                  <div v-if="contact.company || contact.labels.length" class="mt-1 flex flex-wrap gap-1 text-xs text-muted-foreground">
                    <span v-if="contact.company">{{ contact.company }}</span>
                    <span v-for="label in contact.labels" :key="label" class="rounded-full bg-muted px-1.5 py-0.5">{{ label }}</span>
                  </div>
                </div>
                <Button variant="ghost" class="h-8 rounded-lg text-xs text-red-600 hover:text-red-700" @click="deleteContact(contact)">删除</Button>
              </div>
            </div>
          </div>
        </section>

        <section v-else-if="activeSection === 'rules'" class="grid gap-4 xl:grid-cols-[360px_1fr]">
          <form class="rounded-lg border border-border bg-background p-4" @submit.prevent="createRule">
            <div class="flex items-center justify-between gap-3">
              <h3 class="text-sm font-semibold">创建规则</h3>
              <Button variant="outline" class="h-8 rounded-lg text-xs" type="button" @click="runRules">手动运行</Button>
            </div>
            <div v-if="rulesNotice" class="mt-3 rounded-md border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-700 dark:text-indigo-300">{{ rulesNotice }}</div>
            <div class="mt-4 grid gap-3">
              <Input v-model="ruleForm.name" class="h-10" placeholder="规则名称" />
              <Input v-model="ruleForm.fromContains" class="h-10" placeholder="发件人包含" />
              <Input v-model="ruleForm.toContains" class="h-10" placeholder="收件人包含" />
              <Input v-model="ruleForm.subjectContains" class="h-10" placeholder="主题包含" />
              <select v-model="ruleForm.hasAttachment" class="h-10 rounded-md border border-input bg-background px-3 text-sm">
                <option value="any">附件不限</option>
                <option value="true">有附件</option>
                <option value="false">无附件</option>
              </select>
              <Input v-model="ruleForm.addLabelsText" class="h-10" placeholder="添加标签，用逗号分隔" />
              <div class="grid gap-2 text-sm text-muted-foreground">
                <label class="flex items-center gap-2"><input v-model="ruleForm.archive" type="checkbox">归档</label>
                <label class="flex items-center gap-2"><input v-model="ruleForm.markRead" type="checkbox">标记已读</label>
                <label class="flex items-center gap-2"><input v-model="ruleForm.flag" type="checkbox">星标</label>
              </div>
              <select v-model="ruleForm.assignToAgentAccountId" class="h-10 rounded-md border border-input bg-background px-3 text-sm">
                <option value="">不分派到专属 Agent 邮箱</option>
                <option
                  v-for="account in dedicatedAgentAccounts"
                  :key="account.id"
                  :value="account.id"
                >
                  分派到 {{ account.displayName || account.email }}
                </option>
              </select>
              <Button class="h-10 rounded-lg" type="submit">保存规则</Button>
            </div>
          </form>

          <div class="grid gap-4">
            <div class="rounded-lg border border-border bg-background p-4">
              <div class="mb-3 flex items-center justify-between gap-3">
                <h3 class="text-sm font-semibold">规则列表</h3>
                <Badge variant="secondary">{{ rules.length }}</Badge>
              </div>
              <div v-if="!rules.length" class="py-8 text-center text-sm text-muted-foreground">暂无规则</div>
              <div v-else class="divide-y divide-border">
                <div v-for="rule in rules" :key="rule.id" class="flex items-start justify-between gap-3 py-3">
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-medium">{{ rule.name }}</span>
                      <Badge variant="secondary" class="text-[10px]">{{ rule.status === 'active' ? '启用' : '停用' }}</Badge>
                      <Badge variant="outline" class="text-[10px]">执行 {{ rule.executionCount ?? 0 }}</Badge>
                    </div>
                    <div class="mt-1 text-xs text-muted-foreground">{{ ruleConditionText(rule) }}</div>
                    <div class="mt-1 text-xs text-muted-foreground">{{ ruleActionText(rule) }}</div>
                  </div>
                  <Button variant="ghost" class="h-8 rounded-lg text-xs text-red-600 hover:text-red-700" @click="deleteRule(rule)">删除</Button>
                </div>
              </div>
            </div>

            <div class="rounded-lg border border-border bg-background p-4">
              <div class="mb-3 flex items-center justify-between gap-3">
                <h3 class="text-sm font-semibold">执行日志</h3>
                <Badge variant="secondary">{{ ruleExecutions.length }}</Badge>
              </div>
              <div v-if="!ruleExecutions.length" class="py-8 text-center text-sm text-muted-foreground">暂无执行日志</div>
              <div v-else class="divide-y divide-border">
                <div v-for="execution in ruleExecutions" :key="execution.id" class="py-3">
                  <div class="flex flex-wrap items-center gap-2 text-sm">
                    <span class="font-medium">{{ execution.ruleName }}</span>
                    <span class="text-muted-foreground">{{ new Date(execution.matchedAt).toLocaleString('zh-CN') }}</span>
                  </div>
                  <div class="mt-1 truncate text-xs text-muted-foreground">{{ execution.emailFromAddress }} / {{ execution.emailSubject }}</div>
                  <div class="mt-1 flex flex-wrap gap-1">
                    <Badge v-for="action in execution.actions" :key="action" variant="secondary" class="text-[10px]">{{ action }}</Badge>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section v-else-if="activeSection === 'notifications'" class="grid gap-4 xl:grid-cols-[360px_1fr]">
          <form class="rounded-lg border border-border bg-background p-4" @submit.prevent="createNotificationRule">
            <div class="flex items-center justify-between gap-3">
              <h3 class="text-sm font-semibold">创建通知规则</h3>
              <Button variant="outline" class="h-8 rounded-lg text-xs" type="button" @click="requestBrowserPermission">允许通知</Button>
            </div>
            <div v-if="notificationsNotice" class="mt-3 rounded-md border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-700 dark:text-indigo-300">{{ notificationsNotice }}</div>
            <div class="mt-4 grid gap-3">
              <Input v-model="notificationForm.name" class="h-10" placeholder="规则名称" />
              <select v-model="notificationForm.accountId" class="h-10 rounded-md border border-input bg-background px-3 text-sm">
                <option value="">全部邮箱</option>
                <option v-for="account in accounts" :key="account.id" :value="account.id">{{ account.email }}</option>
              </select>
              <Input v-model="notificationForm.fromContains" class="h-10" placeholder="发件人包含" />
              <Input v-model="notificationForm.subjectContains" class="h-10" placeholder="主题包含" />
              <Input v-model="notificationForm.keyword" class="h-10" placeholder="主题或摘要关键词" />
              <Input v-model="notificationForm.webhookUrl" class="h-10" placeholder="Webhook URL" />
              <label class="flex items-center gap-2 text-sm text-muted-foreground">
                <input v-model="notificationForm.browserEnabled" type="checkbox">
                <span>浏览器通知</span>
              </label>
              <Button class="h-10 rounded-lg" type="submit">保存通知规则</Button>
            </div>
          </form>

          <div class="grid gap-4">
            <div class="rounded-lg border border-border bg-background p-4">
              <div class="mb-3 flex items-center justify-between gap-3">
                <h3 class="text-sm font-semibold">通知规则</h3>
                <Badge variant="secondary">{{ notificationRules.length }}</Badge>
              </div>
              <div v-if="!notificationRules.length" class="py-8 text-center text-sm text-muted-foreground">暂无通知规则</div>
              <div v-else class="divide-y divide-border">
                <div v-for="rule in notificationRules" :key="rule.id" class="flex items-start justify-between gap-3 py-3">
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-medium">{{ rule.name }}</span>
                      <Badge variant="secondary" class="text-[10px]">{{ rule.status === 'active' ? '启用' : '停用' }}</Badge>
                      <Badge variant="outline" class="text-[10px]">{{ notificationChannelText(rule) }}</Badge>
                    </div>
                    <div class="mt-1 text-xs text-muted-foreground">{{ notificationConditionText(rule) }}</div>
                    <div v-if="rule.webhookUrl" class="mt-1 truncate text-xs text-muted-foreground">{{ rule.webhookUrl }}</div>
                  </div>
                  <Button variant="ghost" class="h-8 rounded-lg text-xs text-red-600 hover:text-red-700" @click="deleteNotificationRule(rule)">删除</Button>
                </div>
              </div>
            </div>

            <div class="rounded-lg border border-border bg-background p-4">
              <div class="mb-3 flex items-center justify-between gap-3">
                <h3 class="text-sm font-semibold">通知日志</h3>
                <Badge variant="secondary">{{ notificationLogs.length }}</Badge>
              </div>
              <div v-if="!notificationLogs.length" class="py-8 text-center text-sm text-muted-foreground">暂无通知日志</div>
              <div v-else class="divide-y divide-border">
                <div v-for="log in notificationLogs" :key="log.id" class="py-3">
                  <div class="flex flex-wrap items-center gap-2 text-sm">
                    <span class="font-medium">{{ log.ruleName }}</span>
                    <Badge variant="secondary" class="text-[10px]">{{ log.channel }}</Badge>
                    <Badge variant="outline" class="text-[10px]">{{ notificationStatusLabel(log) }}</Badge>
                    <span class="text-muted-foreground">{{ new Date(log.createdAt).toLocaleString('zh-CN') }}</span>
                  </div>
                  <div class="mt-1 truncate text-xs text-muted-foreground">{{ log.emailFromAddress }} / {{ log.emailSubject }}</div>
                  <div v-if="log.errorSummary" class="mt-1 text-xs text-red-600 dark:text-red-300">{{ log.errorSummary }}</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section v-else-if="activeSection === 'templates'" class="grid gap-4 xl:grid-cols-2">
          <div v-if="templatesNotice" class="rounded-lg border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-sm text-indigo-700 dark:text-indigo-300 xl:col-span-2">{{ templatesNotice }}</div>
          <div class="rounded-lg border border-border bg-background p-4">
            <h3 class="mb-3 text-sm font-semibold">签名</h3>
            <form class="grid gap-3" @submit.prevent="createSignature">
              <Input v-model="signatureForm.name" class="h-10" placeholder="签名名称" />
              <select v-model="signatureForm.accountId" class="h-10 rounded-md border border-input bg-background px-3 text-sm">
                <option value="">全局默认</option>
                <option v-for="account in accounts" :key="account.id" :value="account.id">{{ account.email }}</option>
              </select>
              <textarea v-model="signatureForm.contentText" class="min-h-28 rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" placeholder="签名内容" />
              <label class="flex items-center gap-2 text-sm text-muted-foreground">
                <input v-model="signatureForm.isDefault" type="checkbox">
                <span>设为默认签名</span>
              </label>
              <Button class="h-10 rounded-lg" type="submit">保存签名</Button>
            </form>
            <div class="mt-4 divide-y divide-border">
              <div v-if="!signatures.length" class="py-8 text-center text-sm text-muted-foreground">暂无签名</div>
              <div v-for="signature in signatures" :key="signature.id" class="flex items-start justify-between gap-3 py-3">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-medium">{{ signature.name }}</span>
                    <Badge v-if="signature.isDefault" variant="secondary" class="text-[10px]">默认</Badge>
                  </div>
                  <div class="mt-1 text-xs text-muted-foreground">{{ accountLabel(signature.accountId) }}</div>
                  <pre class="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">{{ signature.contentText }}</pre>
                </div>
                <Button variant="ghost" class="h-8 rounded-lg text-xs text-red-600 hover:text-red-700" @click="deleteSignature(signature)">删除</Button>
              </div>
            </div>
          </div>

          <div class="rounded-lg border border-border bg-background p-4">
            <h3 class="mb-3 text-sm font-semibold">常用模板</h3>
            <form class="grid gap-3" @submit.prevent="createTemplate">
              <Input v-model="templateForm.name" class="h-10" placeholder="模板名称" />
              <Input v-model="templateForm.category" class="h-10" placeholder="分类" />
              <Input v-model="templateForm.subject" class="h-10" placeholder="默认主题" />
              <textarea v-model="templateForm.bodyText" class="min-h-28 rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" placeholder="模板正文" />
              <Button class="h-10 rounded-lg" type="submit">保存模板</Button>
            </form>
            <div class="mt-4 divide-y divide-border">
              <div v-if="!templates.length" class="py-8 text-center text-sm text-muted-foreground">暂无模板</div>
              <div v-for="template in templates" :key="template.id" class="flex items-start justify-between gap-3 py-3">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-medium">{{ template.name }}</span>
                    <Badge v-if="template.category" variant="secondary" class="text-[10px]">{{ template.category }}</Badge>
                  </div>
                  <div v-if="template.subject" class="mt-1 text-xs text-muted-foreground">{{ template.subject }}</div>
                  <pre class="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">{{ template.bodyText }}</pre>
                </div>
                <Button variant="ghost" class="h-8 rounded-lg text-xs text-red-600 hover:text-red-700" @click="deleteTemplate(template)">删除</Button>
              </div>
            </div>
          </div>
        </section>

        <UserManagementPanel v-else-if="activeSection === 'users'" />
        <UserGroupsPanel v-else-if="activeSection === 'groups'" />
        <AuthorizationsPanel v-else-if="activeSection === 'authorizations'" />
        <AgentManagementPanel v-else-if="activeSection === 'agents'" />
        <AuditLogsPanel v-else-if="activeSection === 'audit'" />
        <SessionsPanel v-else-if="activeSection === 'sessions'" />
        <RetryJobsPanel v-else-if="activeSection === 'retry'" />

        <section v-else class="rounded-lg border border-border bg-background p-4">
          <h3 class="text-sm font-semibold">部署与备份</h3>
          <div class="mt-3 grid gap-3 text-sm text-muted-foreground">
            <p class="text-pretty">部署与备份内容已整理在 `BACKUP_AND_DEPLOYMENT.md`，覆盖 Docker、HTTPS、MAIL_SECRET、SQLite、OAuth、systemd、pm2 和生产文件监听。</p>
            <div class="rounded-md border border-border/70 p-3">
              <div class="font-medium text-foreground">当前设置中心说明</div>
              <div class="mt-1">该文档作为运维手册保留；设置中心只展示部署状态和关键要求，不再把用户带离当前页面。</div>
            </div>
          </div>
        </section>
      </div>
    </main>
  </div>
</template>
