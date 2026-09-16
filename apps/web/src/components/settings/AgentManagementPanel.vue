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
</script>

<template>
  <div class="space-y-4">
    <div v-if="notice" class="rounded-lg border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-sm text-indigo-700 dark:text-indigo-300">
      {{ notice }}
    </div>

    <section v-if="generatedKey" class="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4">
      <div class="text-sm font-medium text-amber-800 dark:text-amber-200">请立即保存 API key，刷新后无法再次查看。</div>
      <code class="mt-2 block overflow-x-auto rounded-lg bg-white p-3 text-xs dark:bg-zinc-950">{{ generatedKey }}</code>
    </section>

    <section class="rounded-lg border border-border bg-background p-4">
      <div class="mb-3 flex items-center justify-between gap-3">
        <h3 class="text-sm font-semibold">待确认操作</h3>
        <Button variant="outline" class="h-8 rounded-lg" @click="refreshOperations()">刷新</Button>
      </div>
      <div v-if="!operations.length" class="text-sm text-muted-foreground">暂无待确认操作。</div>
      <div v-else class="grid gap-3">
        <div v-for="operation in operations" :key="operation.id" class="grid gap-3 rounded-lg border border-border/60 p-3 lg:grid-cols-[1fr_auto] lg:items-start">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2 text-sm">
              <span class="font-medium">{{ operation.agentApp.name }}</span>
              <span class="rounded-full px-2 py-1 text-xs" :class="operationRiskClass(operation)">{{ operationTypeLabel(operation.type) }}</span>
              <span class="text-xs text-muted-foreground">{{ formatDate(operation.requestedAt) }}</span>
            </div>

            <div class="mt-3 grid gap-2 text-xs text-muted-foreground md:grid-cols-2">
              <div class="rounded-md bg-slate-100/70 px-3 py-2 dark:bg-white/5">
                <span class="text-muted-foreground/80">邮箱</span>
                <div class="mt-1 truncate text-sm text-foreground">{{ accountLabel(operation.accountId) }}</div>
              </div>
              <div class="rounded-md bg-slate-100/70 px-3 py-2 dark:bg-white/5">
                <span class="text-muted-foreground/80">收件人</span>
                <div class="mt-1 truncate text-sm text-foreground">{{ summaryString(operation, 'to') || '-' }}</div>
              </div>
              <div class="rounded-md bg-slate-100/70 px-3 py-2 dark:bg-white/5">
                <span class="text-muted-foreground/80">主题</span>
                <div class="mt-1 truncate text-sm text-foreground">{{ summaryString(operation, 'subject') || summaryString(operation, 'sourceSubject') || '-' }}</div>
              </div>
              <div class="rounded-md bg-slate-100/70 px-3 py-2 dark:bg-white/5">
                <span class="text-muted-foreground/80">附件 / 数量</span>
                <div class="mt-1 text-sm text-foreground">
                  {{ summaryNumber(operation, 'attachmentCount') || summaryNumber(operation, 'count') || summaryNumber(operation, 'requestedCount') || 0 }}
                </div>
              </div>
            </div>

            <div v-if="summaryString(operation, 'bodyPreview')" class="mt-2 rounded-md border border-border/60 px-3 py-2">
              <div class="text-xs text-muted-foreground">正文摘要</div>
              <div class="mt-1 line-clamp-3 whitespace-pre-wrap text-sm">{{ summaryString(operation, 'bodyPreview') }}</div>
            </div>

            <div v-if="summaryAttachments(operation).length" class="mt-2 rounded-md border border-border/60 px-3 py-2">
              <div class="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>附件明细</span>
                <span>{{ formatBytes(summaryNumber(operation, 'attachmentTotalBytes')) }}</span>
              </div>
              <div class="mt-2 grid gap-2">
                <div
                  v-for="attachment in summaryAttachments(operation)"
                  :key="`${attachment.filename}-${attachment.size}`"
                  class="grid gap-1 rounded-md bg-slate-100/70 px-2.5 py-2 text-xs dark:bg-white/5 sm:grid-cols-[1fr_auto]"
                >
                  <div class="min-w-0">
                    <div class="truncate text-sm text-foreground">{{ attachment.filename }}</div>
                    <div class="truncate text-muted-foreground">{{ attachment.contentType }}</div>
                  </div>
                  <div class="text-muted-foreground sm:text-right">{{ formatBytes(attachment.size) }}</div>
                </div>
              </div>
            </div>

            <div v-if="summaryString(operation, 'filename') || summaryString(operation, 'action')" class="mt-2 grid gap-2 text-xs text-muted-foreground md:grid-cols-2">
              <div v-if="summaryString(operation, 'filename')" class="rounded-md border border-border/60 px-3 py-2">
                <span class="text-muted-foreground/80">附件</span>
                <div class="mt-1 truncate text-sm text-foreground">{{ summaryString(operation, 'filename') }}</div>
              </div>
              <div v-if="summaryString(operation, 'action')" class="rounded-md border border-border/60 px-3 py-2">
                <span class="text-muted-foreground/80">批量动作</span>
                <div class="mt-1 text-sm text-foreground">{{ summaryString(operation, 'action') }}</div>
              </div>
            </div>

            <div v-if="summaryStringList(operation, 'risks').length" class="mt-2 rounded-md border border-amber-500/20 bg-amber-500/5 px-3 py-2">
              <div class="text-xs font-medium text-amber-800 dark:text-amber-200">风险提示</div>
              <ul class="mt-1 grid gap-1 text-xs text-amber-800/90 dark:text-amber-100/90">
                <li v-for="risk in summaryStringList(operation, 'risks')" :key="risk">{{ risk }}</li>
              </ul>
            </div>
          </div>
          <div class="flex gap-2 lg:justify-end">
            <Button class="h-9 rounded-lg" @click="confirmOperation(operation)">确认执行</Button>
            <Button variant="outline" class="h-9 rounded-lg" @click="cancelOperation(operation)">取消</Button>
          </div>
        </div>
      </div>
    </section>

    <section class="rounded-lg border border-border bg-background p-4">
      <h3 class="mb-3 text-sm font-semibold">创建 Agent</h3>
      <div class="grid gap-3 md:grid-cols-2">
        <Input v-model="newAgent.name" class="h-10" placeholder="Agent 名称" />
        <Input v-model="newAgent.credentialName" class="h-10" placeholder="密钥名称" />
        <Input v-model="newAgent.description" class="h-10 md:col-span-2" placeholder="描述" />
        <label class="flex items-center gap-2 text-sm"><input v-model="newAgent.requireWriteConfirmation" type="checkbox"> 写操作需要确认</label>
        <label class="flex items-center gap-2 text-sm"><input v-model="newAgent.allowWriteWithoutConfirmation" type="checkbox"> 允许免确认写操作</label>
      </div>

      <div class="mt-4 grid gap-2">
        <div v-for="account in accounts" :key="account.id" class="grid gap-2 rounded-lg border border-border/60 p-3 lg:grid-cols-[1fr_repeat(6,auto)] lg:items-center">
          <div class="min-w-0">
            <div class="truncate text-sm font-medium">{{ account.email }}</div>
            <div class="text-xs text-muted-foreground">{{ account.provider }}</div>
          </div>
          <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(newAgent, account.id).canRead" type="checkbox"> 读</label>
          <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(newAgent, account.id).canWrite" type="checkbox"> 改状态</label>
          <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(newAgent, account.id).canSend" type="checkbox"> 发信</label>
          <label class="flex items-center gap-2 text-sm" :class="!permissionFor(newAgent, account.id).canSend ? 'opacity-50' : ''">
            <input
              type="radio"
              name="newAgentDefaultSender"
              :checked="permissionFor(newAgent, account.id).canSend && permissionFor(newAgent, account.id).isDefaultSender === true"
              :disabled="!permissionFor(newAgent, account.id).canSend"
              @change="setDefaultSender(newAgent, account.id)"
            >
            默认发件
          </label>
          <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(newAgent, account.id).canDelete" type="checkbox"> 删除</label>
          <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(newAgent, account.id).canDownloadAttachments" type="checkbox"> 附件</label>
        </div>
      </div>

      <Button class="mt-4 h-10 rounded-lg" @click="createAgent">创建并生成 API key</Button>
    </section>

    <section class="space-y-3">
      <div v-if="pending" class="rounded-lg border border-border bg-background p-6 text-sm text-muted-foreground">加载中...</div>
      <div v-for="agent in agents" :key="agent.id" class="rounded-lg border border-border bg-background p-4">
        <div class="grid gap-3 lg:grid-cols-[1fr_1fr_auto_auto_auto] lg:items-center">
          <Input v-model="agent.name" class="h-10" />
          <Input v-model="agent.description" class="h-10" placeholder="描述" />
          <Button type="button" variant="outline" class="h-10 rounded-lg" @click="agent.status = agent.status === 'active' ? 'disabled' : 'active'">{{ agent.status === 'active' ? '启用' : '禁用' }}</Button>
          <Button class="h-10 rounded-lg" @click="saveAgent(agent)">保存</Button>
          <Button variant="outline" class="h-10 rounded-lg" @click="rotateKey(agent)">生成新 key</Button>
        </div>

        <div class="mt-3 flex flex-wrap gap-4 text-sm">
          <label class="flex items-center gap-2"><input v-model="agent.requireWriteConfirmation" type="checkbox"> 写操作需要确认</label>
          <label class="flex items-center gap-2"><input v-model="agent.allowWriteWithoutConfirmation" type="checkbox"> 允许免确认写操作</label>
        </div>

        <div class="mt-4 grid gap-2">
          <div v-for="account in accounts" :key="account.id" class="grid gap-2 rounded-lg border border-border/60 p-3 lg:grid-cols-[1fr_repeat(6,auto)] lg:items-center">
            <div class="min-w-0">
              <div class="truncate text-sm font-medium">{{ account.email }}</div>
              <div class="text-xs text-muted-foreground">{{ account.provider }}</div>
            </div>
            <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(agent, account.id).canRead" type="checkbox"> 读</label>
            <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(agent, account.id).canWrite" type="checkbox"> 改状态</label>
            <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(agent, account.id).canSend" type="checkbox"> 发信</label>
            <label class="flex items-center gap-2 text-sm" :class="!permissionFor(agent, account.id).canSend ? 'opacity-50' : ''">
              <input
                type="radio"
                :name="`agentDefaultSender-${agent.id}`"
                :checked="permissionFor(agent, account.id).canSend && permissionFor(agent, account.id).isDefaultSender === true"
                :disabled="!permissionFor(agent, account.id).canSend"
                @change="setDefaultSender(agent, account.id)"
              >
              默认发件
            </label>
            <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(agent, account.id).canDelete" type="checkbox"> 删除</label>
            <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(agent, account.id).canDownloadAttachments" type="checkbox"> 附件</label>
          </div>
        </div>

        <div class="mt-4 overflow-x-auto rounded-lg border border-border/60">
          <table class="w-full min-w-[920px] text-left text-sm">
            <thead class="bg-slate-100/80 text-xs text-muted-foreground dark:bg-zinc-900">
              <tr>
                <th class="px-3 py-2 font-medium">密钥</th>
                <th class="px-3 py-2 font-medium">类型</th>
                <th class="px-3 py-2 font-medium">设备</th>
                <th class="px-3 py-2 font-medium">状态</th>
                <th class="px-3 py-2 font-medium">创建</th>
                <th class="px-3 py-2 font-medium">最近使用</th>
                <th class="px-3 py-2 font-medium">来源 IP</th>
                <th class="px-3 py-2 font-medium">撤销时间</th>
                <th class="px-3 py-2 font-medium"></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-border/60">
              <tr v-for="credential in agent.credentials" :key="credential.id">
                <td class="px-3 py-2">{{ credential.name || credential.id }}</td>
                <td class="px-3 py-2">{{ credentialTypeLabel(credential.type) }}</td>
                <td class="px-3 py-2 text-xs text-muted-foreground">{{ credential.deviceName || '-' }}</td>
                <td class="px-3 py-2">{{ credential.status === 'active' ? '有效' : '已撤销' }}</td>
                <td class="px-3 py-2 text-xs text-muted-foreground">{{ formatDate(credential.createdAt) }}</td>
                <td class="px-3 py-2 text-xs text-muted-foreground">{{ formatDate(credential.lastUsedAt) }}</td>
                <td class="px-3 py-2 text-xs text-muted-foreground">{{ credential.lastUsedIp || '-' }}</td>
                <td class="px-3 py-2 text-xs text-muted-foreground">{{ formatDate(credential.revokedAt) }}</td>
                <td class="px-3 py-2 text-right">
                  <Button v-if="credential.status === 'active'" variant="outline" class="h-8 rounded-lg" @click="revokeKey(agent, credential.id)">撤销</Button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="mt-4 rounded-lg border border-border/60 p-3">
          <div class="mb-3 flex items-center justify-between gap-3">
            <h4 class="text-sm font-semibold">Agent 审计日志</h4>
            <Button variant="outline" class="h-8 rounded-lg text-xs" @click="loadAgentAudit(agent)">
              {{ auditAgentId === agent.id && isLoadingAudit ? '加载中' : '查看审计' }}
            </Button>
          </div>
          <div v-if="auditAgentId !== agent.id" class="text-sm text-muted-foreground">点击查看该 Agent 的近期调用、授权和管理日志。</div>
          <div v-else-if="!auditLogs.length" class="text-sm text-muted-foreground">暂无审计日志。</div>
          <div v-else class="overflow-x-auto">
            <table class="w-full min-w-[720px] text-left text-xs">
              <thead class="text-muted-foreground">
                <tr>
                  <th class="py-2 pr-3 font-medium">时间</th>
                  <th class="py-2 pr-3 font-medium">状态</th>
                  <th class="py-2 pr-3 font-medium">操作</th>
                  <th class="py-2 pr-3 font-medium">操作者</th>
                  <th class="py-2 pr-3 font-medium">目标</th>
                  <th class="py-2 pr-3 font-medium">详情</th>
                  <th class="py-2 pr-3 font-medium">错误</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-border/60">
                <tr v-for="log in auditLogs" :key="log.id">
                  <td class="py-2 pr-3 text-muted-foreground">{{ formatDate(log.createdAt) }}</td>
                  <td class="py-2 pr-3">{{ log.status === 'success' ? '成功' : '失败' }}</td>
                  <td class="py-2 pr-3">{{ log.action }}</td>
                  <td class="py-2 pr-3">{{ log.actorEmail || log.actorType }}</td>
                  <td class="py-2 pr-3">{{ log.targetType || '-' }}</td>
                  <td class="max-w-[280px] truncate py-2 pr-3 text-muted-foreground">{{ metadataPreview(log.metadata) }}</td>
                  <td class="py-2 pr-3 text-muted-foreground">{{ log.errorSummary || '-' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
