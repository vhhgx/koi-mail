<script setup lang="ts">
import {
  AlertCircle,
  Archive,
  ChevronDown,
  Contact,
  Inbox,
  LogOut,
  Mail,
  MailOpen,
  Moon,
  PanelLeftClose,
  Paperclip,
  PenLine,
  Plus,
  RefreshCw,
  Send,
  Settings,
  Sparkles,
  Star,
  Sun,
  Sunrise,
  Tag,
  X,
} from 'lucide-vue-next'
import { clearMailboxClientCache } from '~/composables/useMailbox'
import type { UserLabelItem } from '~/composables/useMailbox'
import type { AccountSummary } from '~/types/mail'
import {
  detectAccountProvider,
  getAccountSidebarLabel,
  resolveAccountColor,
} from '~/lib/account-appearance'
import { getAccountErrorSummary, hasAccountIssue } from '~/lib/account-diagnostics'

const selectedAccountId = defineModel<string | null>('selectedAccountId', { required: true })
const mailboxView = defineModel<'new' | 'all' | 'history' | 'starred' | 'sent' | 'archive'>('mailboxView', { required: true })

const props = defineProps<{
  accounts: AccountSummary[]
  selectedAccount: AccountSummary | null
  totalUnread: number
  starredCount: number
  isSyncing: boolean
  isDark: boolean
  collapsed?: boolean
  mobileOpen?: boolean
  userLabels?: UserLabelItem[]
  selectedLabel?: string | null
  activeWorkspace?: 'mail' | 'today' | 'attachments' | 'contacts'
}>()

const emit = defineEmits<{
  syncAll: []
  compose: []
  toggleDark: [value: boolean]
  toggleCollapse: []
  openSettings: []
  openAccountDiagnostics: [accountId: string]
  addAccount: []
  closeNavigation: []
  selectView: []
  openAiReview: []
  openToday: []
  openAttachments: []
  openContacts: []
  selectLabel: [name: string]
  createLabel: [payload: { name: string; color?: string }]
  deleteLabel: [name: string]
}>()

const showNewLabelInput = ref(false)
const newLabelName = ref('')
const showMoreNav = ref(false)
const isMoreNavActive = computed(() =>
  (props.activeWorkspace === 'mail' && !props.selectedLabel && mailboxView.value === 'sent')
  || props.activeWorkspace === 'attachments'
  || props.activeWorkspace === 'contacts',
)
const deleteLabelPopover = ref<{ name: string; left: number; top: number } | null>(null)

function openDeleteLabelPopover(event: MouseEvent, name: string) {
  const target = event.currentTarget as HTMLElement | null
  if (!target) {
    emit('deleteLabel', name)
    return
  }
  const rawZoom = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--lumina-font-scale').trim())
  const scale = Number.isFinite(rawZoom) && rawZoom > 0 ? rawZoom : 1
  const rect = target.getBoundingClientRect()
  const vw = window.innerWidth / scale
  const vh = window.innerHeight / scale
  const cardW = 210
  const cardH = 84
  let left = rect.right / scale + 10
  if (left + cardW > vw - 8) {
    left = Math.max(8, rect.left / scale - cardW - 10)
  }
  const top = Math.min(Math.max(cardH / 2 + 8, (rect.top + rect.height / 2) / scale), vh - cardH / 2 - 8)
  deleteLabelPopover.value = { name, left, top }
}

function confirmDeleteLabelPopover() {
  if (!deleteLabelPopover.value) return
  const name = deleteLabelPopover.value.name
  deleteLabelPopover.value = null
  emit('deleteLabel', name)
}

function submitNewLabel() {
  const trimmed = newLabelName.value.trim()
  if (!trimmed) return
  emit('createLabel', { name: trimmed })
  newLabelName.value = ''
  showNewLabelInput.value = false
}

const { data: authData } = useFetch<{ user: { role?: string } | null, setupRequired: boolean }>('/api/auth/me', {
  key: 'mail-sidebar-auth',
  default: () => ({ user: null, setupRequired: false }),
})
const isAdmin = computed(() => authData.value?.user?.role === 'admin')
const router = useRouter()

function selectMailboxView(view: 'new' | 'all' | 'starred' | 'sent' | 'archive') {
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

function accountTooltip(account: AccountSummary) {
  const provider = detectAccountProvider(account)
  const parts = [`${account.email} (${provider.label})`]
  if (hasAccountIssue(account) || needsOAuthReconnect(account)) {
    const errSummary = getAccountErrorSummary(account)
    parts.push(`需检查：${errSummary || '点击查看诊断'}`)
  } else if (account.unreadCount) {
    parts.push(`${account.unreadCount} 封未读`)
  }
  return parts.join(' · ')
}

async function logout() {
  try {
    await $fetch('/api/auth/logout', { method: 'POST' })
  } catch {
    // Session may already be expired; still clear client state and redirect.
  } finally {
    clearMailboxClientCache()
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
        <AppTooltip content="同步全部邮箱">
          <button
            type="button"
            class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]"
            :disabled="props.isSyncing"
            aria-label="同步全部邮箱"
            @click="emit('syncAll')"
          >
            <RefreshCw class="size-3.5" :class="props.isSyncing ? 'animate-spin' : ''" />
          </button>
        </AppTooltip>
        <AppTooltip content="收起侧边栏 ([)">
          <button
            type="button"
            class="hidden size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06] lg:inline-flex"
            aria-label="收起侧边栏"
            @click="emit('toggleCollapse')"
          >
            <PanelLeftClose class="size-3.5" />
          </button>
        </AppTooltip>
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
    <nav class="mb-4 flex w-full shrink-0 flex-col gap-0.5">
      <button
        type="button"
        class="flex h-[34px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-[13px] transition-all"
        :class="[
          props.activeWorkspace === 'today'
            ? 'lumina-row-selected font-medium text-foreground'
            : 'text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]',
          props.collapsed ? 'lg:mx-auto lg:size-[36px] lg:justify-center lg:px-0' : '',
        ]"
        @click="emit('openToday'); emit('closeNavigation')"
      >
        <Sunrise class="size-[15px] shrink-0 text-amber-600 dark:text-amber-400" />
        <span class="truncate" :class="props.collapsed ? 'lg:hidden' : ''">工作台</span>
        <span
          v-if="props.totalUnread"
          class="ml-auto text-[11.5px] tabular-nums"
          :class="[
            props.activeWorkspace === 'today' ? 'font-semibold text-foreground' : 'text-muted-foreground',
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
          props.activeWorkspace === 'mail' && !props.selectedLabel && mailboxView === 'all'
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
        class="flex h-[34px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-[13px] transition-all"
        :class="[
          props.activeWorkspace === 'mail' && !props.selectedLabel && mailboxView === 'starred'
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
          props.activeWorkspace === 'mail' && !props.selectedLabel && mailboxView === 'archive'
            ? 'lumina-row-selected font-medium text-foreground'
            : 'text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]',
          props.collapsed ? 'lg:mx-auto lg:size-[36px] lg:justify-center lg:px-0' : '',
        ]"
        title="归档邮件"
        @click="selectMailboxView('archive')"
      >
        <Archive class="size-[15px] shrink-0" />
        <span class="truncate" :class="props.collapsed ? 'lg:hidden' : ''">归档</span>
      </button>

      <!-- Collapsible More Navigation (Sent, Attachments, Contacts) -->
      <button
        type="button"
        class="flex h-[34px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-[13px] transition-all"
        :class="[
          isMoreNavActive && !showMoreNav
            ? 'lumina-row-selected font-medium text-foreground'
            : 'text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]',
          props.collapsed ? 'lg:mx-auto lg:size-[36px] lg:justify-center lg:px-0' : '',
        ]"
        :aria-expanded="showMoreNav"
        @click="showMoreNav = !showMoreNav"
      >
        <ChevronDown
          class="size-[15px] shrink-0 transition-transform duration-150"
          :class="showMoreNav ? 'rotate-180' : ''"
        />
        <span class="truncate" :class="props.collapsed ? 'lg:hidden' : ''">更多</span>
      </button>

      <div
        v-if="showMoreNav"
        class="flex flex-col gap-0.5"
        :class="props.collapsed ? '' : 'pl-3'"
      >
        <button
          type="button"
          class="flex h-[32px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-[12.5px] transition-all"
          :class="[
            props.activeWorkspace === 'mail' && !props.selectedLabel && mailboxView === 'sent'
              ? 'lumina-row-selected font-medium text-foreground'
              : 'text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]',
            props.collapsed ? 'lg:mx-auto lg:size-[34px] lg:justify-center lg:px-0' : '',
          ]"
          title="已发送"
          @click="selectMailboxView('sent')"
        >
          <Send class="size-[14px] shrink-0" />
          <span class="truncate" :class="props.collapsed ? 'lg:hidden' : ''">已发送</span>
        </button>

        <button
          type="button"
          class="flex h-[32px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-[12.5px] transition-all"
          :class="[
            props.activeWorkspace === 'attachments'
              ? 'lumina-row-selected font-medium text-foreground'
              : 'text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]',
            props.collapsed ? 'lg:mx-auto lg:size-[34px] lg:justify-center lg:px-0' : '',
          ]"
          @click="emit('openAttachments'); emit('closeNavigation')"
        >
          <Paperclip class="size-[14px] shrink-0" />
          <span class="truncate" :class="props.collapsed ? 'lg:hidden' : ''">全部附件</span>
        </button>

        <button
          type="button"
          class="flex h-[32px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-[12.5px] transition-all"
          :class="[
            props.activeWorkspace === 'contacts'
              ? 'lumina-row-selected font-medium text-foreground'
              : 'text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]',
            props.collapsed ? 'lg:mx-auto lg:size-[34px] lg:justify-center lg:px-0' : '',
          ]"
          @click="emit('openContacts'); emit('closeNavigation')"
        >
          <Contact class="size-[14px] shrink-0" />
          <span class="truncate" :class="props.collapsed ? 'lg:hidden' : ''">联系人</span>
        </button>
      </div>
    </nav>

    <!-- Fixed Mailboxes List + Independently Scrollable Labels -->
    <div class="flex min-h-0 w-full flex-1 flex-col overflow-hidden">
      <div class="shrink-0">
        <div
          class="px-2.5 pb-1.5 text-[11px] font-medium text-muted-foreground"
          :class="props.collapsed ? 'lg:hidden' : ''"
        >
          邮箱
        </div>
        <div class="flex max-h-[38vh] flex-col gap-0.5 overflow-y-auto">
        <AppTooltip
          v-for="account in props.accounts"
          :key="account.id"
          :content="accountTooltip(account)"
          side="right"
        >
          <button
            type="button"
            class="flex h-[36px] w-full items-center gap-2 rounded-[9px] px-2.5 text-left transition-all"
            :class="[
              mailboxView === 'history' && selectedAccountId === account.id
                ? 'lumina-row-selected font-medium text-foreground'
                : 'text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]',
              props.collapsed ? 'lg:mx-auto lg:size-[36px] lg:justify-center lg:px-0' : '',
            ]"
            @click="openAccountHistory(account.id)"
          >
            <span class="relative inline-flex shrink-0 items-center justify-center">
              <ProviderIcon
                :provider-key="detectAccountProvider(account).key"
                size="sm"
              />
              <span
                class="absolute -bottom-0.5 -right-0.5 size-2 rounded-full ring-[1.5px] ring-[var(--lumina-canvas-elevated)] lg:ring-[var(--lumina-canvas)]"
                :style="{ backgroundColor: resolveAccountColor(account) }"
              />
            </span>
            <span
              class="min-w-0 flex-1 truncate text-[12.5px]"
              :class="props.collapsed ? 'lg:hidden' : ''"
            >
              {{ getAccountSidebarLabel(account) }}
            </span>
            <AppTooltip
              v-if="hasAccountIssue(account) || needsOAuthReconnect(account)"
              :content="`需检查：${getAccountErrorSummary(account)}（点击查看排查指引）`"
              side="right"
            >
              <span
                role="button"
                tabindex="0"
                class="inline-flex size-5 shrink-0 items-center justify-center rounded text-amber-600 transition-colors hover:bg-amber-500/15 dark:text-amber-400"
                :class="props.collapsed ? 'lg:hidden' : ''"
                @click.stop="emit('openAccountDiagnostics', account.id)"
                @keydown.enter.stop="emit('openAccountDiagnostics', account.id)"
              >
                <AlertCircle class="size-3.5" />
              </span>
            </AppTooltip>
            <span
              v-else-if="account.unreadCount"
              class="text-[11px] tabular-nums text-muted-foreground"
              :class="props.collapsed ? 'lg:hidden' : ''"
            >
              {{ account.unreadCount }}
            </span>
          </button>
        </AppTooltip>

        <div
          v-if="!props.accounts.length"
          class="rounded-xl border border-dashed border-border/70 px-3 py-4 text-center text-xs text-muted-foreground"
          :class="props.collapsed ? 'lg:hidden' : ''"
        >
          暂无邮箱账号
        </div>

        <AppTooltip content="添加邮箱" side="right" :disabled="!props.collapsed">
          <button
            type="button"
            class="mt-1 flex h-[34px] w-full items-center gap-2 rounded-[9px] border border-dashed border-border/75 px-2.5 text-left text-[12px] text-muted-foreground transition-colors hover:border-foreground/30 hover:bg-black/[0.035] hover:text-foreground dark:hover:bg-white/[0.05]"
            :class="props.collapsed ? 'lg:mx-auto lg:size-[36px] lg:justify-center lg:px-0' : ''"
            @click="emit('addAccount'); emit('closeNavigation')"
          >
            <Plus class="size-3.5 shrink-0" />
            <span class="truncate" :class="props.collapsed ? 'lg:hidden' : ''">添加邮箱</span>
          </button>
        </AppTooltip>
        </div>
      </div>

      <!-- Labels Section (Independently Scrollable) -->
      <div class="mt-4 flex min-h-0 flex-1 flex-col overflow-hidden" :class="props.collapsed ? 'lg:hidden' : ''">
        <div class="flex shrink-0 items-center justify-between px-2.5 pb-1.5">
          <span class="text-[11px] font-medium text-muted-foreground">标签</span>
          <button
            type="button"
            class="inline-flex size-5 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
            aria-label="新建标签"
            @click="showNewLabelInput = !showNewLabelInput"
          >
            <Plus class="size-3.5" />
          </button>
        </div>

        <form v-if="showNewLabelInput" class="mb-1.5 flex shrink-0 items-center gap-1 px-1" @submit.prevent="submitNewLabel">
          <input
            v-model="newLabelName"
            type="text"
            maxlength="32"
            class="h-7 min-w-0 flex-1 rounded-lg border border-border/80 bg-[var(--lumina-sheet)] px-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-foreground/30 focus:outline-none"
            placeholder="输入标签名回车"
            @keydown.esc.stop="showNewLabelInput = false"
          >
          <button
            type="submit"
            class="inline-flex h-7 shrink-0 items-center rounded-lg bg-primary px-2 text-[11px] font-medium text-primary-foreground"
          >
            添加
          </button>
        </form>

        <div v-if="props.userLabels?.length" class="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto py-0.5 pr-1">
          <div
            v-for="label in props.userLabels"
            :key="label.name"
            class="group flex h-9 shrink-0 w-full items-center gap-2.5 rounded-[10px] px-2.5 text-[13px] transition-all"
            :class="props.activeWorkspace === 'mail' && props.selectedLabel === label.name
              ? 'lumina-row-selected font-medium text-foreground'
              : 'text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]'"
          >
            <button
              type="button"
              class="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              @click="emit('selectLabel', label.name); emit('closeNavigation')"
            >
              <Tag class="size-3.5 shrink-0 opacity-75" :style="label.color ? { color: label.color } : undefined" />
              <span class="truncate">{{ label.name }}</span>
            </button>
            <span class="rounded-full bg-black/[0.045] px-1.5 py-0.5 text-[10.5px] tabular-nums text-muted-foreground group-hover:hidden dark:bg-white/[0.07]">
              {{ label.count }}
            </span>
            <button
              type="button"
              class="size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-black/[0.06] hover:text-destructive dark:hover:bg-white/[0.08]"
              :class="deleteLabelPopover?.name === label.name ? 'inline-flex bg-black/[0.06] text-destructive dark:bg-white/[0.08]' : 'hidden group-hover:inline-flex'"
              aria-label="删除标签"
              @click.stop="openDeleteLabelPopover($event, label.name)"
            >
              <X class="size-3" />
            </button>
          </div>
        </div>
        <div v-else-if="!showNewLabelInput" class="px-2.5 py-1 text-[11.5px] text-muted-foreground/70">
          暂无标签，点击右上角 + 创建
        </div>
      </div>
    </div>

    <!-- Compact Footer -->
    <div
      class="mt-2 flex w-full shrink-0 items-center justify-between gap-1 pt-2"
      :class="props.collapsed ? 'lg:flex-col lg:justify-center lg:gap-1.5' : ''"
    >
      <AppTooltip content="偏好设置 (⌘,)" :side="props.collapsed ? 'right' : 'top'">
        <button
          type="button"
          class="inline-flex h-8 items-center gap-2 rounded-[9px] px-2.5 text-[12.5px] text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]"
          :class="props.collapsed ? 'lg:size-9 lg:justify-center lg:px-0' : ''"
          @click="emit('openSettings')"
        >
          <Settings class="size-[15px] shrink-0" />
          <span :class="props.collapsed ? 'lg:hidden' : ''">偏好设置</span>
        </button>
      </AppTooltip>

      <div class="flex items-center gap-0.5" :class="props.collapsed ? 'lg:flex-col' : ''">
        <AppTooltip :content="props.isDark ? '切换到浅色外观' : '切换到深色外观'" :side="props.collapsed ? 'right' : 'top'">
          <button
            type="button"
            class="inline-flex size-8 items-center justify-center rounded-[9px] text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]"
            :aria-label="props.isDark ? '切换到浅色外观' : '切换到深色外观'"
            @click="emit('toggleDark', !props.isDark)"
          >
            <Sun v-if="props.isDark" class="size-[15px]" />
            <Moon v-else class="size-[15px]" />
          </button>
        </AppTooltip>

        <AppTooltip content="退出登录" :side="props.collapsed ? 'right' : 'top'">
          <button
            type="button"
            class="inline-flex size-8 items-center justify-center rounded-[9px] text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.055]"
            aria-label="退出登录"
            @click="logout"
          >
            <LogOut class="size-[15px]" />
          </button>
        </AppTooltip>
      </div>
    </div>

    <!-- Lightweight Right-Side Delete Label Popover -->
    <Teleport to="body">
      <div
        v-if="deleteLabelPopover"
        class="fixed inset-0 z-50"
        @click="deleteLabelPopover = null"
        @contextmenu.prevent="deleteLabelPopover = null"
      >
        <div
          class="fixed w-[210px] -translate-y-1/2 rounded-xl border border-border bg-[var(--lumina-sheet)] p-3 shadow-[var(--lumina-shadow-float)]"
          :style="{ left: `${deleteLabelPopover.left}px`, top: `${deleteLabelPopover.top}px` }"
          @click.stop
        >
          <div class="text-xs font-medium text-foreground">
            删除标签「{{ deleteLabelPopover.name }}」？
          </div>
          <div class="mt-0.5 text-[11px] text-muted-foreground">
            仅移除标签，不会删除邮件。
          </div>
          <div class="mt-2.5 flex justify-end gap-1.5">
            <button
              type="button"
              class="h-6 rounded-md px-2 text-[11px] text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
              @click="deleteLabelPopover = null"
            >
              取消
            </button>
            <button
              type="button"
              class="h-6 rounded-md bg-destructive px-2.5 text-[11px] font-medium text-destructive-foreground transition-opacity hover:opacity-90"
              @click="confirmDeleteLabelPopover"
            >
              删除
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </aside>
</template>
