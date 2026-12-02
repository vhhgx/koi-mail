<script setup lang="ts">
type AccountOption = {
  id: string
  email: string
  provider: string
  displayName?: string | null
}

type AgentPermission = {
  accountId: string
  canRead: boolean
  canWrite: boolean
  canSend: boolean
  canDelete: boolean
  canDownloadAttachments: boolean
  isDefaultSender?: boolean
  account?: AccountOption
}

type AgentApp = {
  id: string
  name: string
  description?: string | null
  status: string
  requireWriteConfirmation: boolean
  allowWriteWithoutConfirmation: boolean
  credentials: Array<{
    id: string
    name?: string | null
    type?: string | null
    deviceName?: string | null
    status: string
    expiresAt?: string | null
    lastUsedAt?: string | null
    lastUsedIp?: string | null
    createdAt: string
    revokedAt?: string | null
  }>
  permissions: AgentPermission[]
}

type AgentOperation = {
  id: string
  type: string
  status: string
  accountId?: string | null
  requestedAt: string
  expiresAt?: string | null
  summary: Record<string, unknown>
  agentApp: {
    id: string
    name: string
  }
}

type AgentAuditLog = {
  id: string
  actorType: string
  actorEmail?: string | null
  action: string
  targetType?: string | null
  accountId?: string | null
  status: string
  errorSummary?: string | null
  metadata?: Record<string, unknown>
  createdAt: string
}

const notice = ref('')
const generatedKey = ref('')
const auditAgentId = ref<string | null>(null)
const auditLogs = ref<AgentAuditLog[]>([])
const isLoadingAudit = ref(false)
const newAgent = ref({
  name: '',
  description: '',
  credentialName: '默认密钥',
  status: 'active',
  requireWriteConfirmation: true,
  allowWriteWithoutConfirmation: false,
  permissions: [] as AgentPermission[],
})

const { data: agentsData, pending, refresh } = useFetch<{ agents: AgentApp[] }>('/api/admin/agents', {
  default: () => ({ agents: [] }),
})
const { data: operationsData, refresh: refreshOperations } = useFetch<{ operations: AgentOperation[] }>('/api/admin/agent-operations', {
  default: () => ({ operations: [] }),
})
const { data: accountsData } = useFetch<{ accounts: AccountOption[] }>('/api/accounts', {
  default: () => ({ accounts: [] }),
})

const agents = computed(() => agentsData.value?.agents ?? [])
const operations = computed(() => operationsData.value?.operations ?? [])
const accounts = computed(() => accountsData.value?.accounts ?? [])

function summaryString(operation: AgentOperation, key: string) {
  const value = operation.summary?.[key]
  if (typeof value === 'string' && value.trim()) return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

function summaryNumber(operation: AgentOperation, key: string) {
  const value = operation.summary?.[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function summaryStringList(operation: AgentOperation, key: string) {
  const value = operation.summary?.[key]
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
  }
  return []
}

function summaryAttachments(operation: AgentOperation) {
  const value = operation.summary?.attachments
  if (!Array.isArray(value)) return []

  return value
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => ({
      filename: typeof item.filename === 'string' && item.filename.trim() ? item.filename : '附件',
      contentType: typeof item.contentType === 'string' && item.contentType.trim() ? item.contentType : 'application/octet-stream',
      size: typeof item.size === 'number' && Number.isFinite(item.size) ? item.size : 0,
    }))
}

function accountLabel(accountId?: string | null) {
  if (!accountId) return '-'
  const account = accounts.value.find((item) => item.id === accountId)
  return account?.email || accountId
}

function operationTypeLabel(type: string) {
  if (type === 'send_message') return '发信'
  if (type === 'reply_message') return '回复'
  if (type === 'download_attachment') return '下载附件'
  if (type === 'delete_message') return '删除邮件'
  if (type === 'batch_messages') return '批量修改'
  return type
}

function operationRiskClass(operation: AgentOperation) {
  if (operation.type === 'delete_message') return 'bg-red-500/10 text-red-700 dark:text-red-300'
  if (operation.type === 'send_message' || operation.type === 'reply_message' || operation.type === 'batch_messages') {
    return 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
  }
  return 'bg-sky-500/10 text-sky-700 dark:text-sky-300'
}

function permissionFor(target: { permissions: AgentPermission[] }, accountId: string) {
  let permission = target.permissions.find((item) => item.accountId === accountId)
  if (!permission) {
    permission = {
      accountId,
      canRead: false,
      canWrite: false,
      canSend: false,
      canDelete: false,
      canDownloadAttachments: false,
    }
    target.permissions.push(permission)
  }
  return permission
}

function enabledPermissions(permissions: AgentPermission[]) {
  return permissions
    .filter((item) => (
      item.canRead
      || item.canWrite
      || item.canSend
      || item.canDelete
      || item.canDownloadAttachments
    ))
    .map((item) => ({
      accountId: item.accountId,
      canRead: item.canRead,
      canWrite: item.canWrite,
      canSend: item.canSend,
      canDelete: item.canDelete,
      canDownloadAttachments: item.canDownloadAttachments,
      isDefaultSender: item.canSend && item.isDefaultSender === true,
    }))
}

function setDefaultSender(target: { permissions: AgentPermission[] }, accountId: string) {
  target.permissions = target.permissions.map((permission) => ({
    ...permission,
    isDefaultSender: permission.accountId === accountId,
  }))
}

async function createAgent() {
  notice.value = ''
  generatedKey.value = ''
  if (!newAgent.value.name.trim()) {
    notice.value = '请输入 Agent 名称'
    return
  }
  try {
    const result = await $fetch<{ apiKey: string }>('/api/admin/agents', {
      method: 'POST',
      body: {
        ...newAgent.value,
        permissions: enabledPermissions(newAgent.value.permissions),
      },
    })
    generatedKey.value = result.apiKey
    notice.value = 'Agent 已创建，API key 只显示这一次'
    newAgent.value = {
      name: '',
      description: '',
      credentialName: '默认密钥',
      status: 'active',
      requireWriteConfirmation: true,
      allowWriteWithoutConfirmation: false,
      permissions: [],
    }
    await refresh()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

async function confirmOperation(operation: AgentOperation) {
  notice.value = ''
  try {
    await $fetch(`/api/admin/agent-operations/${operation.id}/confirm`, { method: 'POST' })
    notice.value = 'Agent 操作已确认执行'
    await refreshOperations()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

async function cancelOperation(operation: AgentOperation) {
  notice.value = ''
  try {
    await $fetch(`/api/admin/agent-operations/${operation.id}/cancel`, { method: 'POST' })
    notice.value = 'Agent 操作已取消'
    await refreshOperations()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

async function saveAgent(agent: AgentApp) {
  notice.value = ''
  try {
    await $fetch(`/api/admin/agents/${agent.id}`, {
      method: 'PATCH',
      body: {
        name: agent.name,
        description: agent.description,
        status: agent.status,
        requireWriteConfirmation: agent.requireWriteConfirmation,
        allowWriteWithoutConfirmation: agent.allowWriteWithoutConfirmation,
        permissions: enabledPermissions(agent.permissions),
      },
    })
    notice.value = 'Agent 已保存'
    await refresh()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

async function rotateKey(agent: AgentApp) {
  notice.value = ''
  generatedKey.value = ''
  try {
    const result = await $fetch<{ apiKey: string }>(`/api/admin/agents/${agent.id}/credentials`, {
      method: 'POST',
      body: { name: '轮换密钥' },
    })
    generatedKey.value = result.apiKey
    notice.value = '新 API key 已生成，只显示这一次'
    await refresh()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

async function revokeKey(agent: AgentApp, credentialId: string) {
  notice.value = ''
  try {
    await $fetch(`/api/admin/agents/${agent.id}/credentials/${credentialId}`, { method: 'DELETE' })
    notice.value = 'API key 已撤销'
    await refresh()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

async function loadAgentAudit(agent: AgentApp) {
  notice.value = ''
  auditAgentId.value = agent.id
  isLoadingAudit.value = true
  try {
    const result = await $fetch<{ logs: AgentAuditLog[] }>(`/api/admin/agents/${agent.id}/audit`, {
      query: { limit: 30 },
    })
    auditLogs.value = result.logs
  } catch (error) {
    notice.value = getErrorMessage(error)
  } finally {
    isLoadingAudit.value = false
  }
}

function formatDate(value?: string | null) {
  if (!value) return '-'
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '0KB'
  return value >= 1024 * 1024
    ? `${(value / 1024 / 1024).toFixed(value >= 10 * 1024 * 1024 ? 0 : 1)}MB`
    : `${Math.max(1, Math.round(value / 1024))}KB`
}

function credentialTypeLabel(type?: string | null) {
  if (type === 'cli_device') return 'CLI 设备'
  if (type === 'mcp') return 'MCP'
  return 'API key'
}

function metadataPreview(metadata?: Record<string, unknown>) {
  if (!metadata || !Object.keys(metadata).length) return '-'
  const entries = Object.entries(metadata)
    .filter(([, value]) => value !== null && typeof value !== 'undefined' && value !== '')
    .slice(0, 4)
    .map(([key, value]) => `${key}=${formatMetadataValue(value)}`)
  return entries.length ? entries.join('；') : '-'
}

function formatMetadataValue(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(formatMetadataValue).join(',')}]`
  if (value && typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function getErrorMessage(error: unknown) {
  if (error && typeof error === 'object' && 'data' in error) {
    const data = (error as { data?: { statusMessage?: string, message?: string } }).data
    return data?.statusMessage || data?.message || '操作失败'
  }
  if (error instanceof Error) return error.message
  return '操作失败'
}
const agentSubTab = ref<'agents' | 'operations'>('agents')
const showCreateAgent = ref(false)
const expandedAgentId = ref<string | null>(null)
</script>

<template>
  <div class="flex flex-col gap-5">
    <div v-if="notice" class="rounded-xl border border-blue-500/20 bg-blue-500/10 px-3.5 py-2.5 text-xs text-blue-700 dark:text-blue-300">
      {{ notice }}
    </div>

    <section v-if="generatedKey" class="rounded-xl border border-amber-500/25 bg-amber-500/10 p-4">
      <div class="text-xs font-medium text-amber-800 dark:text-amber-200">请立即保存 API Key，关闭或刷新后无法再次查看：</div>
      <code class="mt-2 block overflow-x-auto rounded-lg bg-[var(--lumina-sheet)] p-3 font-mono text-xs text-foreground">{{ generatedKey }}</code>
    </section>

    <!-- Flush Underline Sub-Tabs -->
    <div class="flex flex-wrap items-end justify-between gap-3 border-b border-border/70">
      <div class="flex items-center gap-5">
        <button
          type="button"
          class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
          :class="agentSubTab === 'agents' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
          @click="agentSubTab = 'agents'"
        >
          已接入 Agent
          <span class="ml-1 tabular-nums text-muted-foreground">{{ agents.length }}</span>
        </button>
        <button
          type="button"
          class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
          :class="agentSubTab === 'operations' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
          @click="agentSubTab = 'operations'"
        >
          待确认操作
          <span class="ml-1 tabular-nums" :class="operations.length ? 'font-semibold text-amber-600 dark:text-amber-400' : 'text-muted-foreground'">{{ operations.length }}</span>
        </button>
      </div>

      <div class="mb-2 flex items-center gap-2">
        <button v-if="agentSubTab === 'operations'" type="button" class="h-8 rounded-[9px] border border-border/80 bg-[var(--lumina-sheet)] px-3 text-xs hover:bg-black/[0.035]" @click="refreshOperations()">
          刷新队列
        </button>
        <button
          v-else
          type="button"
          class="inline-flex h-8 items-center rounded-[9px] bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
          @click="showCreateAgent = !showCreateAgent"
        >
          {{ showCreateAgent ? '收起表单' : '+ 创建 Agent' }}
        </button>
      </div>
    </div>

    <!-- Tab 1: Pending Confirmations -->
    <template v-if="agentSubTab === 'operations'">
      <div v-if="!operations.length" class="lumina-inset-group rounded-[13px] py-12 text-center text-xs text-muted-foreground">
        暂无待确认的高风险 Agent 操作
      </div>
      <div v-else class="grid gap-3">
        <div v-for="operation in operations" :key="operation.id" class="lumina-inset-group grid gap-3 rounded-[13px] p-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-[13.5px] font-medium text-foreground">{{ operation.agentApp.name }}</span>
              <span class="rounded-full px-2 py-0.5 text-[10.5px]" :class="operationRiskClass(operation)">{{ operationTypeLabel(operation.type) }}</span>
              <span class="text-xs tabular-nums text-muted-foreground">{{ formatDate(operation.requestedAt) }}</span>
            </div>
            <div class="flex items-center gap-2">
              <button type="button" class="h-8 rounded-[9px] border border-border/80 bg-[var(--lumina-sheet)] px-3 text-xs hover:bg-black/[0.035]" @click="cancelOperation(operation)">取消</button>
              <button type="button" class="h-8 rounded-[9px] bg-primary px-3.5 text-xs font-medium text-primary-foreground" @click="confirmOperation(operation)">确认执行</button>
            </div>
          </div>

          <div class="grid gap-2 rounded-[10px] bg-[var(--lumina-sheet)] p-3 text-xs sm:grid-cols-2">
            <div class="truncate"><span class="text-muted-foreground">邮箱：</span>{{ accountLabel(operation.accountId) }}</div>
            <div class="truncate"><span class="text-muted-foreground">收件人：</span>{{ summaryString(operation, 'to') || '-' }}</div>
            <div class="truncate"><span class="text-muted-foreground">主题：</span>{{ summaryString(operation, 'subject') || summaryString(operation, 'sourceSubject') || '-' }}</div>
            <div><span class="text-muted-foreground">附件/数量：</span>{{ summaryNumber(operation, 'attachmentCount') || summaryNumber(operation, 'count') || summaryNumber(operation, 'requestedCount') || 0 }}</div>
          </div>

          <div v-if="summaryString(operation, 'bodyPreview')" class="line-clamp-3 whitespace-pre-wrap rounded-[10px] bg-[var(--lumina-sheet)] px-3 py-2 text-xs text-muted-foreground">
            {{ summaryString(operation, 'bodyPreview') }}
          </div>

          <div v-if="summaryStringList(operation, 'risks').length" class="rounded-[10px] border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            <div v-for="risk in summaryStringList(operation, 'risks')" :key="risk">· {{ risk }}</div>
          </div>
        </div>
      </div>
    </template>

    <!-- Tab 2: Agents List & Collapsible Create -->
    <template v-else>
      <section v-if="showCreateAgent" class="lumina-inset-group grid gap-4 rounded-[13px] p-4">
        <div class="text-xs font-semibold text-foreground">创建新 Agent 并生成 API Key</div>
        <div class="grid gap-3 sm:grid-cols-2">
          <Input v-model="newAgent.name" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-xs" placeholder="Agent 名称" />
          <Input v-model="newAgent.credentialName" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-xs" placeholder="密钥名称" />
          <Input v-model="newAgent.description" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-xs sm:col-span-2" placeholder="用途描述（可选）" />
        </div>

        <div class="flex flex-wrap gap-4 text-xs text-muted-foreground">
          <label class="flex cursor-pointer items-center gap-1.5"><input v-model="newAgent.requireWriteConfirmation" type="checkbox"> 写操作需要人工确认</label>
          <label class="flex cursor-pointer items-center gap-1.5"><input v-model="newAgent.allowWriteWithoutConfirmation" type="checkbox"> 允许免确认写操作</label>
        </div>

        <div v-if="accounts.length" class="divide-y divide-border/50 rounded-[10px] bg-[var(--lumina-sheet)]">
          <div v-for="account in accounts" :key="account.id" class="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs">
            <span class="truncate font-medium text-foreground">{{ account.email }}</span>
            <div class="flex flex-wrap items-center gap-3 text-muted-foreground">
              <label class="flex cursor-pointer items-center gap-1"><input v-model="permissionFor(newAgent, account.id).canRead" type="checkbox"> 读</label>
              <label class="flex cursor-pointer items-center gap-1"><input v-model="permissionFor(newAgent, account.id).canWrite" type="checkbox"> 改状态</label>
              <label class="flex cursor-pointer items-center gap-1"><input v-model="permissionFor(newAgent, account.id).canSend" type="checkbox"> 发信</label>
              <label class="flex cursor-pointer items-center gap-1" :class="!permissionFor(newAgent, account.id).canSend ? 'opacity-40' : ''">
                <input type="radio" name="newAgentDefaultSender" :checked="permissionFor(newAgent, account.id).canSend && permissionFor(newAgent, account.id).isDefaultSender === true" :disabled="!permissionFor(newAgent, account.id).canSend" @change="setDefaultSender(newAgent, account.id)">
                默认发件
              </label>
              <label class="flex cursor-pointer items-center gap-1"><input v-model="permissionFor(newAgent, account.id).canDelete" type="checkbox"> 删除</label>
              <label class="flex cursor-pointer items-center gap-1"><input v-model="permissionFor(newAgent, account.id).canDownloadAttachments" type="checkbox"> 附件</label>
            </div>
          </div>
        </div>

        <div class="flex justify-end gap-2">
          <button type="button" class="h-8 rounded-[9px] px-3 text-xs text-muted-foreground hover:bg-black/[0.045]" @click="showCreateAgent = false">取消</button>
          <button type="button" class="h-8 rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground" @click="createAgent().then(() => { showCreateAgent = false })">创建并生成 Key</button>
        </div>
      </section>

      <div v-if="pending" class="lumina-inset-group rounded-[13px] py-10 text-center text-xs text-muted-foreground">加载中...</div>
      <div v-else-if="!agents.length" class="lumina-inset-group rounded-[13px] px-6 py-12 text-center">
        <div class="text-sm font-medium text-foreground">还没有接入任何 Agent</div>
        <p class="mt-1 text-xs text-muted-foreground">创建 Agent 并生成 API Key，通过 CLI 或 MCP 安全读写邮箱</p>
      </div>
      <div v-else class="lumina-inset-group divide-y divide-border/60 overflow-hidden rounded-[13px]">
        <div v-for="agent in agents" :key="agent.id">
          <div class="flex items-center justify-between gap-3 px-4 py-3.5">
            <button type="button" class="min-w-0 flex-1 text-left" @click="expandedAgentId = expandedAgentId === agent.id ? null : agent.id">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-[13.5px] font-medium text-foreground">{{ agent.name }}</span>
                <span class="rounded-full px-2 py-0.5 text-[10.5px]" :class="agent.status === 'active' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'">
                  {{ agent.status === 'active' ? '已启用' : '已禁用' }}
                </span>
                <span class="text-xs text-muted-foreground">{{ agent.credentials.filter(c => c.status === 'active').length }} 个有效密钥</span>
              </div>
              <div class="mt-0.5 truncate text-xs text-muted-foreground">{{ agent.description || '无描述' }}</div>
            </button>
            <button type="button" class="h-7 rounded-lg px-2.5 text-xs text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]" @click="expandedAgentId = expandedAgentId === agent.id ? null : agent.id">
              {{ expandedAgentId === agent.id ? '收起' : '管理' }}
            </button>
          </div>

          <div v-if="expandedAgentId === agent.id" class="grid gap-4 border-t border-border/60 bg-[var(--lumina-sheet)] p-4">
            <div class="grid gap-3 sm:grid-cols-2">
              <Input v-model="agent.name" class="h-8 rounded-[9px] text-xs" />
              <Input v-model="agent.description" class="h-8 rounded-[9px] text-xs" placeholder="描述" />
            </div>

            <div class="flex flex-wrap gap-4 text-xs text-muted-foreground">
              <label class="flex cursor-pointer items-center gap-1.5"><input v-model="agent.requireWriteConfirmation" type="checkbox"> 写操作需要确认</label>
              <label class="flex cursor-pointer items-center gap-1.5"><input v-model="agent.allowWriteWithoutConfirmation" type="checkbox"> 允许免确认写操作</label>
            </div>

            <div class="divide-y divide-border/50 rounded-[10px] border border-border/60">
              <div v-for="account in accounts" :key="account.id" class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                <span class="truncate font-medium text-foreground">{{ account.email }}</span>
                <div class="flex flex-wrap items-center gap-2.5 text-muted-foreground">
                  <label class="flex cursor-pointer items-center gap-1"><input v-model="permissionFor(agent, account.id).canRead" type="checkbox"> 读</label>
                  <label class="flex cursor-pointer items-center gap-1"><input v-model="permissionFor(agent, account.id).canWrite" type="checkbox"> 改状态</label>
                  <label class="flex cursor-pointer items-center gap-1"><input v-model="permissionFor(agent, account.id).canSend" type="checkbox"> 发信</label>
                  <label class="flex cursor-pointer items-center gap-1" :class="!permissionFor(agent, account.id).canSend ? 'opacity-40' : ''">
                    <input type="radio" :name="`agentDefaultSender-${agent.id}`" :checked="permissionFor(agent, account.id).canSend && permissionFor(agent, account.id).isDefaultSender === true" :disabled="!permissionFor(agent, account.id).canSend" @change="setDefaultSender(agent, account.id)">
                    默认发件
                  </label>
                  <label class="flex cursor-pointer items-center gap-1"><input v-model="permissionFor(agent, account.id).canDelete" type="checkbox"> 删除</label>
                  <label class="flex cursor-pointer items-center gap-1"><input v-model="permissionFor(agent, account.id).canDownloadAttachments" type="checkbox"> 附件</label>
                </div>
              </div>
            </div>

            <!-- Credentials List -->
            <div class="grid gap-1.5">
              <div class="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>API 密钥与设备凭证</span>
                <button type="button" class="text-blue-600 hover:underline dark:text-blue-400" @click="rotateKey(agent)">+ 生成新 Key</button>
              </div>
              <div class="divide-y divide-border/50 rounded-[10px] border border-border/60">
                <div v-for="credential in agent.credentials" :key="credential.id" class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                  <div class="min-w-0">
                    <span class="font-medium text-foreground">{{ credential.name || credential.id }}</span>
                    <span class="ml-2 text-muted-foreground">{{ credentialTypeLabel(credential.type) }} · {{ credential.status === 'active' ? '有效' : '已撤销' }}</span>
                    <div class="text-[11px] text-muted-foreground">最近使用 {{ formatDate(credential.lastUsedAt) }} · IP {{ credential.lastUsedIp || '-' }}</div>
                  </div>
                  <button v-if="credential.status === 'active'" type="button" class="h-7 rounded-lg px-2 text-xs text-red-600 hover:bg-red-500/10" @click="revokeKey(agent, credential.id)">撤销</button>
                </div>
              </div>
            </div>

            <!-- Agent Audit -->
            <div class="grid gap-2">
              <div class="flex items-center justify-between text-xs">
                <span class="font-medium text-muted-foreground">近期审计日志</span>
                <button type="button" class="text-muted-foreground hover:text-foreground" @click="loadAgentAudit(agent)">
                  {{ auditAgentId === agent.id && isLoadingAudit ? '加载中...' : '查看 / 刷新' }}
                </button>
              </div>
              <div v-if="auditAgentId === agent.id && auditLogs.length" class="divide-y divide-border/50 rounded-[10px] border border-border/60">
                <div v-for="log in auditLogs.slice(0, 6)" :key="log.id" class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                  <span class="truncate"><strong class="font-mono text-foreground">{{ log.action }}</strong> · {{ log.status === 'success' ? '成功' : '失败' }}</span>
                  <span class="tabular-nums text-muted-foreground">{{ formatDate(log.createdAt) }}</span>
                </div>
              </div>
            </div>

            <div class="flex items-center justify-between border-t border-border/60 pt-3">
              <button type="button" class="h-8 rounded-[9px] border border-border/80 px-2.5 text-xs hover:bg-black/[0.035]" @click="agent.status = agent.status === 'active' ? 'disabled' : 'active'">
                {{ agent.status === 'active' ? '禁用 Agent' : '启用 Agent' }}
              </button>
              <button type="button" class="h-8 rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground" @click="saveAgent(agent)">保存更改</button>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
