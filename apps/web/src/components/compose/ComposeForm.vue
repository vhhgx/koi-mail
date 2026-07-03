<script setup lang="ts">
import { AlertCircle, CheckCircle2, Mail, Paperclip, RotateCcw, Send, ShieldAlert, Upload, X } from 'lucide-vue-next'
import { formatAccountStatus } from '~/composables/useMailFormatters'
import { formatAttachmentSize } from '~/composables/useMailFormatters'
import RichTextEditor from './RichTextEditor.vue'
import type { AccountSummary, ComposeState, ContactItem, MailSignatureItem, MailTemplateItem } from '~/types/mail'

const composeAccountId = defineModel<string | null>('composeAccountId', { required: true })
const compose = defineModel<ComposeState>('compose', { required: true })

const props = defineProps<{
  accounts: AccountSummary[]
  composeAccount: AccountSummary | null
  contacts: ContactItem[]
  signatures: MailSignatureItem[]
  templates: MailTemplateItem[]
  isSavingDraft: boolean
  isSending: boolean
}>()

const emit = defineEmits<{
  clear: []
  saveDraft: []
  send: []
  addRecipient: [field: 'to' | 'cc' | 'bcc', contact: ContactItem]
  insertSignature: [signature: MailSignatureItem]
  insertTemplate: [template: MailTemplateItem]
  addAttachments: [files: FileList | File[]]
  removeAttachment: [index: number]
  retryAttachment: [index: number]
}>()

const focusedRecipientField = ref<'to' | 'cc' | 'bcc'>('to')
const selectedSignatureId = ref('')
const selectedTemplateId = ref('')
const isDraggingAttachment = ref(false)
const richTextEditor = ref<InstanceType<typeof RichTextEditor> | null>(null)
const recipientQuery = computed(() => {
  const value = compose.value[focusedRecipientField.value] ?? ''
  return value.split(/[,;]/).pop()?.trim().toLowerCase() ?? ''
})
const suggestedContacts = computed(() => {
  const query = recipientQuery.value
  return props.contacts
    .filter((contact) => {
      if (!query) return true
      return contact.email.toLowerCase().includes(query)
        || (contact.displayName ?? '').toLowerCase().includes(query)
        || (contact.company ?? '').toLowerCase().includes(query)
    })
    .slice(0, 6)
})
const selectedSignature = computed(() => props.signatures.find((signature) => signature.id === selectedSignatureId.value) ?? null)
const selectedTemplate = computed(() => props.templates.find((template) => template.id === selectedTemplateId.value) ?? null)
const hasBlockingAttachments = computed(() => compose.value.attachments.some((attachment) => attachment.status === 'reading' || attachment.status === 'uploading' || attachment.status === 'error'))

function onDropAttachments(event: DragEvent) {
  isDraggingAttachment.value = false
  const files = event.dataTransfer?.files
  if (files?.length) {
    emit('addAttachments', files)
  }
}

function insertSelectedTemplate(template: MailTemplateItem) {
  richTextEditor.value?.insertPlainText(template.bodyText)
  emit('insertTemplate', template)
}

function insertSelectedSignature(signature: MailSignatureItem) {
  richTextEditor.value?.insertPlainText(signature.contentText)
  emit('insertSignature', signature)
}
</script>

<template>
  <main class="glass bento-card p-4">
    <div class="grid gap-3">
      <Select v-model="composeAccountId">
        <SelectTrigger class="h-10 rounded-xl bg-white/70 dark:bg-white/5">
          <div class="flex min-w-0 items-center gap-2">
            <Mail class="h-4 w-4 shrink-0 text-muted-foreground" />
            <span class="truncate">{{ props.composeAccount?.email ?? '选择发件邮箱' }}</span>
          </div>
        </SelectTrigger>
        <SelectContent class="rounded-xl">
          <SelectGroup>
            <SelectItem v-for="account in props.accounts" :key="account.id" :value="account.id" class="cursor-pointer rounded-lg">
              <div class="min-w-0">
                <div class="truncate text-sm font-medium">{{ account.email }}</div>
                <div class="truncate text-xs text-muted-foreground">{{ account.provider }} · {{ formatAccountStatus(account.status) }}</div>
              </div>
            </SelectItem>
          </SelectGroup>
        </SelectContent>
      </Select>

      <div class="grid gap-2">
        <Input v-model="compose.to" class="rounded-xl bg-white/70 dark:bg-white/5" placeholder="收件人" @focus="focusedRecipientField = 'to'" />
        <div v-if="suggestedContacts.length" class="flex flex-wrap gap-2">
          <button
            v-for="contact in suggestedContacts"
            :key="contact.id"
            type="button"
            class="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-background/80 px-2.5 py-1 text-xs hover:bg-muted"
            @click="emit('addRecipient', focusedRecipientField, contact)"
          >
            <span class="truncate">{{ contact.displayName || contact.email }}</span>
            <span class="shrink-0 text-muted-foreground">{{ contact.email }}</span>
            <Badge v-if="contact.scope === 'shared'" variant="secondary" class="h-4 px-1 text-[10px]">共享</Badge>
          </button>
        </div>
      </div>
      <div class="grid gap-3 sm:grid-cols-2">
        <Input v-model="compose.cc" class="rounded-xl bg-white/70 dark:bg-white/5" placeholder="抄送" @focus="focusedRecipientField = 'cc'" />
        <Input v-model="compose.bcc" class="rounded-xl bg-white/70 dark:bg-white/5" placeholder="密送" @focus="focusedRecipientField = 'bcc'" />
      </div>
      <Input v-model="compose.subject" class="rounded-xl bg-white/70 dark:bg-white/5" placeholder="主题" />
      <div class="grid gap-2 rounded-xl border border-border/50 bg-white/50 p-3 dark:bg-white/5 lg:grid-cols-2">
        <div class="flex min-w-0 gap-2">
          <Select v-model="selectedTemplateId">
            <SelectTrigger class="h-9 min-w-0 flex-1 rounded-xl bg-background/80">
              <span class="truncate text-sm">{{ selectedTemplate?.name ?? '选择模板' }}</span>
            </SelectTrigger>
            <SelectContent class="rounded-xl">
              <SelectGroup>
                <SelectItem v-for="template in props.templates" :key="template.id" :value="template.id" class="cursor-pointer rounded-lg">
                  <div class="min-w-0">
                    <div class="truncate text-sm font-medium">{{ template.name }}</div>
                    <div class="truncate text-xs text-muted-foreground">{{ template.category || '常用模板' }}</div>
                  </div>
                </SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
          <Button variant="outline" class="h-9 shrink-0 rounded-xl" :disabled="!selectedTemplate" @click="selectedTemplate && insertSelectedTemplate(selectedTemplate)">
            插入模板
          </Button>
        </div>
        <div class="flex min-w-0 gap-2">
          <Select v-model="selectedSignatureId">
            <SelectTrigger class="h-9 min-w-0 flex-1 rounded-xl bg-background/80">
              <span class="truncate text-sm">{{ selectedSignature?.name ?? '选择签名' }}</span>
            </SelectTrigger>
            <SelectContent class="rounded-xl">
              <SelectGroup>
                <SelectItem v-for="signature in props.signatures" :key="signature.id" :value="signature.id" class="cursor-pointer rounded-lg">
                  <div class="min-w-0">
                    <div class="truncate text-sm font-medium">{{ signature.name }}</div>
                    <div class="truncate text-xs text-muted-foreground">{{ signature.accountId ? '邮箱默认签名' : '全局签名' }}</div>
                  </div>
                </SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
          <Button variant="outline" class="h-9 shrink-0 rounded-xl" :disabled="!selectedSignature" @click="selectedSignature && insertSelectedSignature(selectedSignature)">
            插入签名
          </Button>
        </div>
      </div>
      <RichTextEditor ref="richTextEditor" v-model:body-html="compose.bodyHtml" v-model:body-text="compose.bodyText" />
      <div
        class="grid gap-2 rounded-xl border border-border/50 bg-white/50 p-3 dark:bg-white/5"
        :class="isDraggingAttachment ? 'border-indigo-300 bg-indigo-50/60 dark:border-indigo-400/40 dark:bg-indigo-950/20' : ''"
        @dragenter.prevent="isDraggingAttachment = true"
        @dragover.prevent="isDraggingAttachment = true"
        @dragleave.prevent="isDraggingAttachment = false"
        @drop.prevent="onDropAttachments"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-2 text-sm font-medium">
            <Paperclip class="h-4 w-4 text-muted-foreground" />
            <span>附件</span>
            <span class="text-xs text-muted-foreground">{{ compose.attachments.length }} 个</span>
          </div>
          <label class="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border bg-background px-3 text-xs font-medium hover:bg-muted">
            添加附件
            <input class="hidden" type="file" multiple @change="event => {
              const input = event.target as HTMLInputElement
              if (input.files?.length) emit('addAttachments', input.files)
              input.value = ''
            }">
          </label>
        </div>
        <div class="flex items-center gap-2 rounded-lg border border-dashed border-border bg-background/60 px-3 py-3 text-xs text-muted-foreground">
          <Upload class="h-4 w-4 shrink-0" />
          <span class="text-pretty">可拖拽文件到这里，最多 10 个，单个不超过 10MB，总大小不超过 20MB。</span>
        </div>
        <div v-if="compose.attachments.length" class="grid gap-2">
          <div
            v-for="(attachment, index) in compose.attachments"
            :key="`${attachment.filename}-${attachment.size}-${index}`"
            class="flex min-w-0 items-center justify-between gap-3 rounded-lg bg-background/80 px-3 py-2"
            :class="attachment.status === 'error' ? 'border border-destructive/30 bg-destructive/5' : ''"
          >
            <div class="flex min-w-0 items-start gap-2">
              <AlertCircle v-if="attachment.status === 'error'" class="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <CheckCircle2 v-else-if="attachment.status === 'saved'" class="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <Paperclip v-else class="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <div class="min-w-0">
                <div class="truncate text-sm font-medium">{{ attachment.filename }}</div>
                <div class="truncate text-xs" :class="attachment.status === 'error' ? 'text-destructive' : 'text-muted-foreground'">
                  <template v-if="attachment.status === 'error'">
                    {{ attachment.error || '附件读取失败' }}
                  </template>
                  <template v-else>
                    {{ attachment.contentType || '未知类型' }} · {{ formatAttachmentSize(attachment.size) }}
                    <span v-if="attachment.status === 'reading'">· 读取中</span>
                    <span v-else-if="attachment.status === 'uploading'">· 上传中</span>
                    <span v-else-if="attachment.id && !attachment.contentBase64">· 已上传</span>
                    <span v-else>· 待发送</span>
                  </template>
                </div>
                <div
                  v-if="attachment.riskReason"
                  class="mt-1 flex items-center gap-1 text-xs"
                  :class="attachment.riskLevel === 'danger' ? 'text-destructive' : 'text-amber-700 dark:text-amber-300'"
                >
                  <ShieldAlert class="h-3.5 w-3.5 shrink-0" />
                  <span class="truncate">{{ attachment.riskReason }}</span>
                </div>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <Button
                v-if="attachment.status === 'error' && attachment.canRetry"
                variant="ghost"
                size="icon"
                class="h-8 w-8 rounded-lg"
                aria-label="重试附件上传"
                @click="emit('retryAttachment', index)"
              >
                <RotateCcw class="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" class="h-8 w-8 rounded-lg" aria-label="移除附件" @click="emit('removeAttachment', index)">
                <X class="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      </div>
      <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Button variant="ghost" class="h-9 rounded-xl text-xs" @click="emit('clear')">
          清空
        </Button>
        <div class="grid gap-2 sm:grid-cols-2">
          <Button variant="outline" class="h-9 rounded-xl" :disabled="props.isSavingDraft || !composeAccountId" @click="emit('saveDraft')">
            {{ props.isSavingDraft ? '保存中' : compose.draftId ? '更新草稿' : '保存草稿' }}
          </Button>
          <Button class="h-9 rounded-xl" :disabled="props.isSending || hasBlockingAttachments || !composeAccountId || !compose.to || !compose.subject || (!compose.bodyText && !compose.bodyHtml && !compose.attachments.length)" @click="emit('send')">
            <Send class="h-4 w-4" />
            <span>{{ props.isSending ? '发送中' : '发送邮件' }}</span>
          </Button>
        </div>
      </div>
    </div>
  </main>
</template>
