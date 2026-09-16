<script setup lang="ts">
import {
  AlertCircle,
  Inbox,
  Mail,
  MailOpen,
  Moon,
  RefreshCw,
  Search,
  Send,
  Settings,
  SlidersHorizontal,
  Star,
  Sun,
  X,
} from 'lucide-vue-next'
import type { AccountSummary } from '~/types/mail'

type AdvancedFilters = {
  accountId: string
  from: string
  to: string
  subject: string
  dateFrom: string
  dateTo: string
  hasAttachment: string
}

const selectedAccountId = defineModel<string | null>('selectedAccountId', { required: true })
const mailboxView = defineModel<'new' | 'all' | 'history' | 'starred' | 'sent'>('mailboxView', { required: true })
const searchInput = defineModel<string>('searchInput', { required: true })
const advancedFilters = defineModel<AdvancedFilters>('advancedFilters', { required: true })

const props = defineProps<{
  accounts: AccountSummary[]
  selectedAccount: AccountSummary | null
  totalUnread: number
  starredCount: number
  isSyncing: boolean
  isDark: boolean
}>()

const emit = defineEmits<{
  syncAll: []
  compose: []
  toggleDark: [value: boolean]
  resetFilters: []
  openSettings: []
  closeNavigation: []
}>()

const { data: authData } = useFetch<{ user: { role?: string } | null, setupRequired: boolean }>('/api/auth/me', {
  key: 'mail-sidebar-auth',
  default: () => ({ user: null, setupRequired: false }),
})
const isAdmin = computed(() => authData.value?.user?.role === 'admin')
const router = useRouter()

function openAccountHistory(accountId: string) {
  selectedAccountId.value = accountId
  mailboxView.value = 'history'
}

function formatLastSync(value?: string | null) {
  if (!value) return '尚未同步'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '同步时间未知'

  return `上次 ${date.toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })}`
}

function needsOAuthReconnect(account: AccountSummary) {
  return account.authType === 'oauth'
    && /oauth reconnect required|invalid_grant|revoked|refresh token/i.test(account.lastError || '')
}

const accountDotClasses = ['bg-indigo-500', 'bg-emerald-500', 'bg-rose-500', 'bg-sky-500', 'bg-amber-500']
const showFilters = ref(false)

const activeFilterCount = computed(() => {
  let count = 0
  if (mailboxView.value !== 'history' && advancedFilters.value.accountId !== 'all') count += 1
  if (advancedFilters.value.from) count += 1
  if (advancedFilters.value.to) count += 1
  if (advancedFilters.value.subject) count += 1
  if (advancedFilters.value.dateFrom || advancedFilters.value.dateTo) count += 1
  if (advancedFilters.value.hasAttachment !== 'all') count += 1
  return count
})

function accountDotClass(accountId: string) {
  const hash = [...accountId].reduce((sum, char) => sum + char.charCodeAt(0), 0)
  return accountDotClasses[hash % accountDotClasses.length]
}

async function logout() {
  await $fetch('/api/auth/logout', { method: 'POST' })
  useState('auth-me').value = { user: null, setupRequired: false }
  await refreshNuxtData('mail-sidebar-auth')
  await router.push({ name: 'login' })
}
</script>

<template>
  <aside class="glass bento-card flex h-full min-h-0 w-full flex-col overflow-hidden p-3 lg:w-[260px] lg:shrink-0">
    <div class="mb-5 px-2 pt-1">
      <div class="mb-5 flex items-center gap-3">
      <div class="flex size-9 items-center justify-center rounded-[10px] bg-indigo-500 text-white shadow-sm shadow-indigo-500/20">
        <Mail class="size-5 text-white" />
      </div>
      <div class="min-w-0 flex-1">
        <span class="block truncate text-base font-semibold">Lumina Mail</span>
        <span class="mt-0.5 block truncate text-xs text-muted-foreground">{{ props.accounts.length }} 个邮箱 · {{ props.totalUnread }} 封未读</span>
      </div>
      <Button variant="ghost" size="icon" class="size-8 shrink-0 rounded-md lg:hidden" aria-label="关闭邮箱导航" @click="emit('closeNavigation')">
        <X class="size-4" />
      </Button>
    </div>

      <div class="grid grid-cols-2 gap-2">
      <Button class="h-9 justify-center gap-2 rounded-lg bg-zinc-900 text-xs text-white shadow-none hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200" :disabled="!props.accounts.length" @click="emit('compose')">
        <Send class="size-4" />
        <span>写邮件</span>
      </Button>
      <Button variant="outline" class="h-9 justify-center gap-2 rounded-lg bg-white text-xs shadow-none dark:bg-zinc-950" :disabled="props.isSyncing" @click="emit('syncAll')">
        <RefreshCw class="size-4" :class="props.isSyncing ? 'animate-spin' : ''" />
        <span>{{ props.isSyncing ? '同步中' : '同步' }}</span>
      </Button>
      </div>

      <div class="mt-3 flex items-center gap-2">
        <div class="relative min-w-0 flex-1">
          <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input v-model="searchInput" class="h-10 rounded-lg border-slate-200 bg-slate-100 pl-9 text-sm shadow-none focus-visible:border-indigo-500 focus-visible:ring-indigo-500 dark:border-white/10 dark:bg-white/5" placeholder="搜索邮件..." />
        </div>
        <Button variant="outline" class="h-10 shrink-0 gap-2 rounded-lg bg-white px-3 text-sm shadow-none dark:bg-zinc-950" @click="showFilters = !showFilters">
          <SlidersHorizontal class="size-4" />
          <span class="sr-only">筛选</span>
          <Badge v-if="activeFilterCount" class="bg-indigo-500/15 px-1.5 text-[10px] text-indigo-700 dark:text-indigo-300">
            {{ activeFilterCount }}
          </Badge>
        </Button>
      </div>

      <div v-if="showFilters" class="mt-3 grid gap-2 rounded-lg border border-border/60 bg-slate-50 p-3 dark:bg-white/5">
        <Select v-if="mailboxView !== 'history'" v-model="advancedFilters.accountId">
          <SelectTrigger class="h-9 rounded-lg border-border/60 bg-white text-xs dark:bg-zinc-950">
            <span class="truncate">{{ advancedFilters.accountId === 'all' ? '全部邮箱' : props.accounts.find((account) => account.id === advancedFilters.accountId)?.email }}</span>
          </SelectTrigger>
          <SelectContent class="rounded-lg">
            <SelectGroup>
              <SelectItem value="all" class="cursor-pointer rounded-lg">全部邮箱</SelectItem>
              <SelectItem v-for="account in props.accounts" :key="account.id" :value="account.id" class="cursor-pointer rounded-lg">
                {{ account.email }}
              </SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
        <div class="grid gap-2">
          <Input v-model="advancedFilters.from" class="h-9 rounded-lg bg-white text-xs dark:bg-zinc-950" placeholder="发件人" />
          <Input v-model="advancedFilters.to" class="h-9 rounded-lg bg-white text-xs dark:bg-zinc-950" placeholder="收件人" />
        </div>
        <Input v-model="advancedFilters.subject" class="h-9 rounded-lg bg-white text-xs dark:bg-zinc-950" placeholder="主题包含" />
        <div class="grid gap-2">
          <Input v-model="advancedFilters.dateFrom" class="h-9 rounded-lg bg-white text-xs dark:bg-zinc-950" type="date" />
          <Input v-model="advancedFilters.dateTo" class="h-9 rounded-lg bg-white text-xs dark:bg-zinc-950" type="date" />
        </div>
        <div class="flex items-center justify-between gap-2">
          <Select v-model="advancedFilters.hasAttachment">
            <SelectTrigger class="h-9 rounded-lg border-border/60 bg-white text-xs dark:bg-zinc-950">
              <span>{{ advancedFilters.hasAttachment === 'true' ? '有附件' : advancedFilters.hasAttachment === 'false' ? '无附件' : '附件不限' }}</span>
            </SelectTrigger>
            <SelectContent class="rounded-lg">
              <SelectGroup>
                <SelectItem value="all" class="cursor-pointer rounded-lg">附件不限</SelectItem>
                <SelectItem value="true" class="cursor-pointer rounded-lg">有附件</SelectItem>
                <SelectItem value="false" class="cursor-pointer rounded-lg">无附件</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
          <Button variant="ghost" class="h-9 rounded-lg px-3 text-xs" @click="emit('resetFilters')">
            重置
          </Button>
        </div>
      </div>
    </div>

    <nav class="mb-5 flex flex-col gap-0.5">
      <Button
        variant="ghost"
        class="h-9 w-full justify-start gap-3 rounded-md px-3 text-sm"
        :class="mailboxView === 'new' ? 'bg-indigo-50 font-medium text-indigo-600 hover:bg-indigo-50 dark:bg-indigo-500/15 dark:text-indigo-300' : 'text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-white/10'"
        @click="mailboxView = 'new'"
      >
        <MailOpen class="size-4" />
        <span>新邮件</span>
        <Badge class="ml-auto rounded-full border-transparent bg-white text-[11px] text-indigo-600 shadow-sm dark:bg-white/10 dark:text-indigo-300 tabular-nums">
          {{ props.totalUnread }}
        </Badge>
      </Button>
      <Button
        variant="ghost"
        class="h-9 w-full justify-start gap-3 rounded-md px-3 text-sm"
        :class="mailboxView === 'all' ? 'bg-indigo-50 font-medium text-indigo-600 hover:bg-indigo-50 dark:bg-indigo-500/15 dark:text-indigo-300' : 'text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-white/10'"
        @click="mailboxView = 'all'"
      >
        <Inbox class="size-4" />
        <span>全部邮件</span>
      </Button>
      <Button
        variant="ghost"
        class="h-9 w-full justify-start gap-3 rounded-md px-3 text-sm"
        :class="mailboxView === 'starred' ? 'bg-indigo-50 font-medium text-indigo-600 hover:bg-indigo-50 dark:bg-indigo-500/15 dark:text-indigo-300' : 'text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-white/10'"
        @click="mailboxView = 'starred'"
      >
        <Star class="size-4" />
        <span>星标邮件</span>
      </Button>
      <Button
        variant="ghost"
        class="h-9 w-full justify-start gap-3 rounded-md px-3 text-sm"
        :class="mailboxView === 'sent' ? 'bg-indigo-50 font-medium text-indigo-600 hover:bg-indigo-50 dark:bg-indigo-500/15 dark:text-indigo-300' : 'text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-white/10'"
        @click="mailboxView = 'sent'"
      >
        <Send class="size-4" />
        <span>已发送</span>
      </Button>
    </nav>

    <div class="mb-4 min-h-0 flex-1 overflow-y-auto pr-1">
      <div class="mb-2 flex items-center justify-between px-2">
        <div class="text-xs font-medium text-muted-foreground">所有邮箱</div>
        <Badge variant="secondary" class="rounded-full text-[10px] tabular-nums">{{ props.accounts.length }}</Badge>
      </div>
      <div class="flex flex-col gap-1">
        <button
          v-for="account in props.accounts"
          :key="account.id"
          class="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left transition-colors duration-150 hover:bg-slate-100 dark:hover:bg-white/10"
          :class="mailboxView === 'history' && selectedAccountId === account.id ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300' : 'text-muted-foreground hover:text-foreground'"
          type="button"
          @click="openAccountHistory(account.id)"
        >
          <span class="size-2 shrink-0 rounded-full" :class="accountDotClass(account.id)" />
          <div class="min-w-0 flex-1">
            <div class="flex min-w-0 items-center gap-2">
              <div class="truncate text-[13px] font-medium">{{ account.email }}</div>
              <span v-if="needsOAuthReconnect(account)" class="shrink-0 rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                需重连
              </span>
              <AlertCircle v-if="account.lastError || account.status === 'error'" class="size-3.5 shrink-0 text-red-500" />
              <span v-else-if="account.status === 'disabled' || !account.syncEnabled" class="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                暂停
              </span>
            </div>
            <div class="mt-1 truncate text-[11px] opacity-75">
              {{ formatLastSync(account.lastSyncAt) }}
            </div>
          </div>
          <Badge class="shrink-0 rounded-full border-transparent bg-slate-100 text-[11px] text-muted-foreground dark:bg-white/10 tabular-nums">
            {{ account.unreadCount }}
          </Badge>
        </button>

        <div v-if="!props.accounts.length" class="rounded-lg border border-dashed border-border/70 px-3 py-4 text-center text-xs text-muted-foreground">
          暂无邮箱账号
        </div>
      </div>
    </div>


    <div class="mt-auto flex shrink-0 flex-col gap-2 pt-4">
      <div class="flex items-center justify-between rounded-lg px-3 py-2">
        <span class="text-[13px] font-medium text-muted-foreground">主题</span>
        <div class="flex items-center rounded-full border border-border bg-slate-100 p-0.5 dark:bg-white/5">
          <Button variant="ghost" size="icon" class="size-7 rounded-full" :class="!props.isDark ? 'bg-white shadow-sm dark:bg-transparent' : 'text-muted-foreground'" aria-label="切换到浅色主题" @click="emit('toggleDark', false)">
            <Sun class="size-4" />
          </Button>
          <Button variant="ghost" size="icon" class="size-7 rounded-full" :class="props.isDark ? 'bg-zinc-800 text-white shadow-sm' : 'text-muted-foreground'" aria-label="切换到深色主题" @click="emit('toggleDark', true)">
            <Moon class="size-4" />
          </Button>
        </div>
      </div>

      <Button v-if="isAdmin" variant="ghost" class="h-9 w-full justify-start gap-3 rounded-md text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-white/10" @click="emit('openSettings')">
        <Settings class="size-4" />
        <span>设置</span>
      </Button>
      <Button variant="ghost" class="h-9 w-full justify-start gap-3 rounded-md text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-white/10" @click="logout">
        <Settings class="size-4" />
        <span>退出登录</span>
      </Button>
    </div>
  </aside>
</template>
