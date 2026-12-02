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
const showCreateGroup = ref(false)
const expandedGroupId = ref<string | null>(null)
</script>

<template>
  <div class="flex flex-col gap-5">
    <div v-if="notice" class="rounded-xl border border-blue-500/20 bg-blue-500/10 px-3.5 py-2.5 text-xs text-blue-700 dark:text-blue-300">
      {{ notice }}
    </div>

    <div class="flex items-center justify-between gap-3">
      <div class="text-xs text-muted-foreground">共 {{ groups.length }} 个用户组</div>
      <button
        type="button"
        class="inline-flex h-8 items-center rounded-[9px] bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
        @click="showCreateGroup = !showCreateGroup"
      >
        {{ showCreateGroup ? '收起表单' : '+ 创建用户组' }}
      </button>
    </div>

    <section v-if="showCreateGroup" class="lumina-inset-group grid gap-4 rounded-[13px] p-4">
      <div class="text-xs font-semibold text-foreground">新建用户组</div>
      <div class="grid gap-3 sm:grid-cols-3">
        <Input v-model="newGroup.name" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-xs" placeholder="组名称" />
        <Input v-model="newGroup.description" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-xs" placeholder="描述（可选）" />
        <select v-model="newGroup.roleTemplate" class="h-9 rounded-[9px] border border-input bg-[var(--lumina-sheet)] px-2.5 text-xs text-foreground">
          <option v-for="template in roleTemplates" :key="template.value" :value="template.value">{{ template.label }}</option>
        </select>
      </div>

      <div class="grid gap-3 lg:grid-cols-2">
        <div class="rounded-[10px] bg-[var(--lumina-sheet)] p-3">
          <div class="mb-2 text-xs font-medium text-muted-foreground">成员</div>
          <div class="grid gap-2 sm:grid-cols-2">
            <label v-for="user in users" :key="user.id" class="flex cursor-pointer items-center gap-2 text-xs">
              <input type="checkbox" :checked="hasMember(newGroup, user.id)" @change="toggleMember(newGroup, user.id, ($event.target as HTMLInputElement).checked)">
              <span class="truncate">{{ user.displayName || user.email }}</span>
            </label>
          </div>
        </div>

        <div class="rounded-[10px] bg-[var(--lumina-sheet)] p-3">
          <div class="mb-2 text-xs font-medium text-muted-foreground">邮箱权限</div>
          <div class="divide-y divide-border/50">
            <div v-for="account in accounts" :key="account.id" class="flex flex-wrap items-center justify-between gap-2 py-2 text-xs first:pt-0 last:pb-0">
              <span class="truncate font-medium">{{ account.email }}</span>
              <div class="flex items-center gap-2.5 text-muted-foreground">
                <label class="flex cursor-pointer items-center gap-1"><input v-model="permissionFor(newGroup, account.id).canRead" type="checkbox"> 可见</label>
                <label class="flex cursor-pointer items-center gap-1"><input v-model="permissionFor(newGroup, account.id).canWrite" type="checkbox"> 读写</label>
                <label class="flex cursor-pointer items-center gap-1"><input v-model="permissionFor(newGroup, account.id).canSend" type="checkbox"> 发信</label>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="flex justify-end gap-2">
        <button type="button" class="h-8 rounded-[9px] px-3 text-xs text-muted-foreground hover:bg-black/[0.045]" @click="showCreateGroup = false">取消</button>
        <button type="button" class="h-8 rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground" @click="createGroup().then(() => { showCreateGroup = false })">创建用户组</button>
      </div>
    </section>

    <div v-if="pending" class="lumina-inset-group rounded-[13px] py-10 text-center text-xs text-muted-foreground">加载中...</div>
    <div v-else-if="!groups.length" class="lumina-inset-group rounded-[13px] px-6 py-12 text-center">
      <div class="text-sm font-medium text-foreground">暂无用户组</div>
      <p class="mt-1 text-xs text-muted-foreground">通过用户组批量分配共享邮箱权限</p>
    </div>
    <div v-else class="lumina-inset-group divide-y divide-border/60 overflow-hidden rounded-[13px]">
      <div v-for="group in groups" :key="group.id">
        <div class="flex items-center justify-between gap-3 px-4 py-3.5">
          <button type="button" class="min-w-0 flex-1 text-left" @click="expandedGroupId = expandedGroupId === group.id ? null : group.id">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-[13.5px] font-medium text-foreground">{{ group.name }}</span>
              <span class="rounded-full bg-black/[0.06] px-2 py-0.5 text-[10.5px] text-muted-foreground dark:bg-white/[0.08]">{{ templateLabel(group.roleTemplate) }}</span>
              <span v-if="group.status !== 'active'" class="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10.5px] text-amber-700 dark:text-amber-300">已禁用</span>
            </div>
            <div class="mt-0.5 truncate text-xs text-muted-foreground">{{ group.description || '无描述' }}</div>
          </button>
          <button type="button" class="h-7 rounded-lg px-2.5 text-xs text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]" @click="expandedGroupId = expandedGroupId === group.id ? null : group.id">
            {{ expandedGroupId === group.id ? '收起' : '编辑' }}
          </button>
        </div>

        <div v-if="expandedGroupId === group.id" class="grid gap-3 border-t border-border/60 bg-[var(--lumina-sheet)] p-4">
          <div class="grid gap-3 sm:grid-cols-3">
            <Input v-model="group.name" class="h-8 rounded-[9px] text-xs" />
            <Input v-model="group.description" class="h-8 rounded-[9px] text-xs" placeholder="描述" />
            <select v-model="group.roleTemplate" class="h-8 rounded-[9px] border border-input bg-background px-2.5 text-xs">
              <option v-for="template in roleTemplates" :key="template.value" :value="template.value">{{ template.label }}</option>
            </select>
          </div>

          <div class="grid gap-3 lg:grid-cols-2">
            <div class="rounded-[10px] border border-border/60 p-3">
              <div class="mb-2 text-xs font-medium text-muted-foreground">成员</div>
              <div class="grid gap-2 sm:grid-cols-2">
                <label v-for="user in users" :key="user.id" class="flex cursor-pointer items-center gap-2 text-xs">
                  <input type="checkbox" :checked="hasMember(group, user.id)" @change="toggleMember(group, user.id, ($event.target as HTMLInputElement).checked)">
                  <span class="truncate">{{ user.displayName || user.email }}</span>
                </label>
              </div>
            </div>
            <div class="rounded-[10px] border border-border/60 p-3">
              <div class="mb-2 text-xs font-medium text-muted-foreground">邮箱权限</div>
              <div class="divide-y divide-border/50">
                <div v-for="account in accounts" :key="account.id" class="flex flex-wrap items-center justify-between gap-2 py-2 text-xs first:pt-0 last:pb-0">
                  <span class="truncate font-medium">{{ account.email }}</span>
                  <div class="flex items-center gap-2.5 text-muted-foreground">
                    <label class="flex cursor-pointer items-center gap-1"><input v-model="permissionFor(group, account.id).canRead" type="checkbox"> 可见</label>
                    <label class="flex cursor-pointer items-center gap-1"><input v-model="permissionFor(group, account.id).canWrite" type="checkbox"> 读写</label>
                    <label class="flex cursor-pointer items-center gap-1"><input v-model="permissionFor(group, account.id).canSend" type="checkbox"> 发信</label>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="flex items-center justify-between pt-1">
            <button type="button" class="h-8 rounded-[9px] border border-border/80 px-2.5 text-xs hover:bg-black/[0.035]" @click="group.status = group.status === 'active' ? 'disabled' : 'active'">
              {{ group.status === 'active' ? '禁用用户组' : '启用用户组' }}
            </button>
            <div class="flex items-center gap-2">
              <button type="button" class="h-8 rounded-[9px] px-2.5 text-xs text-red-600 hover:bg-red-500/10" @click="deleteGroup(group)">删除</button>
              <button type="button" class="h-8 rounded-[9px] bg-primary px-3.5 text-xs font-medium text-primary-foreground" @click="saveGroup(group)">保存</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
