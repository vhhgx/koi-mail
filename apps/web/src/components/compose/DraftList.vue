<script setup lang="ts">
import { FileText, Loader2, Paperclip, Search, Trash2 } from 'lucide-vue-next'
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
  <section class="min-w-0">
    <div class="relative mb-3">
      <Search class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
      <Input v-model="draftSearch" class="h-8 rounded-[9px] bg-[var(--lumina-sheet)] pl-8 text-xs" placeholder="搜索草稿、收件人、附件" />
    </div>
    <div v-if="filteredDraftMessages.length" class="divide-y divide-border/60 rounded-xl bg-[var(--lumina-sheet)]">
      <div v-for="message in filteredDraftMessages" :key="message.id" class="p-3 transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.03]">
        <button class="block w-full min-w-0 text-left" @click="emit('load', message)">
          <div class="flex min-w-0 items-start justify-between gap-2">
            <div class="min-w-0 truncate text-[13px] font-medium text-foreground">{{ message.subject || '（无主题）' }}</div>
            <span class="shrink-0 text-[11px] tabular-nums text-muted-foreground">{{ formatEmailDate(message.updatedAt) }}</span>
          </div>
          <div class="mt-0.5 truncate text-xs text-muted-foreground">{{ message.to || '（无收件人）' }}</div>
          <div v-if="message.attachments?.length" class="mt-1.5 flex flex-wrap gap-1">
            <span
              v-for="attachment in message.attachments.slice(0, 2)"
              :key="attachment.id || `${attachment.filename}-${attachment.size}`"
              class="inline-flex max-w-full items-center gap-1 rounded bg-black/[0.05] px-1.5 py-0.5 text-[10.5px] text-muted-foreground dark:bg-white/[0.08]"
            >
              <Paperclip class="size-2.5" />
              <span class="truncate">{{ attachment.filename }}</span>
              <span class="shrink-0">{{ formatAttachmentSize(attachment.size) }}</span>
            </span>
            <span v-if="message.attachments.length > 2" class="rounded bg-black/[0.05] px-1.5 py-0.5 text-[10.5px] text-muted-foreground dark:bg-white/[0.08]">
              +{{ message.attachments.length - 2 }}
            </span>
          </div>
        </button>
        <div class="mt-2 flex items-center justify-between">
          <span v-if="draftPdfCount(message)" class="inline-flex items-center gap-1 text-[10.5px] text-muted-foreground">
            <FileText class="size-3" /> PDF {{ draftPdfCount(message) }}
          </span>
          <span v-else />
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-600 disabled:opacity-50"
            :disabled="props.deletingDraftId === message.id"
            @click="emit('delete', message)"
          >
            <Loader2 v-if="props.deletingDraftId === message.id" class="size-3 animate-spin" />
            <Trash2 v-else class="size-3" />
            <span>{{ props.deletingDraftId === message.id ? '删除中' : '删除' }}</span>
          </button>
        </div>
      </div>
    </div>
    <div v-else class="rounded-xl bg-[var(--lumina-sheet)] px-4 py-10 text-center text-xs text-muted-foreground">
      {{ props.draftMessages.length ? '没有匹配的草稿' : '暂无草稿' }}
    </div>
  </section>
</template>
