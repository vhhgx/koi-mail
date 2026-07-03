<script setup lang="ts">
type AuditLog = {
  id: string
  actorType: string
  actorId?: string | null
  actorEmail?: string | null
  action: string
  targetType?: string | null
  targetId?: string | null
  accountId?: string | null
  status: string
  errorSummary?: string | null
  ip?: string | null
  userAgent?: string | null
  createdAt: string
  metadata: Record<string, unknown>
}

const filters = ref({
  category: '',
  action: '',
  status: '',
  accountId: '',
  targetType: '',
})

const query = computed(() => ({
  limit: 100,
  ...(filters.value.category ? { category: filters.value.category } : {}),
  ...(filters.value.action ? { action: filters.value.action } : {}),
  ...(filters.value.status ? { status: filters.value.status } : {}),
  ...(filters.value.accountId ? { accountId: filters.value.accountId } : {}),
  ...(filters.value.targetType ? { targetType: filters.value.targetType } : {}),
}))

const { data, pending, refresh } = await useFetch<{ logs: AuditLog[], nextCursor?: string | null }>('/api/admin/audit', {
  query,
  default: () => ({ logs: [] }),
})

const logs = computed(() => data.value?.logs ?? [])

function formatDate(value: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function metadataText(log: AuditLog) {
  const metadata = log.metadata ?? {}
  const parts = [
    typeof metadata.filename === 'string' ? metadata.filename : '',
    typeof metadata.contentType === 'string' ? metadata.contentType : '',
    typeof metadata.size === 'number' ? formatSize(metadata.size) : '',
    typeof metadata.emailId === 'string' ? `邮件 ${metadata.emailId}` : '',
  ].filter(Boolean)

  return parts.length ? parts.join(' / ') : '-'
}

function formatSize(value: number) {
  if (value >= 1024 * 1024) return `${Math.round(value / 1024 / 1024)}MB`
  if (value >= 1024) return `${Math.round(value / 1024)}KB`
  return `${value}B`
}
</script>

<template>
  <div class="space-y-4">
    <section class="grid gap-3 rounded-lg border border-border bg-background p-4 md:grid-cols-[180px_1fr_150px_1fr_1fr_auto]">
      <select v-model="filters.category" class="h-10 rounded-md border border-input bg-background px-3 text-sm">
        <option value="">全部类别</option>
        <option value="attachment_downloads">附件下载</option>
        <option value="agent_actions">Agent 调用</option>
        <option value="failures">失败日志</option>
      </select>
      <Input v-model="filters.action" class="h-10" placeholder="按 action 过滤，例如 mail.send" />
      <select v-model="filters.status" class="h-10 rounded-md border border-input bg-background px-3 text-sm">
        <option value="">全部状态</option>
        <option value="success">成功</option>
        <option value="failure">失败</option>
      </select>
      <Input v-model="filters.accountId" class="h-10" placeholder="邮箱账号 ID" />
      <Input v-model="filters.targetType" class="h-10" placeholder="目标类型" />
      <Button class="h-10 rounded-lg" @click="refresh()">刷新</Button>
    </section>

    <section class="overflow-hidden rounded-lg border border-border bg-background">
      <div v-if="pending" class="p-6 text-sm text-muted-foreground">加载中...</div>
      <div v-else-if="!logs.length" class="p-6 text-sm text-muted-foreground">暂无审计日志。</div>
      <div v-else class="overflow-x-auto">
        <table class="w-full min-w-[1040px] text-left text-sm">
          <thead class="border-b border-border/60 bg-slate-100/80 text-xs text-muted-foreground dark:bg-zinc-900">
            <tr>
              <th class="px-3 py-2 font-medium">时间</th>
              <th class="px-3 py-2 font-medium">状态</th>
              <th class="px-3 py-2 font-medium">操作</th>
              <th class="px-3 py-2 font-medium">操作者</th>
              <th class="px-3 py-2 font-medium">目标</th>
              <th class="px-3 py-2 font-medium">邮箱</th>
              <th class="px-3 py-2 font-medium">详情</th>
              <th class="px-3 py-2 font-medium">IP</th>
              <th class="px-3 py-2 font-medium">错误</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border/60">
            <tr v-for="log in logs" :key="log.id" class="align-top">
              <td class="whitespace-nowrap px-3 py-3 text-xs text-muted-foreground">{{ formatDate(log.createdAt) }}</td>
              <td class="px-3 py-3">
                <span class="rounded-full px-2 py-1 text-xs" :class="log.status === 'success' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/10 text-red-700 dark:text-red-300'">
                  {{ log.status === 'success' ? '成功' : '失败' }}
                </span>
              </td>
              <td class="px-3 py-3 font-mono text-xs">{{ log.action }}</td>
              <td class="px-3 py-3">
                <div>{{ log.actorEmail || log.actorId || '-' }}</div>
                <div class="text-xs text-muted-foreground">{{ log.actorType }}</div>
              </td>
              <td class="px-3 py-3">
                <div>{{ log.targetType || '-' }}</div>
                <div class="max-w-[220px] truncate font-mono text-xs text-muted-foreground">{{ log.targetId || '-' }}</div>
              </td>
              <td class="max-w-[180px] truncate px-3 py-3 font-mono text-xs">{{ log.accountId || '-' }}</td>
              <td class="max-w-[260px] truncate px-3 py-3 text-xs text-muted-foreground">{{ metadataText(log) }}</td>
              <td class="px-3 py-3 text-xs">{{ log.ip || '-' }}</td>
              <td class="max-w-[240px] truncate px-3 py-3 text-xs text-red-700 dark:text-red-300">{{ log.errorSummary || '-' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
