<script setup lang="ts">
type PermissionFlags = {
  canRead: boolean
  canWrite: boolean
  canSend: boolean
}

type PermissionSource = PermissionFlags & {
  source: 'admin' | 'direct' | 'group'
  label: string
  groupId?: string
  groupName?: string
  groupStatus?: string
}

type AccountSummary = {
  id: string
  email: string
  provider: string
  displayName?: string | null
  status?: string
}

type UserSummary = {
  id: string
  email: string
  displayName?: string | null
  role: string
  status: string
}

type UserAccess = {
  user: UserSummary
  accountAccess: Array<{
    account: AccountSummary
    effective: PermissionFlags
    sources: PermissionSource[]
  }>
}

type AccountAccess = {
  account: AccountSummary
  users: Array<{
    user: UserSummary
    effective: PermissionFlags
    sources: PermissionSource[]
  }>
  groups: Array<{
    group: {
      id: string
      name: string
      status: string
      roleTemplate?: string | null
    }
    permission: PermissionFlags
    members: UserSummary[]
  }>
}

const activeView = ref<'users' | 'accounts'>('users')
const { data, pending, refresh } = useFetch<{ users: UserAccess[], accounts: AccountAccess[] }>('/api/admin/authorizations', {
  default: () => ({ users: [], accounts: [] }),
})

const users = computed(() => data.value?.users ?? [])
const accounts = computed(() => data.value?.accounts ?? [])

function hasAnyPermission(flags: PermissionFlags) {
  return flags.canRead || flags.canWrite || flags.canSend
}

function permissionText(flags: PermissionFlags) {
  if (flags.canSend) return '可发信'
  if (flags.canWrite) return '可读写'
  if (flags.canRead) return '可见'
  return '无权限'
}

function permissionClass(flags: PermissionFlags) {
  if (flags.canSend) return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
  if (flags.canWrite) return 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
  if (flags.canRead) return 'bg-sky-500/10 text-sky-700 dark:text-sky-300'
  return 'bg-zinc-500/10 text-muted-foreground'
}

function sourceClass(source: PermissionSource) {
  if (source.source === 'admin') return 'bg-purple-500/10 text-purple-700 dark:text-purple-300'
  if (source.source === 'direct') return 'bg-slate-500/10 text-slate-700 dark:text-slate-300'
  if (source.groupStatus !== 'active') return 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
  return 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300'
}
</script>

<template>
  <section class="flex flex-col gap-5">
    <div class="flex flex-wrap items-end justify-between gap-3 border-b border-border/70">
      <div class="flex items-center gap-5">
        <button
          type="button"
          class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
          :class="activeView === 'users' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
          @click="activeView = 'users'"
        >
          按成员查看
          <span class="ml-1 tabular-nums text-muted-foreground">{{ users.length }}</span>
        </button>
        <button
          type="button"
          class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
          :class="activeView === 'accounts' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
          @click="activeView = 'accounts'"
        >
          按邮箱查看
          <span class="ml-1 tabular-nums text-muted-foreground">{{ accounts.length }}</span>
        </button>
      </div>
      <button type="button" class="mb-2 h-8 rounded-[9px] border border-border/80 bg-[var(--lumina-sheet)] px-3 text-xs font-medium hover:bg-black/[0.035] dark:hover:bg-white/[0.05]" @click="refresh()">
        刷新
      </button>
    </div>

    <div v-if="pending" class="lumina-inset-group rounded-[13px] py-10 text-center text-xs text-muted-foreground">加载中...</div>

    <div v-else-if="activeView === 'users'" class="grid gap-4">
      <div v-for="item in users" :key="item.user.id" class="lumina-inset-group overflow-hidden rounded-[13px]">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-4 py-3">
          <div class="flex min-w-0 items-center gap-2">
            <span class="text-[13.5px] font-medium text-foreground">{{ item.user.displayName || item.user.email }}</span>
            <span class="truncate text-xs text-muted-foreground">{{ item.user.email }}</span>
          </div>
          <div class="flex items-center gap-1.5">
            <span class="rounded-full bg-black/[0.06] px-2 py-0.5 text-[10.5px] text-muted-foreground dark:bg-white/[0.08]">
              {{ item.user.role === 'admin' ? '管理员' : '普通成员' }}
            </span>
            <span v-if="item.user.status !== 'active'" class="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10.5px] text-amber-700 dark:text-amber-300">已停用</span>
          </div>
        </div>

        <div class="divide-y divide-border/50">
          <div
            v-for="access in item.accountAccess.filter((entry) => hasAnyPermission(entry.effective) || item.user.role === 'admin')"
            :key="access.account.id"
            class="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
          >
            <div class="min-w-0">
              <div class="truncate text-xs font-medium text-foreground">{{ access.account.email }}</div>
              <div class="mt-1 flex flex-wrap gap-1">
                <span
                  v-for="source in access.sources"
                  :key="`${access.account.id}-${source.source}-${source.groupId || source.label}`"
                  class="rounded-full px-2 py-0.5 text-[10.5px]"
                  :class="sourceClass(source)"
                >
                  {{ source.label }}：{{ permissionText(source) }}
                </span>
              </div>
            </div>
            <span class="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium" :class="permissionClass(access.effective)">
              {{ permissionText(access.effective) }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="grid gap-4">
      <div v-for="item in accounts" :key="item.account.id" class="lumina-inset-group overflow-hidden rounded-[13px]">
        <div class="flex items-center justify-between gap-2 border-b border-border/60 px-4 py-3">
          <div class="text-[13.5px] font-medium text-foreground">{{ item.account.email }}</div>
          <span class="text-xs text-muted-foreground">{{ item.account.provider }}</span>
        </div>

        <div class="grid divide-y divide-border/60 md:grid-cols-2 md:divide-x md:divide-y-0">
          <div class="p-4">
            <div class="mb-2 text-xs font-medium text-muted-foreground">成员访问 ({{ item.users.length }})</div>
            <div v-if="!item.users.length" class="text-xs text-muted-foreground">暂无成员可访问</div>
            <div v-else class="grid gap-2">
              <div v-for="access in item.users" :key="access.user.id" class="flex items-center justify-between gap-2 rounded-lg bg-[var(--lumina-sheet)] px-3 py-2 text-xs">
                <span class="truncate font-medium text-foreground">{{ access.user.displayName || access.user.email }}</span>
                <span class="shrink-0 rounded-full px-2 py-0.5 text-[10.5px]" :class="permissionClass(access.effective)">{{ permissionText(access.effective) }}</span>
              </div>
            </div>
          </div>

          <div class="p-4">
            <div class="mb-2 text-xs font-medium text-muted-foreground">用户组授权 ({{ item.groups.length }})</div>
            <div v-if="!item.groups.length" class="text-xs text-muted-foreground">暂无用户组授权</div>
            <div v-else class="grid gap-2">
              <div v-for="group in item.groups" :key="group.group.id" class="flex items-center justify-between gap-2 rounded-lg bg-[var(--lumina-sheet)] px-3 py-2 text-xs">
                <span class="truncate font-medium text-foreground">{{ group.group.name }} ({{ group.members.length }})</span>
                <span class="shrink-0 rounded-full px-2 py-0.5 text-[10.5px]" :class="permissionClass(group.permission)">{{ permissionText(group.permission) }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
