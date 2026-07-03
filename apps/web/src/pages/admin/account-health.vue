<script setup lang="ts">
type HealthStatus = 'healthy' | 'warning' | 'blocked'

type AccountHealth = {
  id: string
  email: string
  displayName?: string | null
  provider: string
  authType: string
  status: string
  imapConfigured: boolean
  smtpConfigured: boolean
  authConfigured: boolean
  canSync: boolean
  canSend: boolean
  syncEnabled: boolean
  idleEnabled: boolean
  lastSyncAt?: string | null
  lastError?: string | null
  lastLog?: {
    status: string
    mode: string
    message?: string | null
    newCount: number
    startedAt: string
    endedAt?: string | null
  } | null
  activeSync?: {
    folder: string
    mode: string
    startedAt: string
    skippedOverlaps: number
  } | null
  watcher?: {
    status: string
    startedAt: string
    lastEventAt?: string | null
    lastError?: string | null
    reconnectAttempts: number
  } | null
  retry: {
    pending: number
    running: number
    failed: number
  }
  counts: {
    total: number
    unread: number
    attachments: number
  }
  syncCursors: Array<{
    folder: string
    lastUid: number
    lastSyncedAt?: string | null
  }>
  oauth: {
    provider?: string | null
    needsReconnect: boolean
    reconnectUrl?: string | null
    redirectUriMismatch: boolean
    accessTokenExpiresAt?: string | null
  }
  healthStatus: HealthStatus
  issues: string[]
}

type AccountHealthResponse = {
  summary: {
    total: number
    healthy: number
    warning: number
    blocked: number
    scheduler: {
      enabled: boolean
      intervalMs: number
      running: boolean
      nextRunAt?: string | null
      lastStatus?: string | null
      lastError?: string | null
    }
    mailSecretConfigured: boolean
    idleWatchersDisabled: boolean
  }
  accounts: AccountHealth[]
}

const notice = ref('')
const selectedStatus = ref<'all' | HealthStatus>('all')

const { data, pending, refresh } = await useFetch<AccountHealthResponse>('/api/admin/account-health', {
  default: () => ({
    summary: {
      total: 0,
      healthy: 0,
      warning: 0,
      blocked: 0,
      scheduler: {
        enabled: false,
        intervalMs: 0,
        running: false,
      },
      mailSecretConfigured: false,
      idleWatchersDisabled: false,
    },
    accounts: [],
  }),
})

const summary = computed(() => data.value.summary)
const accounts = computed(() => data.value.accounts)
const visibleAccounts = computed(() => {
  if (selectedStatus.value === 'all') return accounts.value
  return accounts.value.filter((account) => account.healthStatus === selectedStatus.value)
})

async function testAccount(account: AccountHealth) {
  notice.value = ''
  try {
    const result = await $fetch<{ ok?: boolean, message?: string }>(`/api/accounts/${account.id}/test`, {
      method: 'POST',
    })
    notice.value = result.message || '连接测试已完成'
    await refresh()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

async function syncAccount(account: AccountHealth) {
  notice.value = ''
  try {
    await $fetch(`/api/accounts/${account.id}/sync`, { method: 'POST' })
    notice.value = `${account.email} 已开始同步`
    await refresh()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

function openReconnect(account: AccountHealth) {
  if (account.oauth.reconnectUrl) {
    window.location.href = account.oauth.reconnectUrl
  }
}

function statusText(status: HealthStatus) {
  if (status === 'healthy') return '健康'
  if (status === 'warning') return '需关注'
  return '受阻'
}

function statusClass(status: HealthStatus) {
  if (status === 'healthy') return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
  if (status === 'warning') return 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
  return 'bg-red-500/10 text-red-700 dark:text-red-300'
}

function booleanText(value: boolean) {
  return value ? '就绪' : '未就绪'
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

function formatInterval(ms: number) {
  if (!ms) return '-'
  const minutes = Math.round(ms / 60_000)
  return minutes >= 1 ? `${minutes} 分钟` : `${Math.round(ms / 1000)} 秒`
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
  <div class="min-h-dvh bg-slate-50 p-4 text-foreground dark:bg-[#080808] sm:p-6 lg:p-8">
    <main class="mx-auto max-w-7xl space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-semibold">账号健康总览</h1>
          <p class="text-sm text-muted-foreground">集中查看所有邮箱的连接配置、同步、监听、重试队列和最近错误。</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <Button as="a" href="/settings" variant="outline" class="h-9 rounded-xl">邮箱设置</Button>
          <Button as="a" href="/admin/system-settings" variant="outline" class="h-9 rounded-xl">系统设置</Button>
          <Button as="a" href="/admin/retry-jobs" variant="outline" class="h-9 rounded-xl">重试队列</Button>
          <Button as="a" href="/admin/users" variant="outline" class="h-9 rounded-xl">用户授权</Button>
          <Button as="a" href="/" variant="outline" class="h-9 rounded-xl">返回邮件</Button>
        </div>
      </div>

      <div v-if="notice" class="rounded-xl border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-sm text-indigo-700 dark:text-indigo-300">
        {{ notice }}
      </div>

      <section class="grid gap-3 md:grid-cols-4">
        <button
          type="button"
          class="rounded-xl border border-border/60 bg-white p-4 text-left dark:bg-zinc-950"
          :class="selectedStatus === 'all' ? 'ring-2 ring-indigo-500/40' : ''"
          @click="selectedStatus = 'all'"
        >
          <div class="text-xs text-muted-foreground">全部账号</div>
          <div class="mt-2 text-2xl font-semibold">{{ summary.total }}</div>
        </button>
        <button
          type="button"
          class="rounded-xl border border-border/60 bg-white p-4 text-left dark:bg-zinc-950"
          :class="selectedStatus === 'healthy' ? 'ring-2 ring-emerald-500/40' : ''"
          @click="selectedStatus = 'healthy'"
        >
          <div class="text-xs text-muted-foreground">健康</div>
          <div class="mt-2 text-2xl font-semibold text-emerald-700 dark:text-emerald-300">{{ summary.healthy }}</div>
        </button>
        <button
          type="button"
          class="rounded-xl border border-border/60 bg-white p-4 text-left dark:bg-zinc-950"
          :class="selectedStatus === 'warning' ? 'ring-2 ring-amber-500/40' : ''"
          @click="selectedStatus = 'warning'"
        >
          <div class="text-xs text-muted-foreground">需关注</div>
          <div class="mt-2 text-2xl font-semibold text-amber-700 dark:text-amber-300">{{ summary.warning }}</div>
        </button>
        <button
          type="button"
          class="rounded-xl border border-border/60 bg-white p-4 text-left dark:bg-zinc-950"
          :class="selectedStatus === 'blocked' ? 'ring-2 ring-red-500/40' : ''"
          @click="selectedStatus = 'blocked'"
        >
          <div class="text-xs text-muted-foreground">受阻</div>
          <div class="mt-2 text-2xl font-semibold text-red-700 dark:text-red-300">{{ summary.blocked }}</div>
        </button>
      </section>

      <section class="grid gap-3 rounded-xl border border-border/60 bg-white p-4 text-sm dark:bg-zinc-950 md:grid-cols-4">
        <div>
          <div class="text-xs text-muted-foreground">定时同步</div>
          <div class="mt-1 font-medium">{{ summary.scheduler.enabled ? '运行中' : '未运行' }}</div>
        </div>
        <div>
          <div class="text-xs text-muted-foreground">同步间隔</div>
          <div class="mt-1 font-medium">{{ formatInterval(summary.scheduler.intervalMs) }}</div>
        </div>
        <div>
          <div class="text-xs text-muted-foreground">下次同步</div>
          <div class="mt-1 font-medium">{{ formatDate(summary.scheduler.nextRunAt) }}</div>
        </div>
        <div>
          <div class="text-xs text-muted-foreground">密钥状态</div>
          <div class="mt-1 font-medium" :class="summary.mailSecretConfigured ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'">
            {{ summary.mailSecretConfigured ? '已配置' : '开发/占位值' }}
          </div>
        </div>
      </section>

      <section class="space-y-3">
        <div v-if="pending" class="rounded-xl border border-border/60 bg-white p-6 text-sm text-muted-foreground dark:bg-zinc-950">加载中...</div>
        <div v-else-if="!visibleAccounts.length" class="rounded-xl border border-border/60 bg-white p-6 text-sm text-muted-foreground dark:bg-zinc-950">当前筛选下没有账号。</div>
        <article v-for="account in visibleAccounts" :key="account.id" class="rounded-xl border border-border/60 bg-white p-4 dark:bg-zinc-950">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="truncate text-base font-semibold">{{ account.displayName || account.email }}</h2>
                <span class="rounded-full px-2 py-1 text-xs" :class="statusClass(account.healthStatus)">{{ statusText(account.healthStatus) }}</span>
              </div>
              <div class="mt-1 text-xs text-muted-foreground">{{ account.email }} · {{ account.provider }} · {{ account.authType }}</div>
            </div>
            <div class="flex flex-wrap gap-2">
              <Button variant="outline" class="h-8 rounded-xl" @click="testAccount(account)">测试</Button>
              <Button variant="outline" class="h-8 rounded-xl" :disabled="!account.canSync" @click="syncAccount(account)">同步</Button>
              <Button v-if="account.oauth.reconnectUrl" variant="outline" class="h-8 rounded-xl" @click="openReconnect(account)">重新授权</Button>
              <Button as="a" :href="`/settings?accountId=${account.id}`" variant="outline" class="h-8 rounded-xl">设置</Button>
            </div>
          </div>

          <div class="mt-4 grid gap-3 text-sm md:grid-cols-5">
            <div class="rounded-lg bg-slate-50 p-3 dark:bg-zinc-900">
              <div class="text-xs text-muted-foreground">IMAP</div>
              <div class="mt-1 font-medium">{{ booleanText(account.imapConfigured) }}</div>
            </div>
            <div class="rounded-lg bg-slate-50 p-3 dark:bg-zinc-900">
              <div class="text-xs text-muted-foreground">SMTP</div>
              <div class="mt-1 font-medium">{{ booleanText(account.smtpConfigured) }}</div>
            </div>
            <div class="rounded-lg bg-slate-50 p-3 dark:bg-zinc-900">
              <div class="text-xs text-muted-foreground">最近同步</div>
              <div class="mt-1 font-medium">{{ formatDate(account.lastSyncAt) }}</div>
            </div>
            <div class="rounded-lg bg-slate-50 p-3 dark:bg-zinc-900">
              <div class="text-xs text-muted-foreground">实时监听</div>
              <div class="mt-1 font-medium">{{ account.watcher?.status || (account.idleEnabled ? '未启动' : '已关闭') }}</div>
            </div>
            <div class="rounded-lg bg-slate-50 p-3 dark:bg-zinc-900">
              <div class="text-xs text-muted-foreground">重试队列</div>
              <div class="mt-1 font-medium">{{ account.retry.pending }} 待处理 / {{ account.retry.failed }} 失败</div>
            </div>
          </div>

          <div class="mt-4 grid gap-3 text-sm md:grid-cols-[1fr_1fr]">
            <div class="rounded-lg border border-border/60 p-3">
              <div class="mb-2 text-xs font-medium text-muted-foreground">邮件数据</div>
              <div>总邮件：{{ account.counts.total }}，未读：{{ account.counts.unread }}，附件：{{ account.counts.attachments }}</div>
              <div class="mt-1">最近日志：{{ account.lastLog?.status || '-' }} / {{ account.lastLog?.mode || '-' }} / 新增 {{ account.lastLog?.newCount ?? 0 }}</div>
              <div v-if="account.activeSync" class="mt-1 text-indigo-700 dark:text-indigo-300">
                正在同步 {{ account.activeSync.folder }}，模式 {{ account.activeSync.mode }}
              </div>
            </div>
            <div class="rounded-lg border border-border/60 p-3">
              <div class="mb-2 text-xs font-medium text-muted-foreground">主要问题</div>
              <ul v-if="account.issues.length" class="space-y-1">
                <li v-for="issue in account.issues.slice(0, 4)" :key="issue" class="text-red-700 dark:text-red-300">{{ issue }}</li>
              </ul>
              <div v-else class="text-emerald-700 dark:text-emerald-300">暂无明显问题。</div>
            </div>
          </div>
        </article>
      </section>
    </main>
  </div>
</template>
