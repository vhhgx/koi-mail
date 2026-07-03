<script setup lang="ts">
import { Paperclip, Trash2 } from 'lucide-vue-next'
import { formatAttachmentSize, formatEmailDate } from '~/composables/useMailFormatters'
import type { DraftMessageItem } from '~/types/mail'

const props = defineProps<{
  draftMessages: DraftMessageItem[]
  deletingDraftId: string | null
}>()

const emit = defineEmits<{
  load: [message: DraftMessageItem]
  delete: [message: DraftMessageItem]
}>()
</script>

<template>
  <section class="glass bento-card p-4">
    <div class="mb-3 flex items-center justify-between gap-3">
      <div class="text-sm font-semibold">草稿</div>
      <Badge variant="secondary">{{ props.draftMessages.length }}</Badge>
    </div>
    <div v-if="props.draftMessages.length" class="space-y-3">
      <div v-for="message in props.draftMessages" :key="message.id" class="rounded-xl border border-border/50 bg-background/60 p-3">
        <button class="block w-full min-w-0 text-left" @click="emit('load', message)">
          <div class="truncate text-sm font-medium">{{ message.subject || '（无主题）' }}</div>
          <div class="mt-1 truncate text-xs text-muted-foreground">收件人 {{ message.to || '（无收件人）' }}</div>
          <div class="mt-1 text-xs text-muted-foreground">{{ formatEmailDate(message.updatedAt) }}</div>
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
        </button>
        <Button variant="outline" class="mt-2 h-8 rounded-xl text-xs" :disabled="props.deletingDraftId === message.id" @click="emit('delete', message)">
          <Trash2 class="h-3.5 w-3.5" />
          <span>{{ props.deletingDraftId === message.id ? '删除中' : '删除' }}</span>
        </Button>
      </div>
    </div>
    <div v-else class="rounded-xl border border-dashed border-border/70 p-4 text-sm text-muted-foreground">
      暂无草稿
    </div>
  </section>
</template>
