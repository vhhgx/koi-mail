<script setup lang="ts">
import { AlertCircle, ArrowLeft, Bot, Check, CheckCircle2, Mail, ShieldAlert, ShieldCheck, XCircle } from 'lucide-vue-next'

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
    // 默认不勾选任何邮箱：一键确认不应把全部共享邮箱授予 Agent，必须显式选择。
    selectedByAccountId.value = Object.fromEntries(response.accounts.map((account) => [account.id, false]))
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
  <div class="lumina-canvas flex min-h-dvh flex-col text-foreground">
    <!-- Minimalist Top Bar -->
    <header class="sticky top-0 z-20 flex h-[54px] shrink-0 items-center justify-between gap-3 border-b border-border/60 bg-[var(--lumina-canvas-elevated)]/90 px-4 backdrop-blur-md lg:px-6">
      <div class="flex min-w-0 items-center gap-3">
        <RouterLink
          :to="{ name: 'mailbox' }"
          class="inline-flex h-8 items-center gap-1.5 rounded-[9px] px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]"
        >
          <ArrowLeft class="size-4" />
          <span class="hidden sm:inline">返回收件箱</span>
        </RouterLink>
        <span class="h-4 w-px bg-border" />
        <div class="flex items-center gap-2">
          <div class="flex size-6 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Bot class="size-3.5" />
          </div>
          <span class="truncate text-[14px] font-semibold tracking-tight">Lumina Mail · Agent 授权</span>
        </div>
      </div>

      <span class="inline-flex h-7 shrink-0 items-center rounded-full border border-border/80 bg-[var(--lumina-sheet)] px-3 font-mono text-xs font-medium tracking-wider text-foreground">
        {{ userCode || '无短码' }}
      </span>
    </header>

    <!-- Centered Editorial Sheet -->
    <main class="mx-auto flex w-full max-w-[780px] flex-1 flex-col gap-5 px-4 py-6 sm:px-6 sm:py-8">
      <div class="lumina-sheet overflow-hidden rounded-2xl">
        <!-- Sheet Header -->
        <div class="border-b border-border/60 px-6 py-5">
          <h1 class="text-[19px] font-semibold tracking-tight text-foreground">允许 Agent 访问选定邮箱</h1>
          <p class="mt-1.5 text-xs leading-relaxed text-muted-foreground">
            Agent 仅获得受控 Token，无法接触邮箱密码或 OAuth 凭据；所有调用均受权限检查与审计记录约束。
          </p>
        </div>

        <div class="p-6">
          <div v-if="isLoading" class="space-y-3 py-4">
            <div class="h-4 w-44 animate-pulse rounded bg-black/[0.06] dark:bg-white/[0.08]" />
            <div class="h-24 animate-pulse rounded-xl bg-black/[0.04] dark:bg-white/[0.05]" />
          </div>

          <div v-else-if="errorMessage && !request" class="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs text-destructive">
            <AlertCircle class="size-4 shrink-0" />
            <span>{{ errorMessage }}</span>
          </div>

          <div v-else-if="status !== 'pending'" class="flex flex-col items-center py-8 text-center">
            <div
              class="flex size-12 items-center justify-center rounded-2xl"
              :class="status === 'approved' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-black/[0.05] text-muted-foreground dark:bg-white/[0.08]'"
            >
              <CheckCircle2 v-if="status === 'approved'" class="size-6" />
              <XCircle v-else class="size-6" />
            </div>
            <h2 class="mt-3 text-[16px] font-semibold text-foreground">
              {{ status === 'approved' ? '授权已完成' : status === 'denied' ? '已拒绝本次授权' : '授权请求已过期' }}
            </h2>
            <p class="mt-1 text-xs text-muted-foreground">{{ successMessage || '本次授权请求已经结束，你可以关闭此页面或返回终端。' }}</p>
            <RouterLink
              :to="{ name: 'mailbox' }"
              class="mt-5 inline-flex h-9 items-center rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              返回收件箱
            </RouterLink>
          </div>

          <div v-else class="flex flex-col gap-6">
            <!-- Request Metadata Group -->
            <div class="grid gap-2">
              <div class="px-1 text-xs font-medium text-muted-foreground">请求详情</div>
              <div class="lumina-inset-group divide-y divide-border/60 overflow-hidden rounded-[13px]">
                <div class="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <span class="text-xs font-medium text-foreground/85">Agent 名称</span>
                  <Input
                    v-model="agentName"
                    class="h-8 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px] sm:w-72"
                    placeholder="为该 Agent 命名"
                  />
                </div>
                <div class="flex items-center justify-between gap-4 px-4 py-2.5 text-xs">
                  <span class="text-muted-foreground">设备与来源</span>
                  <span class="truncate font-medium text-foreground">
                    {{ request?.requestedDeviceName || '未命名 CLI 设备' }} · {{ request?.requestedByIp || '未知 IP' }}
                  </span>
                </div>
                <div class="flex items-center justify-between gap-4 px-4 py-2.5 text-xs">
                  <span class="text-muted-foreground">授权码有效期至</span>
                  <span class="tabular-nums text-foreground">{{ formatDate(request?.expiresAt) }}</span>
                </div>
              </div>
            </div>

            <!-- Security Guarantees Strip -->
            <div class="grid gap-2.5 sm:grid-cols-3">
              <div class="rounded-xl border border-border/60 bg-[var(--lumina-sheet-subtle)] px-3.5 py-2.5">
                <div class="flex items-center gap-1.5 text-xs font-medium text-foreground">
                  <ShieldCheck class="size-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>受控 Token</span>
                </div>
                <div class="mt-1 text-[11.5px] text-muted-foreground">不暴露真实邮箱密码或 OAuth 凭据</div>
              </div>
              <div class="rounded-xl border border-border/60 bg-[var(--lumina-sheet-subtle)] px-3.5 py-2.5">
                <div class="flex items-center gap-1.5 text-xs font-medium text-foreground">
                  <Mail class="size-3.5 text-blue-600 dark:text-blue-400" />
                  <span>服务端代执行</span>
                </div>
                <div class="mt-1 text-[11.5px] text-muted-foreground">所有 IMAP / SMTP 均由后端统一执行</div>
              </div>
              <div class="rounded-xl border border-border/60 bg-[var(--lumina-sheet-subtle)] px-3.5 py-2.5">
                <div class="flex items-center gap-1.5 text-xs font-medium text-foreground">
                  <ShieldAlert class="size-3.5 text-amber-600 dark:text-amber-400" />
                  <span>高风险二次确认</span>
                </div>
                <div class="mt-1 text-[11.5px] text-muted-foreground">发信、删除等敏感操作受确认策略约束</div>
              </div>
            </div>

            <!-- Mailbox Permissions -->
            <div class="grid gap-2.5">
              <div class="px-1">
                <div class="text-xs font-medium text-muted-foreground">选择授权邮箱与能力</div>
              </div>

              <div v-if="!accounts.length" class="lumina-inset-group rounded-[13px] px-4 py-8 text-center text-xs text-muted-foreground">
                当前账号没有可授权邮箱。
              </div>

              <div
                v-for="account in accounts"
                :key="account.id"
                class="lumina-inset-group overflow-hidden rounded-[13px] transition-opacity"
                :class="selectedByAccountId[account.id] ? '' : 'opacity-65'"
              >
                <!-- Mailbox Toggle Row -->
                <div
                  role="checkbox"
                  :aria-checked="Boolean(selectedByAccountId[account.id])"
                  tabindex="0"
                  class="flex cursor-pointer items-center justify-between gap-3 border-b border-border/60 px-4 py-3"
                  @click="toggleAccount(account.id, !selectedByAccountId[account.id])"
                  @keydown.space.prevent="toggleAccount(account.id, !selectedByAccountId[account.id])"
                >
                  <div class="flex min-w-0 items-center gap-2.5">
                    <span
                      class="flex size-[18px] shrink-0 items-center justify-center rounded-[6px] border transition-all"
                      :class="selectedByAccountId[account.id]
                        ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                        : 'border-border/90 bg-[var(--lumina-sheet)] text-transparent'"
                    >
                      <Check class="size-3 stroke-[2.75]" />
                    </span>
                    <div class="min-w-0">
                      <div class="truncate text-[13.5px] font-medium text-foreground">{{ account.displayName || account.email }}</div>
                      <div class="truncate text-xs text-muted-foreground">{{ account.email }} · {{ account.provider }}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="radio"
                    :aria-checked="defaultSenderAccountId === account.id"
                    :disabled="defaultSenderDisabled(account)"
                    class="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border/70 bg-[var(--lumina-sheet)] px-2.5 py-1 text-[11px] transition-colors disabled:cursor-not-allowed disabled:opacity-45"
                    :class="defaultSenderAccountId === account.id ? 'border-primary/40 text-foreground font-medium' : 'text-muted-foreground'"
                    @click.stop="defaultSenderAccountId = account.id"
                  >
                    <span
                      class="flex size-3.5 items-center justify-center rounded-full border transition-colors"
                      :class="defaultSenderAccountId === account.id ? 'border-primary bg-primary' : 'border-border/90'"
                    >
                      <span v-if="defaultSenderAccountId === account.id" class="size-1.5 rounded-full bg-primary-foreground" />
                    </span>
                    <span>默认发件</span>
                  </button>
                </div>

                <div class="grid gap-3.5 p-4">
                  <!-- Low Risk -->
                  <div class="grid gap-2">
                    <div class="text-[11px] font-medium text-muted-foreground">基础能力</div>
                    <div class="grid gap-2 sm:grid-cols-2">
                      <button
                        v-for="option in lowRiskPermissionOptions"
                        :key="option.key"
                        type="button"
                        role="checkbox"
                        :aria-checked="Boolean(permissionsByAccountId[account.id]?.[option.key])"
                        :disabled="permissionDisabled(account, option.key)"
                        class="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border/70 bg-[var(--lumina-sheet)] px-3 py-2.5 text-left transition-colors hover:border-foreground/20 disabled:pointer-events-none disabled:opacity-45"
                        @click="togglePermission(account.id, option.key, !permissionsByAccountId[account.id]?.[option.key])"
                      >
                        <span
                          class="mt-0.5 flex size-[17px] shrink-0 items-center justify-center rounded-[5px] border transition-all"
                          :class="permissionsByAccountId[account.id]?.[option.key]
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border/90 bg-transparent text-transparent'"
                        >
                          <Check class="size-3 stroke-[2.75]" />
                        </span>
                        <span class="min-w-0">
                          <span class="block text-xs font-medium text-foreground">{{ option.label }}</span>
                          <span class="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">{{ option.description }}</span>
                        </span>
                      </button>
                    </div>
                  </div>

                  <!-- High Risk -->
                  <div class="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-3">
                    <div class="text-[11px] font-semibold text-amber-800 dark:text-amber-200">敏感与写操作能力（按需勾选）</div>
                    <div class="mt-2.5 grid gap-2 sm:grid-cols-2">
                      <button
                        v-for="option in highRiskPermissionOptions"
                        :key="option.key"
                        type="button"
                        role="checkbox"
                        :aria-checked="Boolean(permissionsByAccountId[account.id]?.[option.key])"
                        :disabled="permissionDisabled(account, option.key)"
                        class="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-500/20 bg-[var(--lumina-sheet)] px-3 py-2.5 text-left transition-colors hover:border-amber-500/40 disabled:pointer-events-none disabled:opacity-45"
                        @click="togglePermission(account.id, option.key, !permissionsByAccountId[account.id]?.[option.key])"
                      >
                        <span
                          class="mt-0.5 flex size-[17px] shrink-0 items-center justify-center rounded-[5px] border transition-all"
                          :class="permissionsByAccountId[account.id]?.[option.key]
                            ? 'border-amber-600 bg-amber-600 text-white dark:border-amber-500 dark:bg-amber-500 dark:text-zinc-950'
                            : 'border-border/90 bg-transparent text-transparent'"
                        >
                          <Check class="size-3 stroke-[2.75]" />
                        </span>
                        <span class="min-w-0">
                          <span class="flex flex-wrap items-center gap-1.5">
                            <span class="text-xs font-medium text-foreground">{{ option.label }}</span>
                            <span class="rounded px-1.5 py-0.5 text-[10px]" :class="riskBadgeClass(option.riskLabel)">
                              {{ option.riskLabel }}
                            </span>
                          </span>
                          <span class="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">{{ option.description }}</span>
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div v-if="errorMessage" class="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
              <AlertCircle class="size-4 shrink-0" />
              <span>{{ errorMessage }}</span>
            </div>

            <div v-if="selectedHighRiskGrants.length" class="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
              <div class="text-xs font-semibold text-amber-900 dark:text-amber-200">本次将授予的高风险能力</div>
              <div class="mt-2 flex flex-wrap gap-1.5">
                <span
                  v-for="grant in selectedHighRiskGrants"
                  :key="`${grant.accountId}-${grant.label}`"
                  class="inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-[var(--lumina-sheet)] px-2.5 py-0.5 text-[11px] text-foreground"
                >
                  <span class="max-w-[160px] truncate">{{ grant.email }}</span>
                  <span class="text-muted-foreground">·</span>
                  <span class="font-medium">{{ grant.label }}</span>
                </span>
              </div>
            </div>

            <!-- Action Footer -->
            <div class="flex flex-col-reverse gap-2 border-t border-border/60 pt-4 sm:flex-row sm:justify-end">
              <button
                type="button"
                class="inline-flex h-9 items-center justify-center rounded-[9px] border border-border/80 bg-[var(--lumina-sheet)] px-4 text-xs font-medium text-foreground transition-colors hover:bg-black/[0.03] disabled:opacity-50"
                :disabled="isSubmitting"
                @click="deny"
              >
                拒绝授权
              </button>
              <button
                type="button"
                class="inline-flex h-9 items-center justify-center rounded-[9px] bg-primary px-5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                :disabled="isSubmitting || !accounts.length"
                @click="approve"
              >
                {{ isSubmitting ? '正在处理...' : '确认授权' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </main>
  </div>
</template>
