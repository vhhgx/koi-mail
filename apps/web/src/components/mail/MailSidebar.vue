<script setup lang="ts">
import {
  AlertCircle,
  Inbox,
  LogOut,
  Mail,
  MailOpen,
  Moon,
  PanelLeftClose,
  PenLine,
  RefreshCw,
  Send,
  Settings,
  Sparkles,
  Star,
  Sun,
  X,
} from 'lucide-vue-next'
import type { AccountSummary } from '~/types/mail'

const selectedAccountId = defineModel<string | null>('selectedAccountId', { required: true })
const mailboxView = defineModel<'new' | 'all' | 'history' | 'starred' | 'sent'>('mailboxView', { required: true })

const props = defineProps<{
  accounts: AccountSummary[]
  selectedAccount: AccountSummary | null
  totalUnread: number
  starredCount: number
  isSyncing: boolean
  isDark: boolean
  collapsed?: boolean
  mobileOpen?: boolean
}>()

const emit = defineEmits<{
  syncAll: []
  compose: []
  toggleDark: [value: boolean]
  toggleCollapse: []
  openSettings: []
  closeNavigation: []
  selectView: []
  openAiReview: []
}>()

const { data: authData } = useFetch<{ user: { role?: string } | null, setupRequired: boolean }>('/api/auth/me', {
  key: 'mail-sidebar-auth',
  default: () => ({ user: null, setupRequired: false }),
})
const isAdmin = computed(() => authData.value?.user?.role === 'admin')
const router = useRouter()

function selectMailboxView(view: 'new' | 'all' | 'starred' | 'sent') {
  mailboxView.value = view
  emit('selectView')
  emit('closeNavigation')
}

function openAccountHistory(accountId: string) {
  selectedAccountId.value = accountId
  mailboxView.value = 'history'
  emit('selectView')
  emit('closeNavigation')
}

function needsOAuthReconnect(account: AccountSummary) {
  return account.authType === 'oauth'
    && /oauth reconnect required|invalid_grant|revoked|refresh token/i.test(account.lastError || '')
}

const accountDotClasses = ['bg-blue-600', 'bg-emerald-600', 'bg-amber-600', 'bg-rose-500', 'bg-indigo-500']

function accountDotClass(accountId: string) {
  const hash = [...accountId].reduce((sum, char) => sum + char.charCodeAt(0), 0)
  return accountDotClasses[hash % accountDotClasses.length]
}

async function logout() {
  try {
    await $fetch('/api/auth/logout', { method: 'POST' })
  } catch {
    // Session may already be expired; still clear client state and redirect.
  } finally {
    useState('auth-me').value = { user: null, setupRequired: false }
    await refreshNuxtData('mail-sidebar-auth').catch(() => undefined)
    await router.push({ name: 'login' })
  }
}
</script>

<template>
  <aside
    class="fixed inset-y-0 left-0 z-50 flex h-full w-[264px] shrink-0 flex-col overflow-hidden border-r border-border/60 bg-[var(--lumina-canvas-elevated)] px-3.5 py-3 shadow-2xl transition-all duration-200 ease-out select-none lg:static lg:z-auto lg:border-r-0 lg:bg-transparent lg:shadow-none"
    :class="[
      props.mobileOpen ? 'translate-x-0' : '-translate-x-[105%] lg:translate-x-0',
      props.collapsed ? 'lg:w-[62px] lg:items-center lg:px-2.5' : 'lg:w-[214px] lg:px-3 lg:pl-3.5',
    ]"
  >
    <!-- Top Brand & Collapse Controls -->
    <div
      class="flex w-full items-center justify-between pb-4 pt-1"
      :class="props.collapsed ? 'lg:justify-center lg:px-0' : 'px-1'"
    >
      <button
        type="button"
        class="flex min-w-0 items-center gap-2.5 text-left"
        :title="props.collapsed ? '展开侧边栏 ([)' : 'Lumina Mail'"
        @click="props.collapsed ? emit('toggleCollapse') : undefined"
      >
        <div class="flex size-[26px] shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
          <Mail class="size-3.5" />
        </div>
        <span
          class="truncate text-[14.5px] font-semibold tracking-tight text-foreground"
          :class="props.collapsed ? 'lg:hidden' : ''"
        >
          Lumina
        </span>
      </button>

      <div class="flex items-center gap-0.5" :class="props.collapsed ? 'lg:hidden' : ''">
        <button
          type="button"
          class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]"
          :disabled="props.isSyncing"
          title="同步全部邮箱"
          aria-label="同步全部邮箱"
          @click="emit('syncAll')"
        >
          <RefreshCw class="size-3.5" :class="props.isSyncing ? 'animate-spin' : ''" />
        </button>
        <button
          type="button"
          class="hidden size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06] lg:inline-flex"
          title="收起侧边栏 ([)"
          aria-label="收起侧边栏"
          @click="emit('toggleCollapse')"
        >
          <PanelLeftClose class="size-3.5" />
        </button>
        <button
          type="button"
          class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground lg:hidden"
          aria-label="关闭导航"
          @click="emit('closeNavigation')"
        >
          <X class="size-4" />
        </button>
      </div>
    </div>

    <!-- Primary Compose CTA -->
    <button
      type="button"
      class="mb-4 flex h-9 w-full shrink-0 items-center justify-center gap-2 rounded-[10px] bg-primary text-[13px] font-medium text-primary-foreground shadow-sm transition-all hover:opacity-90 active:scale-[0.985] disabled:opacity-50"
      :class="props.collapsed ? 'lg:size-[38px] lg:rounded-[11px] lg:px-0' : 'px-3'"
      :disabled="!props.accounts.length"
      title="写邮件 (C)"
      @click="emit('compose'); emit('closeNavigation')"
    >
      <PenLine class="size-3.5 shrink-0" />
      <span :class="props.collapsed ? 'lg:hidden' : ''">写邮件</span>
    </button>

    <!-- Primary Navigation -->
    <nav class="mb-5 flex w-full flex-col gap-0.5">
      <button
        type="button"
        class="flex h-[34px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-[13px] transition-all"
        :class="[
          mailboxView === 'new'
            ? 'lumina-row-selected font-medium text-foreground'
            : 'text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]',
          props.collapsed ? 'lg:mx-auto lg:size-[36px] lg:justify-center lg:px-0' : '',
        ]"
        title="收件箱 / 新邮件"
        @click="selectMailboxView('new')"
      >
        <MailOpen class="size-[15px] shrink-0" />
        <span class="truncate" :class="props.collapsed ? 'lg:hidden' : ''">新邮件</span>
        <span
          v-if="props.totalUnread"
          class="ml-auto text-[11.5px] tabular-nums"
          :class="[
            mailboxView === 'new' ? 'font-semibold text-foreground' : 'text-muted-foreground',
            props.collapsed ? 'lg:hidden' : '',
          ]"
        >
          {{ props.totalUnread }}
        </span>
      </button>

      <button
        type="button"
        class="flex h-[34px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-[13px] transition-all"
        :class="[
          mailboxView === 'starred'
            ? 'lumina-row-selected font-medium text-foreground'
            : 'text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]',
          props.collapsed ? 'lg:mx-auto lg:size-[36px] lg:justify-center lg:px-0' : '',
        ]"
        title="星标邮件"
        @click="selectMailboxView('starred')"
      >
        <Star class="size-[15px] shrink-0" />
        <span class="truncate" :class="props.collapsed ? 'lg:hidden' : ''">星标</span>
        <span
          v-if="props.starredCount"
          class="ml-auto text-[11.5px] tabular-nums text-muted-foreground"
          :class="props.collapsed ? 'lg:hidden' : ''"
        >
          {{ props.starredCount }}
        </span>
      </button>

      <button
        type="button"
        class="flex h-[34px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-[13px] transition-all"
        :class="[
          mailboxView === 'sent'
            ? 'lumina-row-selected font-medium text-foreground'
            : 'text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]',
          props.collapsed ? 'lg:mx-auto lg:size-[36px] lg:justify-center lg:px-0' : '',
        ]"
        title="已发送"
        @click="selectMailboxView('sent')"
      >
        <Send class="size-[15px] shrink-0" />
        <span class="truncate" :class="props.collapsed ? 'lg:hidden' : ''">已发送</span>
      </button>

      <button
        type="button"
        class="flex h-[34px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-[13px] transition-all"
        :class="[
          mailboxView === 'all'
            ? 'lumina-row-selected font-medium text-foreground'
            : 'text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]',
          props.collapsed ? 'lg:mx-auto lg:size-[36px] lg:justify-center lg:px-0' : '',
        ]"
        title="全部邮件"
        @click="selectMailboxView('all')"
      >
        <Inbox class="size-[15px] shrink-0" />
        <span class="truncate" :class="props.collapsed ? 'lg:hidden' : ''">全部邮件</span>
      </button>

      <button
        type="button"
        class="flex h-[34px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-[13px] text-muted-foreground transition-all hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]"
        :class="props.collapsed ? 'lg:mx-auto lg:size-[36px] lg:justify-center lg:px-0' : ''"
        title="AI 工作回顾"
        @click="emit('openAiReview'); emit('closeNavigation')"
      >
        <Sparkles class="size-[15px] shrink-0 text-amber-600 dark:text-amber-400" />
        <span class="truncate" :class="props.collapsed ? 'lg:hidden' : ''">AI 工作回顾</span>
      </button>
    </nav>

    <!-- Mailboxes List -->
    <div class="min-h-0 w-full flex-1 overflow-y-auto">
      <div
        class="px-2.5 pb-1.5 text-[11px] font-medium text-muted-foreground"
        :class="props.collapsed ? 'lg:hidden' : ''"
      >
        邮箱
      </div>
      <div class="flex flex-col gap-0.5">
        <button
          v-for="account in props.accounts"
          :key="account.id"
          type="button"
          class="flex h-[34px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-left transition-all"
          :class="[
            mailboxView === 'history' && selectedAccountId === account.id
              ? 'lumina-row-selected font-medium text-foreground'
              : 'text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]',
            props.collapsed ? 'lg:mx-auto lg:size-[36px] lg:justify-center lg:px-0' : '',
          ]"
          :title="`${account.email}${account.unreadCount ? ` (${account.unreadCount} 未读)` : ''}`"
          @click="openAccountHistory(account.id)"
        >
          <span class="size-2 shrink-0 rounded-full" :class="accountDotClass(account.id)" />
          <span
            class="min-w-0 flex-1 truncate text-[12.5px]"
            :class="props.collapsed ? 'lg:hidden' : ''"
          >
            {{ account.email }}
          </span>
          <AlertCircle
            v-if="account.lastError || account.status === 'error' || needsOAuthReconnect(account)"
            class="size-3.5 shrink-0 text-amber-600 dark:text-amber-400"
            :class="props.collapsed ? 'lg:hidden' : ''"
          />
          <span
            v-else-if="account.unreadCount"
            class="text-[11px] tabular-nums text-muted-foreground"
            :class="props.collapsed ? 'lg:hidden' : ''"
          >
            {{ account.unreadCount }}
          </span>
        </button>

        <div
          v-if="!props.accounts.length"
          class="rounded-xl border border-dashed border-border/70 px-3 py-4 text-center text-xs text-muted-foreground"
          :class="props.collapsed ? 'lg:hidden' : ''"
        >
          暂无邮箱账号
        </div>
      </div>
    </div>

    <!-- Compact Footer -->
    <div
      class="mt-2 flex w-full shrink-0 items-center justify-between gap-1 pt-2"
      :class="props.collapsed ? 'lg:flex-col lg:justify-center lg:gap-1.5' : ''"
    >
      <button
        type="button"
        class="inline-flex h-8 items-center gap-2 rounded-[9px] px-2.5 text-[12.5px] text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]"
        :class="props.collapsed ? 'lg:size-9 lg:justify-center lg:px-0' : ''"
        title="偏好设置 (⌘,)"
        @click="emit('openSettings')"
      >
        <Settings class="size-[15px] shrink-0" />
        <span :class="props.collapsed ? 'lg:hidden' : ''">偏好设置</span>
      </button>

      <div class="flex items-center gap-0.5" :class="props.collapsed ? 'lg:flex-col' : ''">
        <button
          type="button"
          class="inline-flex size-8 items-center justify-center rounded-[9px] text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]"
          :title="props.isDark ? '切换到浅色外观' : '切换到深色外观'"
          :aria-label="props.isDark ? '切换到浅色外观' : '切换到深色外观'"
          @click="emit('toggleDark', !props.isDark)"
        >
          <Sun v-if="props.isDark" class="size-[15px]" />
          <Moon v-else class="size-[15px]" />
        </button>

        <button
          type="button"
          class="inline-flex size-8 items-center justify-center rounded-[9px] text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]"
          title="退出登录"
          aria-label="退出登录"
          @click="logout"
        >
          <LogOut class="size-[15px]" />
        </button>
      </div>
    </div>
  </aside>
</template>
