<script setup lang="ts">
import { Send } from 'lucide-vue-next'
import { formatBackendMessage, formatEmailDate, formatSentStatus } from '~/composables/useMailFormatters'
import type { SentMessageItem } from '~/types/mail'

const props = defineProps<{
  sentMessages: SentMessageItem[]
  retryingSentMessageId: string | null
}>()

const emit = defineEmits<{
  retry: [message: SentMessageItem]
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
        <Button v-if="message.status !== 'sent'" variant="outline" class="mt-2 h-8 rounded-xl text-xs" :disabled="props.retryingSentMessageId === message.id" @click="emit('retry', message)">
          <Send class="h-3.5 w-3.5" />
          <span>{{ props.retryingSentMessageId === message.id ? '重试中' : '重试发送' }}</span>
        </Button>
      </div>
    </div>
    <div v-else class="rounded-xl border border-dashed border-border/70 p-4 text-sm text-muted-foreground">
      暂无已发送邮件
    </div>
  </section>
</template>
