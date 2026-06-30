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
const { data, pending, refresh } = await useFetch<{ users: UserAccess[], accounts: AccountAccess[] }>('/api/admin/authorizations', {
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
  <section class="rounded-lg border border-border bg-background p-4">
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div class="flex rounded-lg border border-border/60 p-1">
        <button type="button" class="h-9 rounded-md px-3 text-sm" :class="activeView === 'users' ? 'bg-indigo-500 text-white' : 'text-muted-foreground'" @click="activeView = 'users'">按用户</button>
        <button type="button" class="h-9 rounded-md px-3 text-sm" :class="activeView === 'accounts' ? 'bg-indigo-500 text-white' : 'text-muted-foreground'" @click="activeView = 'accounts'">按邮箱</button>
      </div>
      <Button variant="outline" class="h-9 rounded-lg" @click="refresh()">刷新</Button>
    </div>

    <div v-if="pending" class="py-8 text-sm text-muted-foreground">加载中...</div>

    <div v-else-if="activeView === 'users'" class="grid gap-3">
      <div v-for="item in users" :key="item.user.id" class="rounded-lg border border-border/60 p-3">
        <div class="mb-3 flex flex-wrap items-center gap-2">
          <div class="font-medium">{{ item.user.displayName || item.user.email }}</div>
          <div class="text-xs text-muted-foreground">{{ item.user.email }}</div>
          <span class="rounded-full px-2 py-1 text-xs" :class="item.user.role === 'admin' ? 'bg-purple-500/10 text-purple-700 dark:text-purple-300' : 'bg-zinc-500/10 text-muted-foreground'">{{ item.user.role === 'admin' ? '管理员' : '普通用户' }}</span>
          <span v-if="item.user.status !== 'active'" class="rounded-full bg-amber-500/10 px-2 py-1 text-xs text-amber-700 dark:text-amber-300">已停用</span>
        </div>

        <div class="grid gap-2">
          <div v-for="access in item.accountAccess.filter((entry) => hasAnyPermission(entry.effective) || item.user.role === 'admin')" :key="access.account.id" class="grid gap-2 rounded-lg border border-border/60 p-2 lg:grid-cols-[1fr_auto] lg:items-center">
            <div class="min-w-0">
              <div class="truncate text-sm font-medium">{{ access.account.email }}</div>
              <div class="text-xs text-muted-foreground">{{ access.account.provider }} · {{ access.account.status || '-' }}</div>
              <div class="mt-2 flex flex-wrap gap-1">
                <span v-for="source in access.sources" :key="`${access.account.id}-${source.source}-${source.groupId || source.label}`" class="rounded-full px-2 py-1 text-xs" :class="sourceClass(source)">
                  {{ source.label }}：{{ permissionText(source) }}
                </span>
              </div>
            </div>
            <span class="w-fit rounded-full px-2 py-1 text-xs" :class="permissionClass(access.effective)">{{ permissionText(access.effective) }}</span>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="grid gap-3">
      <div v-for="item in accounts" :key="item.account.id" class="rounded-lg border border-border/60 p-3">
        <div class="mb-3 flex flex-wrap items-center gap-2">
          <div class="font-medium">{{ item.account.email }}</div>
          <div class="text-xs text-muted-foreground">{{ item.account.provider }} · {{ item.account.status || '-' }}</div>
        </div>

        <div class="grid gap-3 lg:grid-cols-2">
          <div class="rounded-lg border border-border/60 p-3">
            <div class="mb-2 text-sm font-medium">用户访问</div>
            <div v-if="!item.users.length" class="text-sm text-muted-foreground">暂无用户可访问。</div>
            <div v-else class="grid gap-2">
              <div v-for="access in item.users" :key="access.user.id" class="rounded-lg bg-zinc-500/5 p-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="truncate text-sm font-medium">{{ access.user.displayName || access.user.email }}</div>
                    <div class="text-xs text-muted-foreground">{{ access.user.email }}</div>
                  </div>
                  <span class="rounded-full px-2 py-1 text-xs" :class="permissionClass(access.effective)">{{ permissionText(access.effective) }}</span>
                </div>
                <div class="mt-2 flex flex-wrap gap-1">
                  <span v-for="source in access.sources" :key="`${access.user.id}-${source.source}-${source.groupId || source.label}`" class="rounded-full px-2 py-1 text-xs" :class="sourceClass(source)">
                    {{ source.label }}：{{ permissionText(source) }}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div class="rounded-lg border border-border/60 p-3">
            <div class="mb-2 text-sm font-medium">用户组授权</div>
            <div v-if="!item.groups.length" class="text-sm text-muted-foreground">暂无用户组授权。</div>
            <div v-else class="grid gap-2">
              <div v-for="group in item.groups" :key="group.group.id" class="rounded-lg bg-zinc-500/5 p-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div class="text-sm font-medium">{{ group.group.name }}</div>
                    <div class="text-xs text-muted-foreground">成员 {{ group.members.length }} 人</div>
                  </div>
                  <span class="rounded-full px-2 py-1 text-xs" :class="permissionClass(group.permission)">{{ permissionText(group.permission) }}</span>
                </div>
                <div class="mt-2 text-xs text-muted-foreground">
                  {{ group.members.map((member) => member.displayName || member.email).join('，') || '暂无成员' }}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
