<script setup lang="ts">
type RetryJob = {
  id: string
  type: string
  status: string
  accountId?: string | null
  targetType?: string | null
  targetId?: string | null
  attemptCount: number
  maxAttempts: number
  nextRunAt: string
  lastError?: string | null
  createdAt: string
  updatedAt: string
  summary: Record<string, unknown>
}

const notice = ref('')
const filters = ref({
  status: 'pending',
  type: '',
  accountId: '',
})

const { data, pending, refresh } = useFetch<{ jobs: RetryJob[] }>('/api/admin/retry-jobs', {
  query: computed(() => ({
    status: filters.value.status,
    ...(filters.value.type ? { type: filters.value.type } : {}),
    ...(filters.value.accountId ? { accountId: filters.value.accountId } : {}),
  })),
  default: () => ({ jobs: [] }),
})

const jobs = computed(() => data.value?.jobs ?? [])

async function runJob(job: RetryJob) {
  notice.value = ''
  try {
    const result = await $fetch<{ ok: boolean, error?: string }>(`/api/admin/retry-jobs/${job.id}/run`, {
      method: 'POST',
    })
    notice.value = result.ok ? '重试任务已执行' : `重试失败：${result.error || '未知错误'}`
    await refresh()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

async function runDueJobs() {
  notice.value = ''
  try {
    const result = await $fetch<{ results: Array<{ ok: boolean }> }>('/api/admin/retry-jobs/run-due', {
      method: 'POST',
      body: { limit: 10 },
    })
    const successCount = result.results.filter((item) => item.ok).length
    const failureCount = result.results.filter((item) => !item.ok).length
    notice.value = `到期任务执行完成：成功 ${successCount}，失败 ${failureCount}`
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

function formatSummary(summary: Record<string, unknown>) {
  const entries = Object.entries(summary).filter(([, value]) => value !== null && typeof value !== 'undefined' && value !== '')
  if (!entries.length) return '-'
  return entries.map(([key, value]) => `${key}: ${String(value)}`).join(' / ')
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

    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <select v-model="filters.status" class="h-8 rounded-[9px] border border-input bg-[var(--lumina-sheet-subtle)] px-2.5 text-xs text-foreground">
          <option value="pending">待重试</option>
          <option value="running">执行中</option>
          <option value="failed">已失败</option>
          <option value="success">已成功</option>
          <option value="all">全部状态</option>
        </select>
        <Input v-model="filters.type" class="h-8 w-40 rounded-[9px] bg-[var(--lumina-sheet-subtle)] text-xs" placeholder="类型，如 mail.send" />
      </div>
      <div class="flex items-center gap-2">
        <button type="button" class="h-8 rounded-[9px] border border-border/80 bg-[var(--lumina-sheet)] px-3 text-xs hover:bg-black/[0.035]" @click="refresh()">刷新</button>
        <button type="button" class="h-8 rounded-[9px] bg-primary px-3 text-xs font-medium text-primary-foreground" @click="runDueJobs">执行到期任务</button>
      </div>
    </div>

    <div v-if="pending" class="lumina-inset-group rounded-[13px] py-10 text-center text-xs text-muted-foreground">加载中...</div>
    <div v-else-if="!jobs.length" class="lumina-inset-group rounded-[13px] py-10 text-center text-xs text-muted-foreground">暂无重试任务</div>
    <div v-else class="lumina-inset-group divide-y divide-border/60 overflow-hidden rounded-[13px]">
      <div v-for="job in jobs" :key="job.id" class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-mono text-xs font-medium text-foreground">{{ job.type }}</span>
            <span class="rounded-full px-2 py-0.5 text-[10.5px]" :class="job.status === 'success' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : job.status === 'failed' ? 'bg-red-500/10 text-red-700 dark:text-red-300' : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'">
              {{ job.status }}
            </span>
            <span class="text-[11px] tabular-nums text-muted-foreground">尝试 {{ job.attemptCount }}/{{ job.maxAttempts }}</span>
          </div>
          <div class="mt-1 truncate text-xs text-muted-foreground">
            {{ formatSummary(job.summary) }} · 下次执行 {{ formatDate(job.nextRunAt) }}
          </div>
          <div v-if="job.lastError" class="mt-0.5 truncate text-xs text-red-600 dark:text-red-400">{{ job.lastError }}</div>
        </div>
        <button
          v-if="job.status === 'pending' || job.status === 'failed'"
          type="button"
          class="h-7 shrink-0 rounded-lg border border-border/80 bg-[var(--lumina-sheet)] px-2.5 text-xs hover:bg-black/[0.035]"
          @click="runJob(job)"
        >
          立即重试
        </button>
      </div>
    </div>
  </div>
</template>
