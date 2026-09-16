<script setup lang="ts">
type AccountOption = {
  id: string
  email: string
  provider: string
  displayName?: string | null
}

type UserOption = {
  id: string
  email: string
  displayName?: string | null
  role: string
  status: string
}

type GroupPermission = {
  accountId: string
  canRead: boolean
  canWrite: boolean
  canSend: boolean
  account?: AccountOption | null
}

type UserGroup = {
  id: string
  name: string
  description?: string | null
  roleTemplate?: string | null
  status: string
  members: Array<{
    userId: string
    user?: UserOption | null
  }>
  permissions: GroupPermission[]
}

const roleTemplates = [
  { value: 'custom', label: '自定义' },
  { value: 'customer-service', label: '客服' },
  { value: 'finance', label: '财务' },
  { value: 'readonly-audit', label: '只读审计' },
  { value: 'external-collaborator', label: '外包协作' },
]

const notice = ref('')
const newGroup = ref({
  name: '',
  description: '',
  roleTemplate: 'custom',
  status: 'active',
  memberUserIds: [] as string[],
  permissions: [] as GroupPermission[],
})

const { data: groupsData, pending, refresh } = useFetch<{ groups: UserGroup[] }>('/api/admin/groups', {
  default: () => ({ groups: [] }),
})
const { data: usersData } = useFetch<{ users: UserOption[] }>('/api/admin/users', {
  default: () => ({ users: [] }),
})
const { data: accountsData } = useFetch<{ accounts: AccountOption[] }>('/api/accounts', {
  default: () => ({ accounts: [] }),
})

const groups = computed(() => groupsData.value?.groups ?? [])
const users = computed(() => (usersData.value?.users ?? []).filter((user) => user.role !== 'admin'))
const accounts = computed(() => accountsData.value?.accounts ?? [])

function groupMemberIds(group: UserGroup) {
  return group.members.map((member) => member.userId)
}

function setGroupMemberIds(group: UserGroup, ids: string[]) {
  group.members = ids.map((userId) => ({
    userId,
    user: users.value.find((user) => user.id === userId) ?? null,
  }))
}

function permissionFor(target: { permissions: GroupPermission[] }, accountId: string) {
  let permission = target.permissions.find((item) => item.accountId === accountId)
  if (!permission) {
    permission = { accountId, canRead: false, canWrite: false, canSend: false }
    target.permissions.push(permission)
  }
  return permission
}

function enabledPermissions(permissions: GroupPermission[]) {
  return permissions.filter((item) => item.canRead || item.canWrite || item.canSend)
}

function toggleMember(target: { memberUserIds: string[] } | UserGroup, userId: string, enabled: boolean) {
  if ('memberUserIds' in target) {
    target.memberUserIds = enabled
      ? [...new Set([...(target.memberUserIds ?? []), userId])]
      : (target.memberUserIds ?? []).filter((id) => id !== userId)
    return
  }

  const ids = groupMemberIds(target)
  setGroupMemberIds(target, enabled ? [...new Set([...ids, userId])] : ids.filter((id) => id !== userId))
}

function hasMember(target: { memberUserIds: string[] } | UserGroup, userId: string) {
  return 'memberUserIds' in target
    ? Boolean(target.memberUserIds?.includes(userId))
    : groupMemberIds(target).includes(userId)
}

async function createGroup() {
  notice.value = ''
  if (!newGroup.value.name.trim()) {
    notice.value = '请输入用户组名称'
    return
  }
  try {
    await $fetch('/api/admin/groups', {
      method: 'POST',
      body: {
        ...newGroup.value,
        permissions: enabledPermissions(newGroup.value.permissions),
      },
    })
    newGroup.value = {
      name: '',
      description: '',
      roleTemplate: 'custom',
      status: 'active',
      memberUserIds: [],
      permissions: [],
    }
    notice.value = '用户组已创建'
    await refresh()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

async function saveGroup(group: UserGroup) {
  notice.value = ''
  try {
    await $fetch(`/api/admin/groups/${group.id}`, {
      method: 'PATCH',
      body: {
        name: group.name,
        description: group.description,
        roleTemplate: group.roleTemplate || 'custom',
        status: group.status,
        memberUserIds: groupMemberIds(group),
        permissions: enabledPermissions(group.permissions),
      },
    })
    notice.value = '用户组已保存'
    await refresh()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

async function deleteGroup(group: UserGroup) {
  notice.value = ''
  try {
    await $fetch(`/api/admin/groups/${group.id}`, { method: 'DELETE' })
    notice.value = '用户组已删除'
    await refresh()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

function templateLabel(value?: string | null) {
  return roleTemplates.find((item) => item.value === value)?.label ?? '自定义'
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
      <h3 class="mb-3 text-sm font-semibold">创建用户组</h3>
      <div class="grid gap-3 md:grid-cols-[1fr_1fr_180px]">
        <Input v-model="newGroup.name" class="h-10" placeholder="组名称" />
        <Input v-model="newGroup.description" class="h-10" placeholder="描述" />
        <select v-model="newGroup.roleTemplate" class="h-10 rounded-md border border-input bg-background px-3 text-sm">
          <option v-for="template in roleTemplates" :key="template.value" :value="template.value">{{ template.label }}</option>
        </select>
      </div>

      <div class="mt-4 grid gap-4 lg:grid-cols-2">
        <div class="rounded-lg border border-border/60 p-3">
          <div class="mb-2 text-sm font-medium">成员</div>
          <div class="grid gap-2 sm:grid-cols-2">
            <label v-for="user in users" :key="user.id" class="flex items-center gap-2 text-sm">
              <input type="checkbox" :checked="hasMember(newGroup, user.id)" @change="toggleMember(newGroup, user.id, ($event.target as HTMLInputElement).checked)">
              <span class="truncate">{{ user.displayName || user.email }}</span>
            </label>
          </div>
        </div>

        <div class="rounded-lg border border-border/60 p-3">
          <div class="mb-2 text-sm font-medium">邮箱权限</div>
          <div class="grid gap-2">
            <div v-for="account in accounts" :key="account.id" class="grid gap-2 rounded-lg border border-border/60 p-2 md:grid-cols-[1fr_auto_auto_auto] md:items-center">
              <div class="min-w-0">
                <div class="truncate text-sm font-medium">{{ account.email }}</div>
                <div class="text-xs text-muted-foreground">{{ account.provider }}</div>
              </div>
              <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(newGroup, account.id).canRead" type="checkbox"> 可见</label>
              <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(newGroup, account.id).canWrite" type="checkbox"> 可读写</label>
              <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(newGroup, account.id).canSend" type="checkbox"> 可发信</label>
            </div>
          </div>
        </div>
      </div>

      <Button class="mt-4 h-10 rounded-lg" @click="createGroup">创建用户组</Button>
    </section>

    <section class="space-y-3">
      <div v-if="pending" class="rounded-lg border border-border bg-background p-6 text-sm text-muted-foreground">加载中...</div>
      <div v-for="group in groups" :key="group.id" class="rounded-lg border border-border bg-background p-4">
        <div class="grid gap-3 lg:grid-cols-[1fr_1fr_180px_auto_auto_auto] lg:items-center">
          <Input v-model="group.name" class="h-10" />
          <Input v-model="group.description" class="h-10" placeholder="描述" />
          <select v-model="group.roleTemplate" class="h-10 rounded-md border border-input bg-background px-3 text-sm">
            <option v-for="template in roleTemplates" :key="template.value" :value="template.value">{{ template.label }}</option>
          </select>
          <Button type="button" variant="outline" class="h-10 rounded-lg" @click="group.status = group.status === 'active' ? 'disabled' : 'active'">{{ group.status === 'active' ? '启用' : '禁用' }}</Button>
          <Button class="h-10 rounded-lg" @click="saveGroup(group)">保存</Button>
          <Button variant="outline" class="h-10 rounded-lg" @click="deleteGroup(group)">删除</Button>
        </div>

        <div class="mt-2 text-xs text-muted-foreground">
          模板：{{ templateLabel(group.roleTemplate) }}；禁用用户组后，其权限不会继续被成员继承。
        </div>

        <div class="mt-4 grid gap-4 lg:grid-cols-2">
          <div class="rounded-lg border border-border/60 p-3">
            <div class="mb-2 text-sm font-medium">成员</div>
            <div class="grid gap-2 sm:grid-cols-2">
              <label v-for="user in users" :key="user.id" class="flex items-center gap-2 text-sm">
                <input type="checkbox" :checked="hasMember(group, user.id)" @change="toggleMember(group, user.id, ($event.target as HTMLInputElement).checked)">
                <span class="truncate">{{ user.displayName || user.email }}</span>
              </label>
            </div>
          </div>

          <div class="rounded-lg border border-border/60 p-3">
            <div class="mb-2 text-sm font-medium">邮箱权限</div>
            <div class="grid gap-2">
              <div v-for="account in accounts" :key="account.id" class="grid gap-2 rounded-lg border border-border/60 p-2 md:grid-cols-[1fr_auto_auto_auto] md:items-center">
                <div class="min-w-0">
                  <div class="truncate text-sm font-medium">{{ account.email }}</div>
                  <div class="text-xs text-muted-foreground">{{ account.provider }}</div>
                </div>
                <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(group, account.id).canRead" type="checkbox"> 可见</label>
                <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(group, account.id).canWrite" type="checkbox"> 可读写</label>
                <label class="flex items-center gap-2 text-sm"><input v-model="permissionFor(group, account.id).canSend" type="checkbox"> 可发信</label>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
