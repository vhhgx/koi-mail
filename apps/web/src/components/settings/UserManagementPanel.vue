<script setup lang="ts">
type AccountOption = {
  id: string
  email: string
  provider: string
}

type ManagedUser = {
  id: string
  email: string
  displayName?: string | null
  role: string
  status: string
  passwordDraft?: string
  permissions: Array<{
    accountId: string
    canRead: boolean
    canWrite: boolean
    canSend: boolean
  }>
  groups?: Array<{
    id: string
    name: string
    roleTemplate?: string | null
    status: string
    permissions: Array<{
      accountId: string
      canRead: boolean
      canWrite: boolean
      canSend: boolean
      account?: AccountOption | null
    }>
  }>
}

const notice = ref('')
const noticeIsError = ref(false)
const newUser = ref({
  email: '',
  displayName: '',
  password: '',
  role: 'user',
  status: 'active',
  permissions: [] as Array<{ accountId: string, canRead: boolean, canWrite: boolean, canSend: boolean }>,
})

const { data: usersData, pending: usersPending, refresh: refreshUsers } = useFetch<{ users: ManagedUser[] }>('/api/admin/users', {
  default: () => ({ users: [] }),
})
const { data: accountsData } = useFetch<{ accounts: AccountOption[] }>('/api/accounts', {
  default: () => ({ accounts: [] }),
})

const users = computed(() => usersData.value?.users ?? [])
const accounts = computed(() => accountsData.value?.accounts ?? [])

function permissionFor(user: ManagedUser | typeof newUser.value, accountId: string) {
  let permission = user.permissions.find((item) => item.accountId === accountId)
  if (!permission) {
    permission = { accountId, canRead: false, canWrite: false, canSend: false }
    user.permissions.push(permission)
  }
  return permission
}

async function createUser() {
  notice.value = ''
  noticeIsError.value = false
  if (!newUser.value.email.trim()) {
    notice.value = '请输入用户邮箱或用户名'
    noticeIsError.value = true
    return false
  }
  if (!newUser.value.password) {
    notice.value = '请输入初始密码'
    noticeIsError.value = true
    return false
  }
  try {
    await $fetch('/api/admin/users', {
      method: 'POST',
      body: {
        ...newUser.value,
        permissions: newUser.value.role === 'admin' ? [] : newUser.value.permissions.filter((item) => item.canRead || item.canWrite || item.canSend),
      },
    })
    newUser.value = { email: '', displayName: '', password: '', role: 'user', status: 'active', permissions: [] }
    notice.value = '用户已创建'
    noticeIsError.value = false
    showCreateUser.value = false
    await refreshUsers()
    return true
  } catch (error) {
    notice.value = getErrorMessage(error)
    noticeIsError.value = true
    return false
  }
}

async function saveUser(user: ManagedUser) {
  notice.value = ''
  noticeIsError.value = false
  try {
    await $fetch(`/api/admin/users/${user.id}`, {
      method: 'PATCH',
      body: {
        email: user.email,
        displayName: user.displayName,
        ...(user.passwordDraft ? { password: user.passwordDraft } : {}),
        role: user.role,
        status: user.status,
        permissions: user.role === 'admin' ? [] : user.permissions.filter((item) => item.canRead || item.canWrite || item.canSend),
      },
    })
    user.passwordDraft = ''
    notice.value = '用户已保存'
    await refreshUsers()
  } catch (error) {
    notice.value = getErrorMessage(error)
    noticeIsError.value = true
  }
}

async function deleteUser(user: ManagedUser) {
  notice.value = ''
  noticeIsError.value = false
  try {
    await $fetch(`/api/admin/users/${user.id}`, { method: 'DELETE' })
    notice.value = '用户已删除'
    await refreshUsers()
  } catch (error) {
    notice.value = getErrorMessage(error)
    noticeIsError.value = true
  }
}

const showCreateUser = ref(false)
const expandedUserId = ref<string | null>(null)

function toggleUserExpand(id: string) {
  expandedUserId.value = expandedUserId.value === id ? null : id
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <div
      v-if="notice"
      class="rounded-xl border px-3.5 py-2.5 text-xs"
      :class="noticeIsError
        ? 'border-destructive/30 bg-destructive/10 text-destructive'
        : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'"
    >
      {{ notice }}
    </div>

    <!-- Top Header Bar -->
    <div class="flex items-center justify-between gap-3">
      <div class="text-xs text-muted-foreground">共 {{ users.length }} 位成员</div>
      <button
        type="button"
        class="inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
        @click="showCreateUser = !showCreateUser"
      >
        {{ showCreateUser ? '收起表单' : '+ 创建用户' }}
      </button>
    </div>

    <!-- Collapsible Create User Form -->
    <section v-if="showCreateUser" class="lumina-inset-group grid gap-4 rounded-[13px] p-4">
      <div class="text-xs font-semibold text-foreground">新建成员账号</div>
      <div class="grid gap-3 sm:grid-cols-2">
        <label class="grid gap-1">
          <span class="text-[11.5px] text-muted-foreground">用户名 / 邮箱</span>
          <Input v-model="newUser.email" autocomplete="off" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-xs" placeholder="用户名或邮箱" />
        </label>
        <label class="grid gap-1">
          <span class="text-[11.5px] text-muted-foreground">显示名称</span>
          <Input v-model="newUser.displayName" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-xs" placeholder="成员姓名" />
        </label>
        <label class="grid gap-1">
          <span class="text-[11.5px] text-muted-foreground">初始密码</span>
          <Input v-model="newUser.password" type="password" autocomplete="new-password" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-xs" placeholder="至少 12 位，含 3 类字符" />
        </label>
        <div class="grid gap-1">
          <span class="text-[11.5px] text-muted-foreground">角色</span>
          <div class="grid grid-cols-2 gap-1.5 rounded-[9px] bg-black/[0.045] p-1 dark:bg-white/[0.06]">
            <button type="button" class="h-7 rounded-[7px] text-xs font-medium transition-all" :class="newUser.role === 'user' ? 'lumina-row-selected text-foreground' : 'text-muted-foreground'" @click="newUser.role = 'user'">普通用户</button>
            <button type="button" class="h-7 rounded-[7px] text-xs font-medium transition-all" :class="newUser.role === 'admin' ? 'lumina-row-selected text-foreground' : 'text-muted-foreground'" @click="newUser.role = 'admin'">管理员</button>
          </div>
        </div>
      </div>

      <div v-if="newUser.role !== 'admin' && accounts.length" class="grid gap-1.5 border-t border-border/60 pt-3">
        <div class="text-[11.5px] font-medium text-muted-foreground">邮箱访问权限</div>
        <div class="divide-y divide-border/50 rounded-[10px] bg-[var(--lumina-sheet)]">
          <div v-for="account in accounts" :key="account.id" class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
            <span class="truncate font-medium text-foreground">{{ account.email }}</span>
            <div class="flex items-center gap-3 text-muted-foreground">
              <label class="flex cursor-pointer items-center gap-1.5"><input v-model="permissionFor(newUser, account.id).canRead" type="checkbox"> 可见</label>
              <label class="flex cursor-pointer items-center gap-1.5"><input v-model="permissionFor(newUser, account.id).canWrite" type="checkbox"> 可读写</label>
              <label class="flex cursor-pointer items-center gap-1.5"><input v-model="permissionFor(newUser, account.id).canSend" type="checkbox"> 可发信</label>
            </div>
          </div>
        </div>
      </div>

      <div class="flex justify-end gap-2">
        <button type="button" class="h-8 rounded-[9px] px-3 text-xs text-muted-foreground hover:bg-black/[0.045]" @click="showCreateUser = false">取消</button>
        <button type="button" class="h-8 rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground" @click="createUser">创建用户</button>
      </div>
    </section>

    <!-- Users Inset List -->
    <div v-if="usersPending" class="lumina-inset-group rounded-[13px] py-10 text-center text-xs text-muted-foreground">加载中...</div>
    <div v-else class="lumina-inset-group divide-y divide-border/60 overflow-hidden rounded-[13px]">
      <div v-for="user in users" :key="user.id" class="transition-colors">
        <div class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <button type="button" class="flex min-w-0 flex-1 items-center gap-3 text-left" @click="toggleUserExpand(user.id)">
            <div class="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-zinc-800 text-xs font-semibold text-white dark:bg-zinc-700">
              {{ (user.displayName || user.email || '?').slice(0, 1).toUpperCase() }}
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <span class="truncate text-[13.5px] font-medium text-foreground">{{ user.displayName || user.email }}</span>
                <span class="rounded-full bg-black/[0.06] px-2 py-0.5 text-[10.5px] text-muted-foreground dark:bg-white/[0.08]">{{ user.role === 'admin' ? '管理员' : '普通用户' }}</span>
                <span v-if="user.status !== 'active'" class="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10.5px] text-amber-700 dark:text-amber-300">已禁用</span>
              </div>
              <div class="truncate text-xs text-muted-foreground">{{ user.email }}</div>
            </div>
          </button>
          <button type="button" class="h-7 rounded-lg px-2.5 text-xs text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]" @click="toggleUserExpand(user.id)">
            {{ expandedUserId === user.id ? '收起' : '编辑' }}
          </button>
        </div>

        <!-- Expanded Inline Editor -->
        <div v-if="expandedUserId === user.id" class="grid gap-3 border-t border-border/60 bg-[var(--lumina-sheet)] p-4">
          <div class="grid gap-3 sm:grid-cols-3">
            <Input v-model="user.email" aria-label="用户名" autocomplete="off" class="h-8 rounded-[9px] text-xs" />
            <Input v-model="user.displayName" class="h-8 rounded-[9px] text-xs" placeholder="显示名称" />
            <Input v-model="user.passwordDraft" type="password" autocomplete="new-password" class="h-8 rounded-[9px] text-xs" placeholder="重置密码（留空不改）" />
          </div>

          <div v-if="user.role !== 'admin'" class="grid gap-2">
            <div v-if="user.groups?.length" class="rounded-[9px] bg-[var(--lumina-sheet-subtle)] px-3 py-2 text-xs text-muted-foreground">
              继承用户组：{{ user.groups.map((g) => g.name).join('、') }}
            </div>
            <div class="divide-y divide-border/50 rounded-[10px] border border-border/60">
              <div v-for="account in accounts" :key="account.id" class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                <span class="truncate font-medium text-foreground">{{ account.email }}</span>
                <div class="flex items-center gap-3 text-muted-foreground">
                  <label class="flex cursor-pointer items-center gap-1.5"><input v-model="permissionFor(user, account.id).canRead" type="checkbox"> 可见</label>
                  <label class="flex cursor-pointer items-center gap-1.5"><input v-model="permissionFor(user, account.id).canWrite" type="checkbox"> 可读写</label>
                  <label class="flex cursor-pointer items-center gap-1.5"><input v-model="permissionFor(user, account.id).canSend" type="checkbox"> 可发信</label>
                </div>
              </div>
            </div>
          </div>
          <div v-else class="text-xs text-muted-foreground">管理员默认拥有全部邮箱访问权限。</div>

          <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div class="flex items-center gap-2">
              <button type="button" class="h-8 rounded-[9px] border border-border/80 px-2.5 text-xs hover:bg-black/[0.035]" @click="user.role = user.role === 'admin' ? 'user' : 'admin'">
                切换为{{ user.role === 'admin' ? '普通用户' : '管理员' }}
              </button>
              <button type="button" class="h-8 rounded-[9px] border border-border/80 px-2.5 text-xs hover:bg-black/[0.035]" @click="user.status = user.status === 'active' ? 'disabled' : 'active'">
                {{ user.status === 'active' ? '禁用账号' : '启用账号' }}
              </button>
            </div>
            <div class="flex items-center gap-2">
              <button type="button" class="h-8 rounded-[9px] px-2.5 text-xs text-red-600 hover:bg-red-500/10" @click="deleteUser(user)">删除</button>
              <button type="button" class="h-8 rounded-[9px] bg-primary px-3.5 text-xs font-medium text-primary-foreground" @click="saveUser(user)">保存</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
