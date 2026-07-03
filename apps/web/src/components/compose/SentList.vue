<script setup lang="ts">
import { FilePenLine, Paperclip, Send } from 'lucide-vue-next'
import { formatAttachmentSize, formatBackendMessage, formatEmailDate, formatSentStatus } from '~/composables/useMailFormatters'
import type { SentMessageItem } from '~/types/mail'

const props = defineProps<{
  sentMessages: SentMessageItem[]
  retryingSentMessageId: string | null
}>()

const emit = defineEmits<{
  retry: [message: SentMessageItem]
  edit: [message: SentMessageItem]
}>()
</script>

<template>
  <section class="glass bento-card p-4">
    <div class="mb-3 flex items-center justify-between gap-3">
      <div class="text-sm font-semibold">已发送邮件</div>
      <Badge variant="secondary">{{ props.sentMessages.length }}</Badge>
    </div>
    <div v-if="props.sentMessages.length" class="space-y-3">
      <div v-for="message in props.sentMessages" :key="message.id" class="rounded-xl border border-border/50 bg-background/60 p-3">
        <div class="mb-1 flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="truncate text-sm font-medium">{{ message.subject }}</div>
            <div class="truncate text-xs text-muted-foreground">收件人 {{ message.to }}</div>
          </div>
          <Badge variant="secondary" class="shrink-0" :class="message.status === 'sent' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-destructive/10 text-destructive'">
            {{ formatSentStatus(message.status) }}
          </Badge>
        </div>
        <div class="text-xs text-muted-foreground">
          {{ formatEmailDate(message.sentAt) }}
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
        <div v-if="message.status !== 'sent'" class="mt-2 flex flex-wrap gap-2">
          <Button variant="outline" class="h-8 rounded-xl text-xs" :disabled="props.retryingSentMessageId === message.id" @click="emit('retry', message)">
            <Send class="h-3.5 w-3.5" />
            <span>{{ props.retryingSentMessageId === message.id ? '重试中' : '重试发送' }}</span>
          </Button>
          <Button variant="ghost" class="h-8 rounded-xl text-xs" @click="emit('edit', message)">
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
