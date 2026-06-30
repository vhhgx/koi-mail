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

const { data, pending, refresh } = await useFetch<{ jobs: RetryJob[] }>('/api/admin/retry-jobs', {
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
  <div class="space-y-4">
    <div v-if="notice" class="rounded-lg border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-sm text-indigo-700 dark:text-indigo-300">
      {{ notice }}
    </div>

    <section class="grid gap-3 rounded-lg border border-border bg-background p-4 md:grid-cols-[160px_1fr_1fr_auto_auto]">
      <select v-model="filters.status" class="h-10 rounded-md border border-input bg-background px-3 text-sm">
        <option value="pending">待重试</option>
        <option value="running">执行中</option>
        <option value="failed">已失败</option>
        <option value="success">已成功</option>
        <option value="all">全部</option>
      </select>
      <Input v-model="filters.type" class="h-10" placeholder="类型，例如 mail.send" />
      <Input v-model="filters.accountId" class="h-10" placeholder="邮箱账号 ID" />
      <Button variant="outline" class="h-10 rounded-lg" @click="refresh()">刷新</Button>
      <Button class="h-10 rounded-lg" @click="runDueJobs">执行到期任务</Button>
    </section>

    <section class="overflow-hidden rounded-lg border border-border bg-background">
      <div v-if="pending" class="p-6 text-sm text-muted-foreground">加载中...</div>
      <div v-else-if="!jobs.length" class="p-6 text-sm text-muted-foreground">暂无重试任务。</div>
      <div v-else class="overflow-x-auto">
        <table class="w-full min-w-[1120px] text-left text-sm">
          <thead class="border-b border-border/60 bg-slate-100/80 text-xs text-muted-foreground dark:bg-zinc-900">
            <tr>
              <th class="px-3 py-2 font-medium">类型</th>
              <th class="px-3 py-2 font-medium">状态</th>
              <th class="px-3 py-2 font-medium">目标</th>
              <th class="px-3 py-2 font-medium">摘要</th>
              <th class="px-3 py-2 font-medium">次数</th>
              <th class="px-3 py-2 font-medium">下次执行</th>
              <th class="px-3 py-2 font-medium">最近错误</th>
              <th class="px-3 py-2 font-medium"></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border/60">
            <tr v-for="job in jobs" :key="job.id" class="align-top">
              <td class="px-3 py-3 font-mono text-xs">{{ job.type }}</td>
              <td class="px-3 py-3">
                <span class="rounded-full px-2 py-1 text-xs" :class="job.status === 'success' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : job.status === 'failed' ? 'bg-red-500/10 text-red-700 dark:text-red-300' : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'">
                  {{ job.status }}
                </span>
              </td>
              <td class="px-3 py-3">
                <div>{{ job.targetType || '-' }}</div>
                <div class="max-w-[180px] truncate font-mono text-xs text-muted-foreground">{{ job.targetId || job.accountId || '-' }}</div>
              </td>
              <td class="max-w-[320px] truncate px-3 py-3 text-xs">{{ formatSummary(job.summary) }}</td>
              <td class="px-3 py-3 text-xs">{{ job.attemptCount }} / {{ job.maxAttempts }}</td>
              <td class="px-3 py-3 text-xs">{{ formatDate(job.nextRunAt) }}</td>
              <td class="max-w-[280px] truncate px-3 py-3 text-xs text-red-700 dark:text-red-300">{{ job.lastError || '-' }}</td>
              <td class="px-3 py-3 text-right">
                <Button v-if="job.status === 'pending' || job.status === 'failed'" variant="outline" class="h-8 rounded-lg" @click="runJob(job)">重试</Button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
