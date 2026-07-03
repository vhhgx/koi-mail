<script setup lang="ts">
type AgentAuthAccount = {
  id: string
  email: string
  displayName?: string | null
  provider: string
  availablePermissions: {
    canRead: boolean
    canWrite: boolean
    canSend: boolean
    canDelete: boolean
    canDownloadAttachments: boolean
  }
  defaultPermissions: PermissionFlags
}

type PermissionFlags = {
  canRead: boolean
  canWrite: boolean
  canSend: boolean
  canDelete: boolean
  canDownloadAttachments: boolean
}

type DeviceAuthRequest = {
  requestedAgentName: string
  requestedDeviceName?: string | null
  requestedByIp?: string | null
  requestedUserAgent?: string | null
  expiresAt: string
  createdAt: string
}

const route = useRoute()
const userCode = computed(() => typeof route.query.userCode === 'string' ? route.query.userCode : '')
const status = ref('')
const request = ref<DeviceAuthRequest | null>(null)
const accounts = ref<AgentAuthAccount[]>([])
const selectedByAccountId = ref<Record<string, boolean>>({})
const permissionsByAccountId = ref<Record<string, PermissionFlags>>({})
const defaultSenderAccountId = ref('')
const agentName = ref('')
const errorMessage = ref('')
const successMessage = ref('')
const isLoading = ref(true)
const isSubmitting = ref(false)

const lowRiskPermissionOptions = [
  { key: 'canRead', label: '读邮件', description: '查看邮件列表、主题、发件人和正文内容。' },
] as const

const highRiskPermissionOptions = [
  { key: 'canDownloadAttachments', label: '下载附件', riskLabel: '附件内容', description: '允许 Agent 读取附件内容；较大附件仍会进入二次确认。' },
  { key: 'canSend', label: '发信 / 回复', riskLabel: '对外发送', description: '允许 Agent 使用该邮箱创建草稿、发信或回复；发信仍受确认策略约束。' },
  { key: 'canDelete', label: '删除邮件', riskLabel: '不可逆操作', description: '允许 Agent 请求删除邮件；删除默认进入待确认流程。' },
  { key: 'canWrite', label: '改状态 / 批量修改', riskLabel: '批量修改', description: '允许 Agent 修改已读、星标、归档等状态；批量修改默认进入待确认流程。' },
] as const

const selectedHighRiskGrants = computed(() => accounts.value.flatMap((account) => {
  if (!selectedByAccountId.value[account.id]) return []
  const permissions = permissionsByAccountId.value[account.id]
  if (!permissions) return []
  return highRiskPermissionOptions
    .filter((option) => permissions[option.key])
    .map((option) => ({
      accountId: account.id,
      email: account.email,
      label: option.label,
      riskLabel: option.riskLabel,
    }))
}))

onMounted(() => {
  void loadRequest()
})

async function loadRequest() {
  errorMessage.value = ''
  isLoading.value = true
  try {
    const response = await $fetch<{
      status: string
      request: DeviceAuthRequest
      accounts: AgentAuthAccount[]
    }>('/api/agent-auth/device/request', {
      query: { userCode: userCode.value },
    })

    status.value = response.status
    request.value = response.request
    agentName.value = response.request.requestedAgentName
    accounts.value = response.accounts
    selectedByAccountId.value = Object.fromEntries(response.accounts.map((account) => [account.id, true]))
    permissionsByAccountId.value = Object.fromEntries(response.accounts.map((account) => [
      account.id,
      { ...account.defaultPermissions },
    ]))
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isLoading.value = false
  }
}

async function approve() {
  errorMessage.value = ''
  successMessage.value = ''
  isSubmitting.value = true
  try {
    const mailboxPermissions = accounts.value
      .filter((account) => selectedByAccountId.value[account.id])
      .map((account) => ({
        accountId: account.id,
        ...permissionsByAccountId.value[account.id],
        isDefaultSender: defaultSenderAccountId.value === account.id,
      }))

    if (!mailboxPermissions.length) {
      errorMessage.value = '至少选择一个邮箱'
      return
    }
    const sendable = mailboxPermissions.filter((permission) => permission.canSend)
    if (sendable.length === 1 && !defaultSenderAccountId.value) {
      sendable[0].isDefaultSender = true
    }
    if (sendable.length > 1 && !defaultSenderAccountId.value) {
      errorMessage.value = '授权多个可发信邮箱时，请选择一个默认发件邮箱'
      return
    }

    await $fetch('/api/agent-auth/device/confirm', {
      method: 'POST',
      body: {
        userCode: userCode.value,
        agentName: agentName.value,
        mailboxPermissions,
      },
    })
    status.value = 'approved'
    successMessage.value = '授权已完成，可以回到 CLI 继续。'
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSubmitting.value = false
  }
}

async function deny() {
  errorMessage.value = ''
  successMessage.value = ''
  isSubmitting.value = true
  try {
    await $fetch('/api/agent-auth/device/cancel', {
      method: 'POST',
      body: { userCode: userCode.value },
    })
    status.value = 'denied'
    successMessage.value = '已拒绝本次授权请求。'
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSubmitting.value = false
  }
}

function toggleAccount(accountId: string, value: boolean) {
  selectedByAccountId.value = {
    ...selectedByAccountId.value,
    [accountId]: value,
  }
  if (!value && defaultSenderAccountId.value === accountId) {
    defaultSenderAccountId.value = ''
  }
}

function togglePermission(accountId: string, key: keyof PermissionFlags, value: boolean) {
  const current = permissionsByAccountId.value[accountId]
  permissionsByAccountId.value = {
    ...permissionsByAccountId.value,
    [accountId]: {
      ...current,
      [key]: value,
    },
  }
  if (key === 'canSend') {
    if (!value && defaultSenderAccountId.value === accountId) {
      defaultSenderAccountId.value = ''
    }
    if (value && !defaultSenderAccountId.value) {
      defaultSenderAccountId.value = accountId
    }
  }
}

function permissionDisabled(account: AgentAuthAccount, key: keyof PermissionFlags) {
  return !selectedByAccountId.value[account.id] || !account.availablePermissions[key]
}

function defaultSenderDisabled(account: AgentAuthAccount) {
  return !selectedByAccountId.value[account.id]
    || !account.availablePermissions.canSend
    || !permissionsByAccountId.value[account.id]?.canSend
}

function riskBadgeClass(riskLabel: string) {
  if (riskLabel === '不可逆操作') return 'bg-red-500/10 text-red-700 dark:text-red-300'
  if (riskLabel === '批量修改') return 'bg-orange-500/10 text-orange-700 dark:text-orange-300'
  if (riskLabel === '对外发送') return 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
  return 'bg-sky-500/10 text-sky-700 dark:text-sky-300'
}

function formatDate(value?: string) {
  if (!value) return '-'
  return new Intl.DateTimeFormat('zh-CN', {
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(new Date(value))
}
</script>

<template>
  <div class="min-h-dvh bg-slate-50 p-4 text-foreground dark:bg-[#080808] sm:p-6">
    <main class="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <section class="rounded-xl border border-border/70 bg-white p-5 shadow-sm dark:bg-zinc-950">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div class="min-w-0">
            <p class="text-sm text-muted-foreground">Lumina Mail Agent 授权</p>
            <h1 class="mt-1 text-2xl font-semibold text-balance">允许通用 Agent 使用已添加邮箱</h1>
            <p class="mt-2 max-w-2xl text-sm text-muted-foreground text-pretty">
              Agent 将使用你选择的邮箱收发和整理邮件，但不会获得邮箱密码、应用专用密码或 OAuth 凭据。所有操作都会经过 Lumina Mail 的权限检查和审计。
            </p>
          </div>
          <Badge class="shrink-0 rounded-md bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-zinc-200">
            {{ userCode || '无短码' }}
          </Badge>
        </div>
      </section>

      <section class="rounded-xl border border-border/70 bg-white p-5 shadow-sm dark:bg-zinc-950">
        <div v-if="isLoading" class="space-y-3">
          <div class="h-4 w-40 rounded bg-slate-100 dark:bg-white/10" />
          <div class="h-20 rounded bg-slate-100 dark:bg-white/10" />
        </div>

        <div v-else-if="errorMessage" class="rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          {{ errorMessage }}
        </div>

        <div v-else-if="status !== 'pending'" class="space-y-3">
          <h2 class="text-lg font-semibold">{{ status === 'approved' ? '授权已完成' : status === 'denied' ? '授权已拒绝' : '授权已过期' }}</h2>
          <p class="text-sm text-muted-foreground">{{ successMessage || '本次授权请求已经结束。' }}</p>
        </div>

        <div v-else class="space-y-5">
          <div class="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <div class="text-muted-foreground">Agent 名称</div>
              <Input v-model="agentName" class="mt-1 h-10" placeholder="Agent 名称" />
            </div>
            <div>
              <div class="text-muted-foreground">过期时间</div>
              <div class="mt-1 flex h-10 items-center rounded-lg border border-border px-3 tabular-nums">
                {{ formatDate(request?.expiresAt) }}
              </div>
            </div>
            <div>
              <div class="text-muted-foreground">设备</div>
              <div class="mt-1 truncate rounded-lg border border-border px-3 py-2">
                {{ request?.requestedDeviceName || '未命名 CLI 设备' }}
              </div>
            </div>
            <div>
              <div class="text-muted-foreground">来源</div>
              <div class="mt-1 truncate rounded-lg border border-border px-3 py-2">
                {{ request?.requestedByIp || '未知 IP' }}
              </div>
            </div>
            <div class="sm:col-span-2">
              <div class="text-muted-foreground">User-Agent</div>
              <div class="mt-1 truncate rounded-lg border border-border px-3 py-2">
                {{ request?.requestedUserAgent || '未知客户端' }}
              </div>
            </div>
          </div>

          <div class="space-y-3">
            <div>
              <h2 class="text-lg font-semibold">选择授权邮箱</h2>
              <p class="mt-1 text-sm text-muted-foreground text-pretty">
                默认只授予读取能力；发信、删除、批量修改和附件下载需要在高风险区域单独勾选。
              </p>
            </div>

            <div class="grid gap-2 text-sm md:grid-cols-3">
              <div class="rounded-lg border border-border/70 bg-slate-50 px-3 py-2 dark:bg-white/5">
                <div class="font-medium">受控 token</div>
                <div class="mt-1 text-xs text-muted-foreground">Agent 只拿到 Lumina Mail 颁发的 token。</div>
              </div>
              <div class="rounded-lg border border-border/70 bg-slate-50 px-3 py-2 dark:bg-white/5">
                <div class="font-medium">后端代执行</div>
                <div class="mt-1 text-xs text-muted-foreground">真实 IMAP、SMTP、OAuth 操作仍由 Lumina Mail 完成。</div>
              </div>
              <div class="rounded-lg border border-border/70 bg-slate-50 px-3 py-2 dark:bg-white/5">
                <div class="font-medium">高风险确认</div>
                <div class="mt-1 text-xs text-muted-foreground">发信、删除、批量修改和大附件下载会受确认策略约束。</div>
              </div>
            </div>

            <div v-if="!accounts.length" class="rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground">
              当前账号没有可授权邮箱。
            </div>

            <div v-for="account in accounts" :key="account.id" class="rounded-lg border border-border p-4">
              <label class="flex items-start gap-3">
                <input
                  class="mt-1 size-4 rounded border-border"
                  type="checkbox"
                  :checked="selectedByAccountId[account.id]"
                  @change="toggleAccount(account.id, ($event.target as HTMLInputElement).checked)"
                >
                <span class="min-w-0 flex-1">
                  <span class="block truncate font-medium">{{ account.displayName || account.email }}</span>
                  <span class="block truncate text-sm text-muted-foreground">{{ account.email }} · {{ account.provider }}</span>
                </span>
              </label>

              <div class="mt-4">
                <div class="text-xs font-medium text-muted-foreground">基础能力</div>
                <div class="mt-2 grid gap-2 sm:grid-cols-2">
                  <label
                    v-for="option in lowRiskPermissionOptions"
                    :key="option.key"
                    class="rounded-md border border-border px-3 py-2 text-sm"
                    :class="permissionDisabled(account, option.key) ? 'opacity-50' : ''"
                  >
                    <span class="flex items-center gap-2">
                      <input
                        class="size-4 rounded border-border"
                        type="checkbox"
                        :disabled="permissionDisabled(account, option.key)"
                        :checked="permissionsByAccountId[account.id]?.[option.key]"
                        @change="togglePermission(account.id, option.key, ($event.target as HTMLInputElement).checked)"
                      >
                      <span class="truncate font-medium">{{ option.label }}</span>
                    </span>
                    <span class="mt-1 block text-xs text-muted-foreground">{{ option.description }}</span>
                  </label>
                </div>
              </div>

              <div class="mt-4 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
                <div class="flex items-center justify-between gap-3">
                  <div>
                    <div class="text-xs font-semibold text-amber-800 dark:text-amber-200">需要明确确认的能力</div>
                    <div class="mt-1 text-xs text-muted-foreground">勾选后，Agent 才能请求执行这些更敏感的邮件操作。</div>
                  </div>
                </div>
                <div class="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-4">
                <label
                  v-for="option in highRiskPermissionOptions"
                  :key="option.key"
                  class="rounded-md border border-amber-500/20 bg-white/70 px-3 py-2 text-sm dark:bg-white/5"
                  :class="permissionDisabled(account, option.key) ? 'opacity-50' : ''"
                >
                  <span class="flex items-center gap-2">
                    <input
                      class="size-4 rounded border-border"
                      type="checkbox"
                      :disabled="permissionDisabled(account, option.key)"
                      :checked="permissionsByAccountId[account.id]?.[option.key]"
                      @change="togglePermission(account.id, option.key, ($event.target as HTMLInputElement).checked)"
                    >
                    <span class="truncate font-medium">{{ option.label }}</span>
                    <span class="rounded-md px-1.5 py-0.5 text-[10px]" :class="riskBadgeClass(option.riskLabel)">
                      {{ option.riskLabel }}
                    </span>
                  </span>
                  <span class="mt-1 block text-xs text-muted-foreground">{{ option.description }}</span>
                </label>
                </div>
              </div>

              <label
                class="mt-3 flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm"
                :class="defaultSenderDisabled(account) ? 'opacity-50' : ''"
              >
                <input
                  v-model="defaultSenderAccountId"
                  class="size-4 border-border"
                  type="radio"
                  name="defaultSender"
                  :value="account.id"
                  :disabled="defaultSenderDisabled(account)"
                >
                <span class="truncate">设为默认发件邮箱</span>
              </label>
            </div>
          </div>

          <div v-if="errorMessage" class="rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
            {{ errorMessage }}
          </div>

          <div v-if="selectedHighRiskGrants.length" class="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
            <div class="text-sm font-semibold text-amber-800 dark:text-amber-200">本次将授权的高风险能力</div>
            <div class="mt-2 grid gap-1 text-xs text-amber-800/90 dark:text-amber-100/90">
              <div v-for="grant in selectedHighRiskGrants" :key="`${grant.accountId}-${grant.label}`" class="flex flex-wrap items-center gap-2">
                <span class="truncate">{{ grant.email }}</span>
                <span class="rounded-md px-1.5 py-0.5 text-[10px]" :class="riskBadgeClass(grant.riskLabel)">
                  {{ grant.riskLabel }}
                </span>
                <span>{{ grant.label }}</span>
              </div>
            </div>
          </div>

          <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" :disabled="isSubmitting" @click="deny">
              拒绝
            </Button>
            <Button type="button" :disabled="isSubmitting || !accounts.length" @click="approve">
              {{ isSubmitting ? '处理中' : '确认授权' }}
            </Button>
          </div>
        </div>
      </section>
    </main>
  </div>
</template>
