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
  if (!newUser.value.email.trim()) {
    notice.value = '请输入用户邮箱'
    return
  }
  if (!newUser.value.password) {
    notice.value = '请输入初始密码'
    return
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
    await refreshUsers()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

async function saveUser(user: ManagedUser) {
  notice.value = ''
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
  }
}

async function deleteUser(user: ManagedUser) {
  notice.value = ''
  try {
    await $fetch(`/api/admin/users/${user.id}`, { method: 'DELETE' })
    notice.value = '用户已删除'
    await refreshUsers()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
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
  <div class="space-y-4">
    <div v-if="notice" class="rounded-lg border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-sm text-indigo-700 dark:text-indigo-300">
      {{ notice }}
    </div>

    <section class="rounded-lg border border-border bg-background p-4">
      <h3 class="mb-3 text-sm font-semibold">创建用户</h3>
      <div class="grid gap-3 md:grid-cols-2">
        <Input v-model="newUser.email" autocomplete="username" class="h-10" placeholder="用户名" />
        <Input v-model="newUser.displayName" class="h-10" placeholder="显示名称" />
        <Input v-model="newUser.password" type="password" class="h-10" placeholder="至少 12 位，包含 3 类字符" />
        <div class="flex gap-2">
          <Button type="button" variant="outline" class="h-10 flex-1 rounded-lg" :class="newUser.role === 'user' ? 'bg-indigo-500/10 text-indigo-700' : ''" @click="newUser.role = 'user'">普通用户</Button>
          <Button type="button" variant="outline" class="h-10 flex-1 rounded-lg" :class="newUser.role === 'admin' ? 'bg-indigo-500/10 text-indigo-700' : ''" @click="newUser.role = 'admin'">管理员</Button>
        </div>
      </div>

      <div v-if="newUser.role !== 'admin'" class="mt-4 grid gap-2">
        <div v-for="account in accounts" :key="account.id" class="grid gap-2 rounded-lg border border-border/60 p-3 md:grid-cols-[1fr_auto_auto_auto] md:items-center">
          <div class="min-w-0">
            <div class="truncate text-sm font-medium">{{ account.email }}</div>
            <div class="text-xs text-muted-foreground">{{ account.provider }}</div>
          </div>
          <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(newUser, account.id).canRead" type="checkbox"> 可见</label>
          <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(newUser, account.id).canWrite" type="checkbox"> 可读写</label>
          <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(newUser, account.id).canSend" type="checkbox"> 可发信</label>
        </div>
      </div>

      <Button class="mt-4 h-10 rounded-lg" @click="createUser">创建用户</Button>
    </section>

    <section class="space-y-3">
      <div v-if="usersPending" class="rounded-lg border border-border bg-background p-6 text-sm text-muted-foreground">加载中...</div>
      <div v-for="user in users" :key="user.id" class="rounded-lg border border-border bg-background p-4">
        <div class="grid gap-3 md:grid-cols-[1fr_1fr_1fr_auto_auto_auto] md:items-center">
          <Input v-model="user.email" aria-label="用户名" autocomplete="off" class="h-10" />
          <Input v-model="user.displayName" class="h-10" placeholder="显示名称" />
          <Input v-model="user.passwordDraft" type="password" class="h-10" placeholder="重置密码，留空不修改" />
          <Button type="button" variant="outline" class="h-10 rounded-lg" @click="user.role = user.role === 'admin' ? 'user' : 'admin'">{{ user.role === 'admin' ? '管理员' : '普通用户' }}</Button>
          <Button type="button" variant="outline" class="h-10 rounded-lg" @click="user.status = user.status === 'active' ? 'disabled' : 'active'">{{ user.status === 'active' ? '启用' : '禁用' }}</Button>
          <div class="flex gap-2">
            <Button class="h-10 rounded-lg" @click="saveUser(user)">保存</Button>
            <Button variant="outline" class="h-10 rounded-lg" @click="deleteUser(user)">删除</Button>
          </div>
        </div>

        <div v-if="user.role !== 'admin'" class="mt-4 grid gap-2">
          <div v-if="user.groups?.length" class="rounded-lg border border-indigo-500/20 bg-indigo-500/5 p-3 text-sm">
            <div class="mb-2 font-medium text-indigo-700 dark:text-indigo-300">继承的用户组权限</div>
            <div class="grid gap-2">
              <div v-for="group in user.groups" :key="group.id" class="text-xs text-muted-foreground">
                <span class="font-medium text-foreground">{{ group.name }}</span>
                <span v-if="group.status !== 'active'" class="ml-2 text-amber-600">已禁用</span>
                <span v-else-if="!group.permissions.length" class="ml-2">暂无邮箱权限</span>
                <span v-else class="ml-2">
                  {{ group.permissions.map((permission) => `${permission.account?.email || permission.accountId}${permission.canSend ? ' 可发信' : permission.canWrite ? ' 可读写' : ' 可见'}`).join('；') }}
                </span>
              </div>
            </div>
          </div>
          <div v-for="account in accounts" :key="account.id" class="grid gap-2 rounded-lg border border-border/60 p-3 md:grid-cols-[1fr_auto_auto_auto] md:items-center">
            <div class="min-w-0">
              <div class="truncate text-sm font-medium">{{ account.email }}</div>
              <div class="text-xs text-muted-foreground">{{ account.provider }}</div>
            </div>
            <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(user, account.id).canRead" type="checkbox"> 可见</label>
            <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(user, account.id).canWrite" type="checkbox"> 可读写</label>
            <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(user, account.id).canSend" type="checkbox"> 可发信</label>
          </div>
        </div>
        <div v-else class="mt-3 text-sm text-muted-foreground">管理员默认可访问全部邮箱。</div>
      </div>
    </section>
  </div>
</template>
