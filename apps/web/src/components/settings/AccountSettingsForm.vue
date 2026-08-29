<script setup lang="ts">
import { Settings, SlidersHorizontal } from 'lucide-vue-next'
import type { AccountSettingsForm, AccountSummary, FolderItem, FoldersResponse } from '~/types/mail'

const accountSettings = defineModel<AccountSettingsForm>('accountSettings', { required: true })

const props = defineProps<{
  selectedAccount: AccountSummary | null
  selectedAccountId: string | null
  isSavingAccountSettings: boolean
}>()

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

const { data: folderData, pending: foldersPending, refresh: refreshFolders } = await useAsyncData<FoldersResponse>(
  'settings-account-folders',
  async () => props.selectedAccountId
    ? await $fetch<FoldersResponse>(`/api/accounts/${props.selectedAccountId}/folders`)
    : { folders: [] },
  {
    watch: [() => props.selectedAccountId],
    default: () => ({ folders: [] }),
  },
)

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
</script>

<template>
  <section class="glass bento-card p-4">
    <div class="mb-4 flex items-center gap-2">
      <Settings class="h-4 w-4 text-indigo-500" />
      <div>
        <div class="text-sm font-semibold">连接参数</div>
        <div class="text-xs text-muted-foreground">{{ props.selectedAccount?.email ?? '未选择账号' }}</div>
      </div>
    </div>
    <div class="grid gap-2">
      <Input v-model="accountSettings.displayName" class="h-9 rounded-xl bg-white/70 dark:bg-white/5" placeholder="显示名称" />
      <Input v-model="accountSettings.provider" class="h-9 rounded-xl bg-white/70 dark:bg-white/5" placeholder="服务商" />
      <Input v-model="accountSettings.host" class="h-9 rounded-xl bg-white/70 dark:bg-white/5" placeholder="IMAP 主机" />
      <div class="grid grid-cols-2 gap-2">
        <Input v-model.number="accountSettings.port" class="h-9 rounded-xl bg-white/70 dark:bg-white/5" placeholder="993" />
        <Input v-model="accountSettings.username" class="h-9 rounded-xl bg-white/70 dark:bg-white/5" placeholder="IMAP 用户名" />
      </div>
      <Button variant="ghost" class="h-8 rounded-xl text-xs" :disabled="!props.selectedAccount" @click="accountSettings.tls = !accountSettings.tls">
        IMAP TLS {{ accountSettings.tls ? '开启' : '关闭' }}
      </Button>
      <Input v-model="accountSettings.password" type="password" class="h-9 rounded-xl bg-white/70 dark:bg-white/5" placeholder="新密码 / 应用专用密码" />
      <Input v-model="accountSettings.smtpHost" class="h-9 rounded-xl bg-white/70 dark:bg-white/5" placeholder="SMTP 主机" />
      <div class="grid grid-cols-2 gap-2">
        <Input v-model.number="accountSettings.smtpPort" class="h-9 rounded-xl bg-white/70 dark:bg-white/5" placeholder="465" />
        <Input v-model="accountSettings.smtpUsername" class="h-9 rounded-xl bg-white/70 dark:bg-white/5" placeholder="SMTP 用户名" />
      </div>
      <Button variant="ghost" class="h-8 rounded-xl text-xs" :disabled="!props.selectedAccount" @click="accountSettings.smtpTls = !accountSettings.smtpTls">
        SMTP TLS {{ accountSettings.smtpTls ? '开启' : '关闭' }}
      </Button>

      <div class="mt-2 border-t border-border/60 pt-4">
        <div class="mb-3 flex items-center justify-between gap-3">
          <div class="flex min-w-0 items-center gap-2">
            <SlidersHorizontal class="size-4 shrink-0 text-emerald-600" />
            <div>
              <div class="text-sm font-semibold">同步策略</div>
              <div class="text-xs text-muted-foreground">逐账号控制同步范围和资源上限</div>
            </div>
          </div>
          <Button variant="ghost" class="h-8 shrink-0 rounded-lg px-2 text-xs" :disabled="foldersPending || !props.selectedAccountId" @click="refreshFolders()">
            {{ foldersPending ? '读取中' : '刷新文件夹' }}
          </Button>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <label class="grid gap-1 text-xs text-muted-foreground">
            <span>首次同步天数</span>
            <Input v-model.number="accountSettings.syncInitialDays" type="number" min="1" max="3650" class="h-9 rounded-lg" />
          </label>
          <label class="grid gap-1 text-xs text-muted-foreground">
            <span>单次邮件上限</span>
            <Input v-model.number="accountSettings.syncMaxMessages" type="number" min="1" max="5000" class="h-9 rounded-lg" />
          </label>
          <label class="grid gap-1 text-xs text-muted-foreground">
            <span>同步间隔（分钟）</span>
            <Input v-model.number="accountSettings.syncIntervalMinutes" type="number" min="1" max="1440" class="h-9 rounded-lg" placeholder="跟随全局" />
          </label>
          <label class="grid gap-1 text-xs text-muted-foreground">
            <span>正文上限（字符）</span>
            <Input v-model.number="accountSettings.syncMaxBodyChars" type="number" min="10000" max="5000000" step="10000" class="h-9 rounded-lg" placeholder="跟随全局" />
          </label>
        </div>

        <label class="mt-3 flex cursor-pointer items-center gap-2 text-xs text-foreground">
          <input v-model="accountSettings.syncSpecialFolders" type="checkbox" class="size-4 accent-emerald-600">
          自动包含已发送、归档、垃圾箱和垃圾邮件文件夹
        </label>

        <div class="mt-3">
          <div class="mb-2 text-xs font-medium text-muted-foreground">同步文件夹</div>
          <div v-if="folderOptions.length" class="flex max-h-36 flex-wrap gap-2 overflow-y-auto">
            <label
              v-for="folder in folderOptions"
              :key="folder.path"
              class="flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-2 py-1.5 text-xs"
              :class="accountSettings.syncFolders.includes(folder.path) ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200' : 'text-muted-foreground'"
            >
              <input
                type="checkbox"
                class="size-3.5 accent-emerald-600"
                :checked="accountSettings.syncFolders.includes(folder.path)"
                @change="toggleSyncFolder(folder.path)"
              >
              <span>{{ folder.name || folder.path }}</span>
            </label>
          </div>
          <div v-else class="rounded-md border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
            {{ foldersPending ? '正在读取远端文件夹' : '暂时无法读取文件夹，已保留当前选择' }}
          </div>
        </div>
      </div>
      <Button class="h-9 rounded-xl" :disabled="!props.selectedAccountId || props.isSavingAccountSettings" @click="emit('save')">
        {{ props.isSavingAccountSettings ? '保存中' : '保存设置' }}
      </Button>
    </div>

    <div class="mt-5 border-t border-border/60 pt-4">
      <div class="mb-4 rounded-lg border border-border/70 p-3">
        <div class="flex items-start justify-between gap-3">
          <div>
            <div class="text-sm font-semibold">Agent 专属邮箱</div>
            <div class="text-xs text-muted-foreground">标记后可作为某个 Agent 的默认邮箱，高级场景使用。</div>
          </div>
          <Button
            variant="outline"
            class="h-8 shrink-0 rounded-lg px-2 text-xs"
            :disabled="!props.selectedAccount"
            @click="emitDedicatedUpdate(!props.selectedAccount?.isAgentDedicated)"
          >
            {{ props.selectedAccount?.isAgentDedicated ? '取消专属' : '设为专属' }}
          </Button>
        </div>

        <div v-if="props.selectedAccount?.isAgentDedicated" class="mt-3 grid gap-2">
          <label class="text-xs text-muted-foreground" for="default-agent">默认 Agent</label>
          <select
            id="default-agent"
            class="h-9 rounded-lg border border-input bg-background px-3 text-sm"
            :value="selectedDefaultAgentId()"
            :disabled="!props.selectedAccount?.agentAuthorizations?.length"
            @change="updateDefaultAgent"
          >
            <option value="">不指定</option>
            <option
              v-for="authorization in props.selectedAccount.agentAuthorizations"
              :key="authorization.agentAppId"
              :value="authorization.agentAppId"
            >
              {{ authorization.agentName }}
            </option>
          </select>
          <div class="text-xs text-muted-foreground">
            只有已授权访问此邮箱的 Agent 可以设为默认 Agent。
          </div>

          <div class="mt-2 grid gap-2 rounded-lg border border-indigo-500/15 bg-indigo-500/5 p-3 text-xs text-muted-foreground">
            <div>
              <span class="font-medium text-foreground">默认处理范围：</span>
              {{ dedicatedDefaultAgent ? `${dedicatedDefaultAgent.agentName} 未指定 accountId 时默认只处理 ${props.selectedAccount.email}。` : '选择默认 Agent 后，该 Agent 未指定 accountId 时默认只处理此邮箱。' }}
            </div>
            <div>
              <span class="font-medium text-foreground">转发规则建议：</span>
              可在外部邮箱或 Lumina Mail 规则中把客服、发票、告警等邮件转入此邮箱，再由默认 Agent 读取和处理。
            </div>
            <div>
              <span class="font-medium text-foreground">主流程影响：</span>
              普通用户仍可把已有邮箱直接授权给通用 Agent，专属邮箱不是发信前置条件。
            </div>
          </div>
        </div>
      </div>

      <div class="mb-3">
        <div class="text-sm font-semibold">已授权 Agent</div>
        <div class="text-xs text-muted-foreground">当前邮箱可被这些 Agent 按权限调用。</div>
      </div>

      <div class="mb-3 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3">
        <div class="flex items-start justify-between gap-3">
          <div>
            <div class="text-sm font-semibold text-emerald-800 dark:text-emerald-200">可使用此邮箱发信的 Agent</div>
            <div class="mt-1 text-xs text-muted-foreground">
              这些 Agent 拥有 `canSend`，可通过 Lumina Mail 代表该邮箱创建草稿、发信或回复。
            </div>
          </div>
          <span class="rounded-full bg-white px-2 py-0.5 text-xs tabular-nums text-emerald-700 dark:bg-white/10 dark:text-emerald-200">
            {{ sendAuthorizations.length }}
          </span>
        </div>

        <div v-if="!sendAuthorizations.length" class="mt-3 text-sm text-muted-foreground">
          当前没有 Agent 被允许使用此邮箱发信。
        </div>

        <div v-else class="mt-3 grid gap-2">
          <div
            v-for="authorization in sendAuthorizations"
            :key="authorization.id"
            class="flex items-center justify-between gap-3 rounded-md border border-emerald-500/15 bg-white/70 px-3 py-2 text-sm dark:bg-white/5"
          >
            <div class="min-w-0">
              <div class="flex min-w-0 flex-wrap items-center gap-2">
                <span class="truncate font-medium">{{ authorization.agentName }}</span>
                <span v-if="authorization.isDefaultSender" class="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                  默认发件
                </span>
                <span v-if="authorization.agentStatus !== 'active'" class="rounded-md bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-700 dark:text-amber-300">
                  停用
                </span>
              </div>
              <div class="mt-1 truncate text-xs text-muted-foreground">
                {{ authorization.source }} · 最近使用 {{ formatDate(authorization.lastUsedAt) }}
              </div>
            </div>
            <Button variant="outline" class="h-8 shrink-0 rounded-lg px-2 text-xs" @click="emit('revokeAgent', authorization.id)">
              撤销
            </Button>
          </div>
        </div>
      </div>

      <div v-if="!props.selectedAccount?.agentAuthorizations?.length" class="rounded-lg border border-dashed border-border px-3 py-4 text-sm text-muted-foreground">
        当前邮箱没有授权给 Agent。
      </div>

      <div v-else class="grid gap-2">
        <div
          v-for="authorization in props.selectedAccount.agentAuthorizations"
          :key="authorization.id"
          class="rounded-lg border border-border/70 p-3"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="flex min-w-0 flex-wrap items-center gap-2">
                <span class="truncate text-sm font-medium">{{ authorization.agentName }}</span>
                <span class="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-muted-foreground dark:bg-white/10">
                  {{ authorization.agentStatus === 'active' ? '启用' : '停用' }}
                </span>
                <span v-if="authorization.isDefaultSender" class="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                  默认发件
                </span>
              </div>
              <div class="mt-1 text-xs text-muted-foreground">{{ authorization.source }}</div>
            </div>
            <Button variant="outline" class="h-8 shrink-0 rounded-lg px-2 text-xs" @click="emit('revokeAgent', authorization.id)">
              撤销
            </Button>
          </div>

          <div class="mt-2 grid gap-1 text-xs text-muted-foreground">
            <div>能力：{{ permissionLabels(authorization) }}</div>
            <div>最近使用：{{ formatDate(authorization.lastUsedAt) }}</div>
            <div>来源 IP：{{ authorization.lastUsedIp || '-' }}</div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
