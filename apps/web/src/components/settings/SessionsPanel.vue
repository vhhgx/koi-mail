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
const { data, pending, refresh } = useFetch<{ sessions: AdminSession[] }>('/api/admin/sessions', {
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
  <div class="flex flex-col gap-5">
    <div v-if="notice" class="rounded-xl border border-blue-500/20 bg-blue-500/10 px-3.5 py-2.5 text-xs text-blue-700 dark:text-blue-300">
      {{ notice }}
    </div>

    <div class="flex flex-wrap items-center justify-between gap-3">
      <button
        type="button"
        role="switch"
        :aria-checked="includeRevoked"
        class="inline-flex items-center gap-2.5 text-xs text-muted-foreground hover:text-foreground"
        @click="includeRevoked = !includeRevoked"
      >
        <span class="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors" :class="includeRevoked ? 'bg-primary' : 'bg-black/15 dark:bg-white/20'">
          <span class="pointer-events-none mt-0.5 inline-block size-4 rounded-full bg-white shadow-sm transition-transform dark:bg-zinc-950" :class="includeRevoked ? 'translate-x-[18px]' : 'translate-x-0.5'" />
        </span>
        <span>显示已下线会话</span>
      </button>
      <button type="button" class="h-8 rounded-[9px] border border-border/80 bg-[var(--lumina-sheet)] px-3 text-xs font-medium hover:bg-black/[0.035] dark:hover:bg-white/[0.05]" @click="refresh()">
        刷新
      </button>
    </div>

    <div v-if="pending" class="lumina-inset-group rounded-[13px] py-10 text-center text-xs text-muted-foreground">加载中...</div>
    <div v-else-if="!sessions.length" class="lumina-inset-group rounded-[13px] py-10 text-center text-xs text-muted-foreground">暂无活跃会话</div>
    <div v-else class="lumina-inset-group divide-y divide-border/60 overflow-hidden rounded-[13px]">
      <div v-for="session in sessions" :key="session.id" class="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-[13.5px] font-medium text-foreground">{{ session.user.displayName || session.user.email }}</span>
            <span v-if="session.revokedAt" class="rounded-full bg-red-500/10 px-2 py-0.5 text-[10.5px] text-red-600 dark:text-red-400">已下线</span>
            <span v-else-if="session.isCurrent" class="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10.5px] text-emerald-700 dark:text-emerald-300">当前设备</span>
            <span v-else class="rounded-full bg-black/[0.06] px-2 py-0.5 text-[10.5px] text-muted-foreground dark:bg-white/[0.08]">在线</span>
          </div>
          <div class="mt-1 truncate text-xs text-muted-foreground">
            IP {{ session.ip || '-' }} · 最近活跃 {{ formatDate(session.lastSeenAt) }} · 过期 {{ formatDate(session.expiresAt) }}
          </div>
          <div v-if="session.userAgent" class="mt-0.5 truncate text-[11px] text-muted-foreground/75">{{ session.userAgent }}</div>
        </div>
        <button
          v-if="!session.revokedAt"
          type="button"
          class="h-8 shrink-0 rounded-[9px] border border-red-500/20 bg-red-500/5 px-3 text-xs font-medium text-red-600 transition-colors hover:bg-red-500/10 dark:text-red-400"
          @click="revokeSession(session)"
        >
          强制下线
        </button>
      </div>
    </div>
  </div>
</template>
