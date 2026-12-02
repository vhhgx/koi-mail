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

const { data, pending, refresh } = useFetch<{ logs: AuditLog[], nextCursor?: string | null }>('/api/admin/audit', {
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
  <div class="flex flex-col gap-5">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <select v-model="filters.category" class="h-8 rounded-[9px] border border-input bg-[var(--lumina-sheet-subtle)] px-2.5 text-xs text-foreground">
          <option value="">全部类别</option>
          <option value="attachment_downloads">附件下载</option>
          <option value="agent_actions">Agent 调用</option>
          <option value="failures">失败日志</option>
        </select>
        <select v-model="filters.status" class="h-8 rounded-[9px] border border-input bg-[var(--lumina-sheet-subtle)] px-2.5 text-xs text-foreground">
          <option value="">全部状态</option>
          <option value="success">成功</option>
          <option value="failure">失败</option>
        </select>
        <Input v-model="filters.action" class="h-8 w-44 rounded-[9px] bg-[var(--lumina-sheet-subtle)] text-xs" placeholder="按 action 过滤..." />
      </div>
      <button type="button" class="h-8 rounded-[9px] border border-border/80 bg-[var(--lumina-sheet)] px-3 text-xs font-medium hover:bg-black/[0.035]" @click="refresh()">
        刷新
      </button>
    </div>

    <div v-if="pending" class="lumina-inset-group rounded-[13px] py-10 text-center text-xs text-muted-foreground">加载中...</div>
    <div v-else-if="!logs.length" class="lumina-inset-group rounded-[13px] py-10 text-center text-xs text-muted-foreground">暂无审计日志</div>
    <div v-else class="lumina-inset-group divide-y divide-border/60 overflow-hidden rounded-[13px]">
      <div v-for="log in logs" :key="log.id" class="px-4 py-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-mono text-xs font-medium text-foreground">{{ log.action }}</span>
            <span class="rounded-full px-2 py-0.5 text-[10.5px]" :class="log.status === 'success' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/10 text-red-700 dark:text-red-300'">
              {{ log.status === 'success' ? '成功' : '失败' }}
            </span>
          </div>
          <span class="text-[11px] tabular-nums text-muted-foreground">{{ formatDate(log.createdAt) }}</span>
        </div>
        <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
          <span>{{ log.actorEmail || log.actorId || '-' }} ({{ log.actorType }})</span>
          <span v-if="log.ip">· IP {{ log.ip }}</span>
          <span v-if="metadataText(log) && metadataText(log) !== '-'" class="truncate">· {{ metadataText(log) }}</span>
        </div>
        <div v-if="log.errorSummary" class="mt-1 text-xs text-red-600 dark:text-red-400">{{ log.errorSummary }}</div>
      </div>
    </div>
  </div>
</template>
