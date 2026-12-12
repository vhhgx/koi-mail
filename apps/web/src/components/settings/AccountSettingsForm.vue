<script setup lang="ts">
import AccountVisibilitySwitch from './AccountVisibilitySwitch.vue'
import { Loader2, RefreshCw } from 'lucide-vue-next'
import { ACCOUNT_COLOR_PRESETS, resolveAccountColor } from '~/lib/account-appearance'
import type { AccountSettingsForm, AccountSummary, FolderItem, FoldersResponse } from '~/types/mail'

const accountSettings = defineModel<AccountSettingsForm>('accountSettings', { required: true })

const props = withDefaults(defineProps<{
  selectedAccount: AccountSummary | null
  selectedAccountId: string | null
  isSavingAccountSettings: boolean
  isAdmin?: boolean
}>(), {
  isAdmin: true,
})

const emit = defineEmits<{
  save: []
  revokeAgent: [authorizationId: string]
  updateAgentDedicated: [payload: { isAgentDedicated: boolean, defaultAgentAppId: string | null }]
}>()

const sendAuthorizations = computed(() => (
  props.selectedAccount?.agentAuthorizations?.filter((authorization) => authorization.canSend) ?? []
))

const dedicatedDefaultAgent = computed(() => {
  const account = props.selectedAccount
  if (!account?.defaultAgentAppId) return null
  return account.agentAuthorizations?.find((authorization) => authorization.agentAppId === account.defaultAgentAppId) ?? null
})

const forceRefreshFolders = ref(false)
const { data: folderData, pending: foldersPending, refresh: refreshFoldersBase } = useAsyncData<FoldersResponse>(
  'settings-account-folders',
  async () => {
    if (!props.selectedAccountId) return { folders: [] }
    const query = forceRefreshFolders.value ? '?refresh=1' : ''
    forceRefreshFolders.value = false
    return await $fetch<FoldersResponse>(`/api/accounts/${props.selectedAccountId}/folders${query}`, { timeout: 25_000 })
  },
  {
    watch: [() => props.selectedAccountId],
    default: () => ({ folders: [] }),
  },
)

function refreshFolders() {
  forceRefreshFolders.value = true
  return refreshFoldersBase()
}

const folderOptions = computed<FolderItem[]>(() => {
  const remote = folderData.value?.folders ?? []
  const known = new Set(remote.map((folder) => folder.path))
  const saved = accountSettings.value.syncFolders
    .filter((path) => !known.has(path))
    .map((path) => ({ path, name: path, flags: [], source: 'saved' }))
  return [...remote, ...saved]
})

function toggleSyncFolder(path: string) {
  const selected = accountSettings.value.syncFolders
  accountSettings.value.syncFolders = selected.includes(path)
    ? selected.filter((folder) => folder !== path)
    : [...selected, path]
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

function permissionLabels(authorization: NonNullable<NonNullable<typeof props.selectedAccount>['agentAuthorizations']>[number]) {
  const labels = []
  if (authorization.canRead) labels.push('读')
  if (authorization.canWrite) labels.push('改状态')
  if (authorization.canSend) labels.push('发信')
  if (authorization.canDelete) labels.push('删除')
  if (authorization.canDownloadAttachments) labels.push('附件')
  return labels.join(' / ') || '无能力'
}

function selectedDefaultAgentId() {
  return props.selectedAccount?.defaultAgentAppId ?? ''
}

function emitDedicatedUpdate(isAgentDedicated: boolean, defaultAgentAppId = selectedDefaultAgentId()) {
  emit('updateAgentDedicated', {
    isAgentDedicated,
    defaultAgentAppId: isAgentDedicated && defaultAgentAppId ? defaultAgentAppId : null,
  })
}

function updateDefaultAgent(event: Event) {
  emitDedicatedUpdate(true, event.target instanceof HTMLSelectElement ? event.target.value : '')
}

const effectiveColor = computed(() => {
  if (accountSettings.value.color) return accountSettings.value.color
  return props.selectedAccount ? resolveAccountColor({ id: props.selectedAccount.id, color: null }) : ACCOUNT_COLOR_PRESETS[0].value
})

const previewLabel = computed(() => (
  accountSettings.value.alias.trim()
  || props.selectedAccount?.email.split('@')[0]
  || '邮箱'
))
</script>

<template>
  <section class="flex flex-col gap-6">
    <!-- 1. Connection & Identity -->
    <div class="grid gap-2">
      <div class="px-1 text-xs font-medium text-muted-foreground">外观与连接参数</div>
      <div class="koi-inset-group grid gap-4 rounded-[13px] p-4">
        <div class="grid gap-3.5 sm:grid-cols-2">
          <label class="grid gap-1.5">
            <span class="text-xs font-medium text-foreground/85">邮箱备注名</span>
            <Input v-model="accountSettings.alias" class="h-9 rounded-[9px] bg-[var(--koi-sheet)] text-[13px]" placeholder="用于首页邮件列表与左侧栏显示" />
          </label>
          <label class="grid gap-1.5">
            <span class="text-xs font-medium text-foreground/85">发件人显示名称</span>
            <Input v-model="accountSettings.displayName" class="h-9 rounded-[9px] bg-[var(--koi-sheet)] text-[13px]" placeholder="发信时展示给收件人的名称" />
          </label>
        </div>

        <div class="grid gap-3.5 sm:grid-cols-2">
          <AccountColorPicker
            v-model="accountSettings.color"
            :fallback-color="effectiveColor"
            :preview-label="previewLabel"
          />

          <label class="grid gap-1.5">
            <span class="text-xs font-medium text-foreground/85">新密码 / 授权码</span>
            <Input v-model="accountSettings.password" type="password" autocomplete="new-password" class="h-9 rounded-[9px] bg-[var(--koi-sheet)] text-[13px]" placeholder="留空表示不修改" />
          </label>
        </div>

        <AccountVisibilitySwitch
          v-if="!props.isAdmin && typeof props.selectedAccount?.adminVisible === 'boolean'"
          v-model="accountSettings.adminVisible"
        />
        <div class="grid gap-3.5 border-t border-border/60 pt-3.5 lg:grid-cols-2">
          <!-- IMAP -->
          <div class="grid gap-3">
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold text-foreground">IMAP 收信</span>
              <button
                type="button"
                role="switch"
                :aria-checked="accountSettings.tls"
                :disabled="!props.selectedAccount"
                class="inline-flex items-center gap-2 text-xs text-muted-foreground"
                @click="accountSettings.tls = !accountSettings.tls"
              >
                <span>TLS</span>
                <span class="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors" :class="accountSettings.tls ? 'bg-primary' : 'bg-black/15 dark:bg-white/20'">
                  <span class="pointer-events-none mt-0.5 inline-block size-4 rounded-full bg-white shadow-sm transition-transform dark:bg-zinc-950" :class="accountSettings.tls ? 'translate-x-[18px]' : 'translate-x-0.5'" />
                </span>
              </button>
            </div>
            <div class="grid grid-cols-[1fr_80px] gap-2">
              <Input v-model="accountSettings.host" class="h-9 rounded-[9px] bg-[var(--koi-sheet)] text-[13px]" placeholder="IMAP 主机" />
              <Input v-model.number="accountSettings.port" type="number" class="h-9 rounded-[9px] bg-[var(--koi-sheet)] text-[13px] tabular-nums" placeholder="993" />
            </div>
            <Input v-model="accountSettings.username" class="h-9 rounded-[9px] bg-[var(--koi-sheet)] text-[13px]" placeholder="IMAP 用户名" />
          </div>

          <!-- SMTP -->
          <div class="grid gap-3">
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold text-foreground">SMTP 发信</span>
              <button
                type="button"
                role="switch"
                :aria-checked="accountSettings.smtpTls"
                :disabled="!props.selectedAccount"
                class="inline-flex items-center gap-2 text-xs text-muted-foreground"
                @click="accountSettings.smtpTls = !accountSettings.smtpTls"
              >
                <span>TLS</span>
                <span class="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors" :class="accountSettings.smtpTls ? 'bg-primary' : 'bg-black/15 dark:bg-white/20'">
                  <span class="pointer-events-none mt-0.5 inline-block size-4 rounded-full bg-white shadow-sm transition-transform dark:bg-zinc-950" :class="accountSettings.smtpTls ? 'translate-x-[18px]' : 'translate-x-0.5'" />
                </span>
              </button>
            </div>
            <div class="grid grid-cols-[1fr_80px] gap-2">
              <Input v-model="accountSettings.smtpHost" class="h-9 rounded-[9px] bg-[var(--koi-sheet)] text-[13px]" placeholder="SMTP 主机" />
              <Input v-model.number="accountSettings.smtpPort" type="number" class="h-9 rounded-[9px] bg-[var(--koi-sheet)] text-[13px] tabular-nums" placeholder="465" />
            </div>
            <Input v-model="accountSettings.smtpUsername" class="h-9 rounded-[9px] bg-[var(--koi-sheet)] text-[13px]" placeholder="SMTP 用户名" />
          </div>
        </div>

        <div class="flex justify-end border-t border-border/60 pt-3">
          <button
            type="button"
            class="inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            :disabled="!props.selectedAccountId || props.isSavingAccountSettings"
            @click="emit('save')"
          >
            <Loader2 v-if="props.isSavingAccountSettings" class="size-3.5 animate-spin" />
            {{ props.isSavingAccountSettings ? '保存中...' : '保存外观与连接' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 2. Sync Policy -->
    <div class="grid gap-2">
      <div class="flex items-center justify-between px-1">
        <span class="text-xs font-medium text-muted-foreground">同步策略</span>
        <button
          type="button"
          class="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
          :disabled="foldersPending || !props.selectedAccountId"
          @click="refreshFolders()"
        >
          <RefreshCw class="size-3" :class="foldersPending ? 'animate-spin' : ''" />
          {{ foldersPending ? '读取中' : '刷新文件夹' }}
        </button>
      </div>

      <div class="koi-inset-group divide-y divide-border/60 rounded-[13px]">
        <div class="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <label class="grid gap-1 text-xs text-muted-foreground">
            <span>首次同步天数</span>
            <Input v-model.number="accountSettings.syncInitialDays" type="number" min="1" max="3650" class="h-8 rounded-[9px] bg-[var(--koi-sheet)] text-xs tabular-nums" />
          </label>
          <label class="grid gap-1 text-xs text-muted-foreground">
            <span>单次邮件上限</span>
            <Input v-model.number="accountSettings.syncMaxMessages" type="number" min="1" max="5000" class="h-8 rounded-[9px] bg-[var(--koi-sheet)] text-xs tabular-nums" />
          </label>
          <label class="grid gap-1 text-xs text-muted-foreground">
            <span>同步间隔（分钟）</span>
            <Input v-model.number="accountSettings.syncIntervalMinutes" type="number" min="1" max="1440" class="h-8 rounded-[9px] bg-[var(--koi-sheet)] text-xs tabular-nums" placeholder="跟随全局" />
          </label>
          <label class="grid gap-1 text-xs text-muted-foreground">
            <span>正文上限（字符）</span>
            <Input v-model.number="accountSettings.syncMaxBodyChars" type="number" min="10000" max="5000000" step="10000" class="h-8 rounded-[9px] bg-[var(--koi-sheet)] text-xs tabular-nums" placeholder="跟随全局" />
          </label>
        </div>

        <div class="flex items-center justify-between gap-4 px-4 py-3">
          <div>
            <div class="text-[13px] font-medium text-foreground">自动包含特殊文件夹</div>
            <div class="text-xs text-muted-foreground">同步已发送、归档、垃圾箱与垃圾邮件文件夹</div>
          </div>
          <button
            type="button"
            role="switch"
            :aria-checked="accountSettings.syncSpecialFolders"
            class="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors"
            :class="accountSettings.syncSpecialFolders ? 'bg-primary' : 'bg-black/15 dark:bg-white/20'"
            @click="accountSettings.syncSpecialFolders = !accountSettings.syncSpecialFolders"
          >
            <span class="pointer-events-none mt-0.5 inline-block size-4 rounded-full bg-white shadow-sm transition-transform dark:bg-zinc-950" :class="accountSettings.syncSpecialFolders ? 'translate-x-[18px]' : 'translate-x-0.5'" />
          </button>
        </div>

        <div class="p-4">
          <div class="mb-2 text-xs font-medium text-muted-foreground">已选同步文件夹</div>
          <div v-if="folderOptions.length" class="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
            <button
              v-for="folder in folderOptions"
              :key="folder.path"
              type="button"
              class="rounded-full border px-2.5 py-1 text-xs transition-colors"
              :class="accountSettings.syncFolders.includes(folder.path)
                ? 'border-foreground/25 bg-primary text-primary-foreground'
                : 'border-border/70 bg-[var(--koi-sheet)] text-muted-foreground hover:text-foreground'"
              @click="toggleSyncFolder(folder.path)"
            >
              {{ folder.name || folder.path }}
            </button>
          </div>
          <div v-else class="text-xs text-muted-foreground">
            {{ foldersPending ? '正在读取远端文件夹...' : '暂时无法读取远端文件夹，已保留当前选择' }}
          </div>
        </div>
      </div>

      <div class="flex justify-end pt-1">
        <button
          type="button"
          class="inline-flex h-9 items-center gap-2 rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          :disabled="!props.selectedAccountId || props.isSavingAccountSettings"
          @click="emit('save')"
        >
          <Loader2 v-if="props.isSavingAccountSettings" class="size-3.5 animate-spin" />
          {{ props.isSavingAccountSettings ? '保存中...' : '保存设置' }}
        </button>
      </div>
    </div>

    <!-- 3. Agent Dedicated & Authorizations -->
    <div v-if="props.isAdmin" class="grid gap-2">
      <div class="px-1 text-xs font-medium text-muted-foreground">Agent 专属与授权</div>
      <div class="koi-inset-group divide-y divide-border/60 rounded-[13px]">
        <div class="flex items-center justify-between gap-4 px-4 py-3.5">
          <div>
            <div class="text-[13px] font-medium text-foreground">设为 Agent 专属邮箱</div>
            <div class="text-xs text-muted-foreground">开启后支持工单流转、SLA 跟踪与默认 Agent 绑定</div>
          </div>
          <button
            type="button"
            role="switch"
            :aria-checked="Boolean(props.selectedAccount?.isAgentDedicated)"
            :disabled="!props.selectedAccount"
            class="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors"
            :class="props.selectedAccount?.isAgentDedicated ? 'bg-primary' : 'bg-black/15 dark:bg-white/20'"
            @click="emitDedicatedUpdate(!props.selectedAccount?.isAgentDedicated)"
          >
            <span class="pointer-events-none mt-0.5 inline-block size-4 rounded-full bg-white shadow-sm transition-transform dark:bg-zinc-950" :class="props.selectedAccount?.isAgentDedicated ? 'translate-x-[18px]' : 'translate-x-0.5'" />
          </button>
        </div>

        <div v-if="props.selectedAccount?.isAgentDedicated" class="grid gap-2 px-4 py-3.5">
          <div class="flex items-center justify-between gap-4">
            <div>
              <div class="text-xs font-medium text-foreground">默认处理 Agent</div>
              <div class="text-[11.5px] text-muted-foreground">
                {{ dedicatedDefaultAgent ? `${dedicatedDefaultAgent.agentName} 未指定邮箱时默认处理此账号` : '仅已授权访问此邮箱的 Agent 可选' }}
              </div>
            </div>
            <select
              class="h-8 rounded-[9px] border border-input bg-[var(--koi-sheet)] px-2.5 text-xs text-foreground"
              :value="selectedDefaultAgentId()"
              :disabled="!props.selectedAccount?.agentAuthorizations?.length"
              @change="updateDefaultAgent"
            >
              <option value="">不指定</option>
              <option v-for="authorization in props.selectedAccount.agentAuthorizations" :key="authorization.agentAppId" :value="authorization.agentAppId">
                {{ authorization.agentName }}
              </option>
            </select>
          </div>
        </div>

        <div class="px-4 py-3.5">
          <div class="mb-2 flex items-center justify-between text-xs">
            <span class="font-medium text-foreground">已授权 Agent</span>
            <span class="text-muted-foreground">可发信 {{ sendAuthorizations.length }} / 共 {{ props.selectedAccount?.agentAuthorizations?.length ?? 0 }}</span>
          </div>

          <div v-if="!props.selectedAccount?.agentAuthorizations?.length" class="text-xs text-muted-foreground">
            当前邮箱暂未授权给任何 Agent。
          </div>

          <div v-else class="divide-y divide-border/50">
            <div
              v-for="authorization in props.selectedAccount.agentAuthorizations"
              :key="authorization.id"
              class="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-0"
            >
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2 text-xs">
                  <span class="font-medium text-foreground">{{ authorization.agentName }}</span>
                  <span v-if="authorization.isDefaultSender" class="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10.5px] text-emerald-700 dark:text-emerald-300">默认发件</span>
                  <span class="text-muted-foreground">{{ permissionLabels(authorization) }}</span>
                </div>
                <div class="mt-0.5 text-[11px] text-muted-foreground">
                  最近使用 {{ formatDate(authorization.lastUsedAt) }} · IP {{ authorization.lastUsedIp || '-' }}
                </div>
              </div>
              <button
                type="button"
                class="h-7 shrink-0 rounded-lg px-2.5 text-xs text-red-600 hover:bg-red-500/10"
                @click="emit('revokeAgent', authorization.id)"
              >
                撤销
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
