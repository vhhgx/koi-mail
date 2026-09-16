<script setup lang="ts">
import { FileText, Paperclip, Search, Trash2 } from 'lucide-vue-next'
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

const draftSearch = ref('')
const filteredDraftMessages = computed(() => {
  const query = draftSearch.value.trim().toLowerCase()
  const sorted = [...props.draftMessages].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
  if (!query) return sorted
  return sorted.filter((message) => getDraftSearchText(message).includes(query))
})

function getDraftSearchText(message: DraftMessageItem) {
  return [
    message.subject,
    message.to,
    message.cc,
    message.bcc,
    message.bodyText,
    message.attachments?.map((attachment) => attachment.filename).join(' '),
  ].filter(Boolean).join(' ').toLowerCase()
}

function isPdfAttachment(attachment: NonNullable<DraftMessageItem['attachments']>[number]) {
  return attachment.contentType.toLowerCase() === 'application/pdf' || attachment.filename.toLowerCase().endsWith('.pdf')
}

function draftPdfCount(message: DraftMessageItem) {
  return message.attachments?.filter(isPdfAttachment).length ?? 0
}
</script>

<template>
  <section class="glass bento-card min-w-0 p-4">
    <div class="mb-3 flex items-center justify-between gap-3">
      <div class="text-sm font-semibold">草稿</div>
      <Badge variant="secondary">{{ props.draftMessages.length }}</Badge>
    </div>
    <div class="relative mb-3">
      <Search class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
      <Input v-model="draftSearch" class="h-9 rounded-xl bg-background/70 pl-8 text-xs" placeholder="搜索草稿、收件人、附件" />
    </div>
    <div v-if="filteredDraftMessages.length" class="space-y-3">
      <div v-for="message in filteredDraftMessages" :key="message.id" class="rounded-xl border border-border/50 bg-background/60 p-3">
        <button class="block w-full min-w-0 text-left" @click="emit('load', message)">
          <div class="flex min-w-0 items-start justify-between gap-2">
            <div class="min-w-0 truncate text-sm font-medium">{{ message.subject || '（无主题）' }}</div>
            <div class="flex shrink-0 gap-1">
              <Badge v-if="message.attachments?.length" variant="secondary" class="rounded-md px-1.5 py-0 text-[10px]">
                <Paperclip class="mr-1 size-3" />
                {{ message.attachments.length }}
              </Badge>
              <Badge v-if="draftPdfCount(message)" variant="outline" class="rounded-md px-1.5 py-0 text-[10px]">
                <FileText class="mr-1 size-3" />
                PDF {{ draftPdfCount(message) }}
              </Badge>
            </div>
          </div>
          <div class="mt-1 truncate text-xs text-muted-foreground">收件人 {{ message.to || '（无收件人）' }}</div>
          <div class="mt-1 text-xs text-muted-foreground">更新 {{ formatEmailDate(message.updatedAt) }}</div>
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
      {{ props.draftMessages.length ? '没有匹配的草稿' : '暂无草稿' }}
    </div>
  </section>
</template>
