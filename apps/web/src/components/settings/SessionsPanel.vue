<script setup lang="ts">
type AdminSession = {
  id: string
  userId: string
  user: {
    id: string
    email: string
    displayName?: string | null
    role: string
    status: string
  }
  ip?: string | null
  userAgent?: string | null
  lastSeenAt?: string | null
  createdAt: string
  expiresAt: string
  revokedAt?: string | null
  isCurrent: boolean
}

const notice = ref('')
const includeRevoked = ref(false)
const { data, pending, refresh } = await useFetch<{ sessions: AdminSession[] }>('/api/admin/sessions', {
  query: computed(() => ({ includeRevoked: includeRevoked.value ? 'true' : 'false' })),
  default: () => ({ sessions: [] }),
})

const sessions = computed(() => data.value?.sessions ?? [])

async function revokeSession(session: AdminSession) {
  notice.value = ''
  try {
    await $fetch(`/api/admin/sessions/${session.id}`, { method: 'DELETE' })
    notice.value = session.isCurrent ? '当前会话已下线' : '会话已下线'
    await refresh()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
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

    <section class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background p-4">
      <label class="flex items-center gap-2 text-sm">
        <input v-model="includeRevoked" type="checkbox">
        显示已撤销会话
      </label>
      <Button variant="outline" class="h-9 rounded-lg" @click="refresh()">刷新</Button>
    </section>

    <section class="overflow-hidden rounded-lg border border-border bg-background">
      <div v-if="pending" class="p-6 text-sm text-muted-foreground">加载中...</div>
      <div v-else-if="!sessions.length" class="p-6 text-sm text-muted-foreground">暂无会话。</div>
      <div v-else class="overflow-x-auto">
        <table class="w-full min-w-[1040px] text-left text-sm">
          <thead class="border-b border-border/60 bg-slate-100/80 text-xs text-muted-foreground dark:bg-zinc-900">
            <tr>
              <th class="px-3 py-2 font-medium">用户</th>
              <th class="px-3 py-2 font-medium">状态</th>
              <th class="px-3 py-2 font-medium">IP</th>
              <th class="px-3 py-2 font-medium">设备</th>
              <th class="px-3 py-2 font-medium">最近使用</th>
              <th class="px-3 py-2 font-medium">创建</th>
              <th class="px-3 py-2 font-medium">过期</th>
              <th class="px-3 py-2 font-medium"></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border/60">
            <tr v-for="session in sessions" :key="session.id" class="align-top">
              <td class="px-3 py-3">
                <div class="font-medium">{{ session.user.displayName || session.user.email }}</div>
                <div class="text-xs text-muted-foreground">{{ session.user.email }}</div>
              </td>
              <td class="px-3 py-3">
                <span v-if="session.revokedAt" class="rounded-full bg-red-500/10 px-2 py-1 text-xs text-red-700 dark:text-red-300">已下线</span>
                <span v-else-if="session.isCurrent" class="rounded-full bg-emerald-500/10 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-300">当前会话</span>
                <span v-else class="rounded-full bg-slate-500/10 px-2 py-1 text-xs text-slate-700 dark:text-slate-300">在线</span>
              </td>
              <td class="px-3 py-3 text-xs">{{ session.ip || '-' }}</td>
              <td class="max-w-[360px] truncate px-3 py-3 text-xs text-muted-foreground">{{ session.userAgent || '-' }}</td>
              <td class="px-3 py-3 text-xs">{{ formatDate(session.lastSeenAt) }}</td>
              <td class="px-3 py-3 text-xs">{{ formatDate(session.createdAt) }}</td>
              <td class="px-3 py-3 text-xs">{{ formatDate(session.expiresAt) }}</td>
              <td class="px-3 py-3 text-right">
                <Button v-if="!session.revokedAt" variant="outline" class="h-8 rounded-lg" @click="revokeSession(session)">下线</Button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
