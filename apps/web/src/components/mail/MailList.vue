<script setup lang="ts">
import { Archive, CheckSquare2, Inbox, List, Loader2, MailOpen, Paperclip, Square, Star, Trash2 } from 'lucide-vue-next'
import { formatEmailDate } from '~/composables/useMailFormatters'
import type { AccountSummary, EmailListItem, FolderItem } from '~/types/mail'

const props = defineProps<{
  viewTitle: string
  mailboxView: 'new' | 'all' | 'history' | 'starred' | 'sent'
  folders: FolderItem[]
  dedicatedAgentAccounts: AccountSummary[]
  visibleEmails: EmailListItem[]
  selectedEmailId: string | null
  selectedBatchEmailIds: Set<string>
  accountsPending: boolean
  emailsPending: boolean
  isRefreshingBootCache: boolean
}>()

const selectedFolder = defineModel<string>('selectedFolder', { required: true })
const agentQueueFilters = defineModel<{
  status: 'all' | 'open' | 'in_progress' | 'waiting' | 'closed'
  assignee: string
  assignedOnly: boolean
  sort: 'date_desc' | 'sla_asc' | 'sla_desc'
}>('agentQueueFilters', { required: true })
const selectedAssignAccountId = ref('')
const batchTicketStatus = ref<'open' | 'in_progress' | 'waiting' | 'closed'>('in_progress')
const batchTicketAssignee = ref('')
const batchTicketSlaAt = ref('')
const batchTicketClosedReason = ref('')

const emit = defineEmits<{
  selectEmail: [email: EmailListItem]
  toggleBatchEmail: [email: EmailListItem]
  clearBatchSelection: []
  batchOperation: [action: 'mark-read' | 'mark-unread' | 'flag' | 'unflag' | 'archive' | 'delete']
  batchTicketOperation: [payload: {
    status: 'open' | 'in_progress' | 'waiting' | 'closed'
    assignee?: string | null
    closedReason?: string | null
    slaAt?: string | null
  }]
  assignToAgentMailbox: [accountId: string]
  emailOperation: [email: EmailListItem, action: 'mark-read' | 'mark-unread' | 'flag' | 'unflag' | 'archive' | 'delete']
  openNavigation: []
}>()

watch(() => props.dedicatedAgentAccounts, (accounts) => {
  if (!accounts.length) {
    selectedAssignAccountId.value = ''
    return
  }
  if (!selectedAssignAccountId.value || !accounts.some((account) => account.id === selectedAssignAccountId.value)) {
    selectedAssignAccountId.value = accounts[0].id
  }
}, { immediate: true })

const accentClasses = ['bg-indigo-500', 'bg-emerald-500', 'bg-rose-500', 'bg-sky-500', 'bg-amber-500']
const avatarClasses = ['bg-zinc-800', 'bg-blue-500', 'bg-emerald-500', 'bg-rose-500', 'bg-amber-500']

function hashValue(value: string) {
  return [...value].reduce((sum, char) => sum + char.charCodeAt(0), 0)
}

function accountDotClass(accountId: string) {
  return accentClasses[hashValue(accountId) % accentClasses.length]
}

function avatarClass(email: EmailListItem) {
  return avatarClasses[hashValue(correspondent(email) || email.id) % avatarClasses.length]
}

function avatarLabel(email: EmailListItem) {
  return (correspondent(email) || '?').trim().slice(0, 1).toUpperCase()
}

function correspondent(email: EmailListItem) {
  return props.mailboxView === 'sent'
    ? email.to
    : email.fromName || email.fromAddress
}

function folderLabel(folder: FolderItem) {
  const roleMap: Record<string, string> = {
    inbox: '收件箱',
    sent: '已发送',
    drafts: '草稿',
    trash: '已删除',
    junk: '垃圾邮件',
    archive: '归档',
    all: '所有邮件',
  }

  return roleMap[folder.role ?? ''] ?? folder.name ?? folder.path
}

function ticketStatusLabel(status?: string | null) {
  const statusMap: Record<string, string> = {
    open: '待处理',
    in_progress: '处理中',
    waiting: '等待回复',
    closed: '已关闭',
  }
  return status ? statusMap[status] ?? status : ''
}

function ticketStatusClass(status?: string | null) {
  if (status === 'closed') return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200'
  if (status === 'waiting') return 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-200'
  if (status === 'in_progress') return 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-200'
  return 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200'
}

function formatSla(value?: string | null) {
  if (!value) return ''
  return `SLA ${formatEmailDate(value)}`
}

function submitBatchTicketOperation() {
  emit('batchTicketOperation', {
    status: batchTicketStatus.value,
    assignee: batchTicketAssignee.value.trim() || undefined,
    closedReason: batchTicketStatus.value === 'closed' ? batchTicketClosedReason.value.trim() || null : null,
    slaAt: batchTicketSlaAt.value ? new Date(batchTicketSlaAt.value).toISOString() : undefined,
  })
}

const hasVisibleContent = computed(() => props.visibleEmails.length > 0)
const isLoadingWithoutContent = computed(() => (props.accountsPending || props.emailsPending) && !hasVisibleContent.value)
const isRefreshingWithContent = computed(() => (props.accountsPending || props.emailsPending) && hasVisibleContent.value)
</script>

<template>
  <section class="glass bento-card flex h-full min-h-0 w-full flex-col overflow-hidden lg:w-[380px] lg:shrink-0">
    <div class="shrink-0 border-b border-slate-100 p-5 pb-3 dark:border-white/10">
      <div class="mb-3 flex items-center justify-between gap-3">
        <div class="flex min-w-0 items-center gap-2">
          <Button variant="ghost" size="icon" class="size-8 shrink-0 rounded-md lg:hidden" aria-label="打开邮箱导航" @click="emit('openNavigation')">
            <List class="size-4" />
          </Button>
          <h2 class="truncate text-lg font-semibold">{{ viewTitle }}</h2>
        </div>
        <div
          v-if="isRefreshingWithContent"
          class="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-muted-foreground dark:bg-white/10"
        >
          <Loader2 class="size-3 animate-spin" />
          <span>{{ props.isRefreshingBootCache ? '恢复后刷新' : '后台刷新' }}</span>
        </div>
      </div>
      <div v-if="mailboxView !== 'sent'" class="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        <button
          class="inline-flex h-8 shrink-0 items-center rounded-md px-3 text-xs font-medium transition-colors"
          :class="selectedFolder === 'all' ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300' : 'text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-white/10'"
          type="button"
          @click="selectedFolder = 'all'"
        >
          全部
        </button>
        <button
          v-for="folder in props.folders"
          :key="folder.path"
          class="inline-flex h-8 max-w-32 shrink-0 items-center rounded-md px-3 text-xs font-medium transition-colors"
          :class="selectedFolder === folder.path ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300' : 'text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-white/10'"
          type="button"
          :title="folder.name || folder.path"
          @click="selectedFolder = folder.path"
        >
          <span class="truncate">{{ folderLabel(folder) }}</span>
        </button>
      </div>
      <div v-if="props.dedicatedAgentAccounts.length" class="mt-3 grid gap-2 rounded-lg border border-border/60 bg-slate-50 p-2 dark:bg-white/5">
        <div class="grid grid-cols-2 gap-2">
          <select v-model="agentQueueFilters.status" class="h-8 min-w-0 rounded-md border border-input bg-background px-2 text-xs">
            <option value="all">全部状态</option>
            <option value="open">待处理</option>
            <option value="in_progress">处理中</option>
            <option value="waiting">等待回复</option>
            <option value="closed">已关闭</option>
          </select>
          <select v-model="agentQueueFilters.sort" class="h-8 min-w-0 rounded-md border border-input bg-background px-2 text-xs">
            <option value="date_desc">按时间</option>
            <option value="sla_asc">SLA 最近</option>
            <option value="sla_desc">SLA 最远</option>
          </select>
        </div>
        <div class="flex items-center gap-2">
          <Input v-model="agentQueueFilters.assignee" class="h-8 min-w-0 flex-1 rounded-md bg-background text-xs" placeholder="筛选处理人" />
          <label class="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-border bg-background px-2 text-xs text-muted-foreground">
            <input v-model="agentQueueFilters.assignedOnly" class="size-3.5" type="checkbox">
            分派副本
          </label>
        </div>
      </div>
    </div>

    <ScrollArea class="min-h-0 flex-1">
      <div class="flex flex-col gap-2 p-3">
        <div v-if="props.selectedBatchEmailIds.size" class="sticky top-0 z-10 grid gap-2 rounded-lg border border-indigo-500/20 bg-background/95 p-3 shadow-sm">
          <div class="flex items-center justify-between gap-2 text-xs">
            <span class="font-medium">已选择 {{ props.selectedBatchEmailIds.size }} 封</span>
            <Button variant="ghost" class="h-7 rounded-lg px-2 text-xs" @click="$emit('clearBatchSelection')">取消</Button>
          </div>
          <div class="grid grid-cols-3 gap-2">
            <Button variant="outline" class="h-8 rounded-lg px-2 text-xs" @click="$emit('batchOperation', 'mark-read')">已读</Button>
            <Button variant="outline" class="h-8 rounded-lg px-2 text-xs" @click="$emit('batchOperation', 'mark-unread')">未读</Button>
            <Button variant="outline" class="h-8 rounded-lg px-2 text-xs" @click="$emit('batchOperation', 'flag')">
              <Star class="h-3.5 w-3.5" />
              星标
            </Button>
            <Button variant="outline" class="h-8 rounded-lg px-2 text-xs" @click="$emit('batchOperation', 'unflag')">取消星标</Button>
            <Button variant="outline" class="h-8 rounded-lg px-2 text-xs" @click="$emit('batchOperation', 'archive')">
              <Archive class="h-3.5 w-3.5" />
              归档
            </Button>
            <Button variant="outline" class="h-8 rounded-lg px-2 text-xs text-destructive" @click="$emit('batchOperation', 'delete')">
              <Trash2 class="h-3.5 w-3.5" />
              删除
            </Button>
          </div>
          <div v-if="props.dedicatedAgentAccounts.length" class="grid gap-2 border-t border-border/60 pt-2">
            <div class="grid gap-2">
              <div class="grid grid-cols-2 gap-2">
                <select v-model="batchTicketStatus" class="h-8 min-w-0 rounded-lg border border-input bg-background px-2 text-xs">
                  <option value="open">待处理</option>
                  <option value="in_progress">处理中</option>
                  <option value="waiting">等待回复</option>
                  <option value="closed">已关闭</option>
                </select>
                <Input v-model="batchTicketAssignee" class="h-8 min-w-0 rounded-lg bg-background text-xs" placeholder="处理人可选" />
              </div>
              <div class="flex items-center gap-2">
                <Input v-model="batchTicketSlaAt" class="h-8 min-w-0 flex-1 rounded-lg bg-background text-xs" type="datetime-local" />
                <Button variant="outline" class="h-8 shrink-0 rounded-lg px-2 text-xs" @click="submitBatchTicketOperation">
                  改状态
                </Button>
              </div>
              <Input
                v-if="batchTicketStatus === 'closed'"
                v-model="batchTicketClosedReason"
                class="h-8 rounded-lg bg-background text-xs"
                placeholder="关闭原因"
              />
            </div>
            <div class="flex items-center gap-2">
              <select v-model="selectedAssignAccountId" class="h-8 min-w-0 flex-1 rounded-lg border border-input bg-background px-2 text-xs">
                <option
                  v-for="account in props.dedicatedAgentAccounts"
                  :key="account.id"
                  :value="account.id"
                >
                  {{ account.displayName || account.email }}
                </option>
              </select>
              <Button
                variant="outline"
                class="h-8 shrink-0 rounded-lg px-2 text-xs"
                :disabled="!selectedAssignAccountId"
                @click="$emit('assignToAgentMailbox', selectedAssignAccountId)"
              >
                分派
              </Button>
            </div>
            <div class="text-[11px] leading-4 text-muted-foreground">
              复制到专属 Agent 邮箱的收件箱，供默认 Agent 后续处理。
            </div>
          </div>
        </div>

        <div v-if="isLoadingWithoutContent" class="grid gap-2">
          <div
            v-for="item in 6"
            :key="item"
            class="rounded-lg border border-transparent p-3.5"
          >
            <div class="mb-3 flex items-center gap-2">
              <div class="size-6 rounded-full bg-slate-200 dark:bg-white/10" />
              <div class="h-3 w-28 rounded bg-slate-200 dark:bg-white/10" />
              <div class="ml-auto h-3 w-12 rounded bg-slate-200 dark:bg-white/10" />
            </div>
            <div class="ml-14 h-3 w-4/5 rounded bg-slate-200 dark:bg-white/10" />
            <div class="ml-14 mt-3 h-3 w-2/3 rounded bg-slate-100 dark:bg-white/5" />
          </div>
        </div>

        <template v-else>
          <div v-if="!visibleEmails.length" class="flex h-56 flex-col items-center justify-center rounded-lg border border-dashed border-border/70 px-6 text-center">
            <Inbox class="mb-3 size-8 text-muted-foreground" />
            <div class="text-sm font-medium">暂无邮件</div>
            <p class="mt-1 text-pretty text-xs text-muted-foreground">
              {{ mailboxView === 'history' ? '当前邮箱或文件夹里没有可展示的历史邮件。' : mailboxView === 'sent' ? '尚未同步到已发送邮件。' : '当前视图没有可展示的邮件。' }}
            </p>
          </div>

          <div
            v-for="email in visibleEmails"
            :key="email.id"
            class="mail-card group relative cursor-pointer rounded-lg border p-3.5 text-left transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-ring"
            :class="selectedEmailId === email.id ? 'border-indigo-500/20 bg-indigo-50 dark:bg-indigo-500/10' : 'border-transparent hover:border-border hover:bg-slate-100 dark:hover:bg-white/5'"
            role="button"
            tabindex="0"
            @click="$emit('selectEmail', email)"
            @keydown.enter="$emit('selectEmail', email)"
          >
            <div class="mail-card-header mb-1.5 flex items-center justify-between gap-3">
              <div class="flex min-w-0 items-center gap-2">
                <button
                  class="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-white hover:text-foreground dark:hover:bg-white/10"
                  type="button"
                  aria-label="选择邮件"
                  @click.stop="$emit('toggleBatchEmail', email)"
                >
                  <CheckSquare2 v-if="props.selectedBatchEmailIds.has(email.id)" class="size-4 text-indigo-500" />
                  <Square v-else class="size-4" />
                </button>
                <span class="flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white" :class="avatarClass(email)">
                  {{ avatarLabel(email) }}
                </span>
                <span class="truncate text-[13px]" :class="email.isRead ? 'text-muted-foreground' : 'font-semibold text-foreground'">
                  {{ mailboxView === 'sent' ? `发给 ${correspondent(email)}` : correspondent(email) }}
                </span>
              </div>
              <div class="flex shrink-0 items-center gap-2 text-xs tabular-nums text-muted-foreground">
                <div v-if="mailboxView === 'history' && (email.isFlagged || email.hasAttachment)" class="mail-card-status-icons flex items-center gap-1.5">
                  <Star v-if="email.isFlagged" class="size-3.5 fill-current text-amber-500" />
                  <Paperclip v-if="email.hasAttachment" class="size-3.5" />
                </div>
                {{ formatEmailDate(email.date) }}
              </div>
            </div>

            <h3 class="mail-card-subject mb-1 truncate pl-14 text-[13px]" :class="email.isRead ? 'font-medium text-muted-foreground' : 'font-semibold text-foreground'">
              {{ email.subject }}
            </h3>

            <div v-if="mailboxView !== 'history'" class="mail-card-account-row mt-2 flex items-center justify-between gap-3 pl-14">
              <div class="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                <span class="size-2 shrink-0 rounded-full" :class="accountDotClass(email.accountId)" />
                <span class="truncate">{{ email.account.email }}</span>
              </div>
              <div class="mail-card-status-icons flex shrink-0 items-center gap-2 text-muted-foreground">
                <Star v-if="email.isFlagged" class="size-3.5 fill-current text-amber-500" />
                <Paperclip v-if="email.hasAttachment" class="size-3.5" />
              </div>
            </div>

            <div
              v-if="email.agentTicketStatus || email.agentTicketAssignee || email.agentTicketSlaAt"
              class="mt-2 flex min-w-0 flex-wrap items-center gap-1.5 pl-14 text-[10px]"
            >
              <span v-if="email.agentTicketStatus" class="rounded-md px-1.5 py-0.5 font-medium" :class="ticketStatusClass(email.agentTicketStatus)">
                {{ ticketStatusLabel(email.agentTicketStatus) }}
              </span>
              <span v-if="email.agentTicketAssignee" class="rounded-md bg-white px-1.5 py-0.5 text-muted-foreground dark:bg-white/10">
                {{ email.agentTicketAssignee }}
              </span>
              <span v-if="email.agentTicketSlaAt" class="rounded-md bg-white px-1.5 py-0.5 text-muted-foreground dark:bg-white/10">
                {{ formatSla(email.agentTicketSlaAt) }}
              </span>
            </div>

            <div class="absolute right-3 top-3 hidden items-center gap-1 rounded-md border border-border bg-white p-1 shadow-sm group-hover:flex dark:bg-zinc-950">
              <button
                class="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-amber-50 hover:text-amber-600 dark:hover:bg-amber-500/10"
                type="button"
                :aria-label="email.isFlagged ? '取消星标' : '标为星标'"
                @click.stop="$emit('emailOperation', email, email.isFlagged ? 'unflag' : 'flag')"
              >
                <Star class="size-4" :class="email.isFlagged ? 'fill-current text-amber-500' : ''" />
              </button>
              <button
                class="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-white/10"
                type="button"
                :aria-label="email.isRead ? '标为未读' : '标为已读'"
                @click.stop="$emit('emailOperation', email, email.isRead ? 'mark-unread' : 'mark-read')"
              >
                <MailOpen class="size-4" />
              </button>
              <button
                class="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-slate-100 hover:text-foreground dark:hover:bg-white/10"
                type="button"
                aria-label="归档"
                @click.stop="$emit('emailOperation', email, 'archive')"
              >
                <Archive class="size-4" />
              </button>
              <button
                class="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
                type="button"
                aria-label="删除"
                @click.stop="$emit('emailOperation', email, 'delete')"
              >
                <Trash2 class="size-4" />
              </button>
            </div>
          </div>
        </template>
      </div>
    </ScrollArea>
  </section>
</template>
