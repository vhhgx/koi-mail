<script setup lang="ts">
import { ChevronDown, ChevronUp, Copy, FilePenLine, Paperclip, RotateCcw, Send } from 'lucide-vue-next'
import { formatAttachmentSize, formatBackendMessage, formatEmailDate, formatSentStatus } from '~/composables/useMailFormatters'
import type { SentMessageItem } from '~/types/mail'
import type { SentMessageFilters } from '~/composables/useCompose'

const filters = defineModel<SentMessageFilters>('filters', { required: true })

const props = defineProps<{
  sentMessages: SentMessageItem[]
  retryingSentMessageId: string | null
}>()

const emit = defineEmits<{
  retry: [message: SentMessageItem]
  edit: [message: SentMessageItem]
}>()

const expandedMessageIds = ref(new Set<string>())
const copiedNotice = ref('')

const statusOptions = [
  { value: 'all', label: '全部' },
  { value: 'sent', label: '成功' },
  { value: 'partial', label: '部分发送失败' },
  { value: 'sent-local', label: '本地副本待同步' },
  { value: 'error', label: '失败' },
] as const

const booleanFilterOptions = [
  { value: 'all', label: '全部' },
  { value: 'true', label: '有' },
  { value: 'false', label: '无' },
] as const

function sentStatusClass(status: string) {
  if (['scheduled', 'sending', 'appending'].includes(status)) return 'bg-primary/10 text-primary'
  if (status === 'sent') return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
  if (status === 'sent-local') return 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
  return 'bg-destructive/10 text-destructive'
}

function sentStatusText(message: SentMessageItem) {
  if (message.status === 'sent-local') return '已发出，本地副本待同步'
  return formatSentStatus(message.status)
}

function retryButtonText(message: SentMessageItem) {
  if (props.retryingSentMessageId === message.id) return '重试中'
  if (message.status === 'sent-local') return '重试保存副本'
  if (message.status === 'partial') return '仅重试被拒绝的收件人'
  return '立即重试'
}

function hasDiagnostics(message: SentMessageItem) {
  return Boolean(message.error || message.retryJob || message.attempts?.length)
}

function toggleExpanded(message: SentMessageItem) {
  const next = new Set(expandedMessageIds.value)
  if (next.has(message.id)) {
    next.delete(message.id)
  } else {
    next.add(message.id)
  }
  expandedMessageIds.value = next
}

async function copyText(label: string, value?: string | null) {
  if (!value) return
  try {
    await navigator.clipboard?.writeText(value)
    copiedNotice.value = `已复制${label}`
    window.setTimeout(() => {
      copiedNotice.value = ''
    }, 1600)
  } catch {
    copiedNotice.value = '复制失败'
  }
}

function attemptLabel(attempt: NonNullable<SentMessageItem['attempts']>[number]) {
  if (attempt.mode === 'initial-send') return '首次发送'
  if (attempt.mode === 'retry-send') return '重试发送'
  if (attempt.mode === 'retry-append') return '重试保存副本'
  return attempt.mode
}
</script>

<template>
  <section class="min-w-0">
    <div class="mb-3 grid gap-2">
      <Input v-model="filters.q" class="h-8 rounded-[9px] bg-[var(--koi-sheet)] text-xs" placeholder="搜索收件人、主题或错误" />
      <div class="grid grid-cols-3 gap-1.5">
        <select v-model="filters.status" class="h-7 rounded-lg border border-border/70 bg-[var(--koi-sheet)] px-2 text-[11px] text-foreground">
          <option v-for="option in statusOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
        <select v-model="filters.hasAttachment" class="h-7 rounded-lg border border-border/70 bg-[var(--koi-sheet)] px-2 text-[11px] text-foreground">
          <option v-for="option in booleanFilterOptions" :key="option.value" :value="option.value">附件:{{ option.label }}</option>
        </select>
        <select v-model="filters.hasPdf" class="h-7 rounded-lg border border-border/70 bg-[var(--koi-sheet)] px-2 text-[11px] text-foreground">
          <option v-for="option in booleanFilterOptions" :key="option.value" :value="option.value">PDF:{{ option.label }}</option>
        </select>
      </div>
      <div v-if="copiedNotice" class="rounded-lg bg-blue-500/10 px-2.5 py-1 text-[11px] text-blue-700 dark:text-blue-300">
        {{ copiedNotice }}
      </div>
    </div>
    <div v-if="props.sentMessages.length" class="space-y-2.5">
      <div v-for="message in props.sentMessages" :key="message.id" class="rounded-xl bg-[var(--koi-sheet)] p-3">
        <div class="mb-1 flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="truncate text-sm font-medium">{{ message.subject }}</div>
            <div class="truncate text-xs text-muted-foreground">收件人 {{ message.to }}</div>
          </div>
          <Badge variant="secondary" class="shrink-0" :class="sentStatusClass(message.status)">
            {{ sentStatusText(message) }}
          </Badge>
        </div>
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>{{ formatEmailDate(message.status === 'scheduled' && message.scheduledAt ? message.scheduledAt : message.sentAt) }}</span>
          <span v-if="message.retryCount">重试 {{ message.retryCount }} 次</span>
          <span v-if="message.nextRetryAt">下次 {{ formatEmailDate(message.nextRetryAt) }}</span>
          <span v-if="typeof message.attachmentCount === 'number'">附件 {{ message.attachmentCount }}</span>
          <span v-if="message.pdfCount">PDF {{ message.pdfCount }}</span>
          <span v-if="message.error"> · {{ formatBackendMessage(message.error) }}</span>
        </div>
        <div v-if="message.attachments?.length" class="mt-2 flex flex-wrap gap-1.5">
          <span
            v-for="attachment in message.attachments.slice(0, 3)"
            :key="attachment.id || `${attachment.filename}-${attachment.size}`"
            class="inline-flex max-w-full items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground"
          >
            <Paperclip class="size-3" />
            <span class="truncate">{{ attachment.filename }}</span>
            <span class="shrink-0">{{ formatAttachmentSize(attachment.size) }}</span>
          </span>
          <span v-if="message.attachments.length > 3" class="rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
            +{{ message.attachments.length - 3 }}
          </span>
        </div>
        <div class="mt-2 flex flex-wrap gap-1.5">
          <Button variant="ghost" class="h-7 rounded-lg px-2 text-[11px]" @click="copyText('收件人', message.to)">
            <Copy class="h-3 w-3" />
            收件人
          </Button>
          <Button variant="ghost" class="h-7 rounded-lg px-2 text-[11px]" @click="copyText('主题', message.subject)">
            <Copy class="h-3 w-3" />
            主题
          </Button>
          <Button v-if="message.error" variant="ghost" class="h-7 rounded-lg px-2 text-[11px]" @click="copyText('错误信息', message.error)">
            <Copy class="h-3 w-3" />
            错误
          </Button>
          <Button v-if="hasDiagnostics(message)" variant="ghost" class="h-7 rounded-lg px-2 text-[11px]" @click="toggleExpanded(message)">
            <ChevronUp v-if="expandedMessageIds.has(message.id)" class="h-3 w-3" />
            <ChevronDown v-else class="h-3 w-3" />
            详情
          </Button>
        </div>
        <div v-if="expandedMessageIds.has(message.id)" class="mt-2 grid gap-2 rounded-lg border border-border/60 bg-muted/40 p-2 text-xs">
          <div v-if="message.retryJob" class="grid gap-1 text-muted-foreground">
            <div class="font-medium text-foreground">自动重试</div>
            <div>状态 {{ message.retryJob.status }} · {{ message.retryJob.attemptCount }}/{{ message.retryJob.maxAttempts }} · 下次 {{ formatEmailDate(message.retryJob.nextRunAt) }}</div>
            <div v-if="message.retryJob.lastError" class="text-destructive">{{ formatBackendMessage(message.retryJob.lastError) }}</div>
          </div>
          <div v-if="message.attempts?.length" class="grid gap-1.5">
            <div class="font-medium">最近记录</div>
            <div v-for="attempt in message.attempts" :key="attempt.id" class="rounded-md bg-background/70 px-2 py-1">
              <div class="flex items-center justify-between gap-2">
                <span>{{ attemptLabel(attempt) }} · {{ attempt.status }}</span>
                <span class="shrink-0 text-muted-foreground">{{ formatEmailDate(attempt.startedAt) }}</span>
              </div>
              <div v-if="attempt.error" class="mt-0.5 text-destructive">{{ formatBackendMessage(attempt.error) }}</div>
              <div v-else-if="attempt.smtpResponse" class="mt-0.5 text-muted-foreground">{{ attempt.smtpResponse }}</div>
              <div v-if="attempt.recipients?.accepted.length" class="mt-0.5 break-all">SMTP 已接受 {{ attempt.recipients.accepted.join('、') }}</div>
              <div v-if="attempt.recipients?.rejected.length" class="mt-0.5 break-all text-destructive">SMTP 已拒绝 {{ attempt.recipients.rejected.join('、') }}</div>
            </div>
          </div>
        </div>
        <div v-if="message.status === 'error' || message.status === 'sent-local' || message.status === 'partial'" class="mt-2 flex flex-wrap gap-2">
          <Button variant="outline" class="h-8 rounded-xl text-xs" :disabled="props.retryingSentMessageId === message.id" @click="emit('retry', message)">
            <RotateCcw v-if="message.status === 'sent-local'" class="h-3.5 w-3.5" />
            <Send v-else class="h-3.5 w-3.5" />
            <span>{{ retryButtonText(message) }}</span>
          </Button>
          <Button v-if="message.status !== 'partial'" variant="ghost" class="h-8 rounded-xl text-xs" @click="emit('edit', message)">
            <FilePenLine class="h-3.5 w-3.5" />
            <span>重新编辑</span>
          </Button>
        </div>
      </div>
    </div>
    <div v-else class="rounded-xl border border-dashed border-border/70 p-4 text-sm text-muted-foreground">
      暂无已发送邮件
    </div>
  </section>
</template>
