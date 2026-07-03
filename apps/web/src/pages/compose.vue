<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'

const {
  accounts,
  composeAccount,
  composeAccountId,
  selectedAccountId,
  operationNotice,
  isSending,
  isSavingDraft,
  deletingDraftId,
  retryingSentMessageId,
  compose,
  sentMessages,
  draftMessages,
  contacts,
  signatures,
  templates,
  clearCompose,
  loadDraft,
  saveDraft,
  sendMessage,
  deleteDraft,
  retrySentMessage,
  editSentMessage,
  addAttachments,
  removeAttachment,
  replaceAttachment,
  retryAttachment,
  addRecipient,
  insertSignature,
  insertTemplate,
} = await useCompose()
</script>

<template>
  <div class="min-h-screen bg-slate-50 text-foreground transition-colors duration-300 dark:bg-[#080808]">
    <div class="mx-auto flex min-h-screen w-full max-w-[1400px] flex-col gap-4 p-4 sm:p-6 lg:p-8">
      <header class="glass bento-card flex items-center justify-between gap-3 p-4">
        <div class="flex items-center gap-3">
          <Button as="a" href="/" variant="ghost" size="icon" class="h-9 w-9 rounded-xl">
            <ArrowLeft class="h-4 w-4" />
          </Button>
          <div>
            <h1 class="text-xl font-semibold tracking-tight">写邮件</h1>
            <p class="text-xs text-muted-foreground">新建、回复、草稿和发送记录</p>
          </div>
        </div>
        <div class="flex flex-wrap gap-2">
          <Button as="a" href="/templates" variant="outline" class="h-9 rounded-xl">模板与签名</Button>
          <Button as="a" :href="selectedAccountId ? `/settings?accountId=${selectedAccountId}` : '/settings'" variant="outline" class="h-9 rounded-xl">
            邮箱设置
          </Button>
        </div>
      </header>

      <div v-if="operationNotice" class="rounded-xl border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-700 dark:text-indigo-300">
        {{ operationNotice }}
      </div>

      <div class="grid gap-4 xl:grid-cols-[1fr_360px]">
        <ComposeForm
          v-model:compose-account-id="composeAccountId"
          v-model:compose="compose"
          :accounts="accounts"
          :compose-account="composeAccount"
          :contacts="contacts"
          :signatures="signatures"
          :templates="templates"
          :is-saving-draft="isSavingDraft"
          :is-sending="isSending"
          @clear="clearCompose"
          @save-draft="saveDraft"
          @send="sendMessage"
          @add-recipient="addRecipient"
          @insert-signature="insertSignature"
          @insert-template="insertTemplate"
          @add-attachments="addAttachments"
          @remove-attachment="removeAttachment"
          @replace-attachment="replaceAttachment"
          @retry-attachment="retryAttachment"
        />

        <aside class="grid gap-4">
          <DraftList
            :draft-messages="draftMessages"
            :deleting-draft-id="deletingDraftId"
            @load="loadDraft"
            @delete="deleteDraft"
          />

          <SentList
            :sent-messages="sentMessages"
            :retrying-sent-message-id="retryingSentMessageId"
            @retry="retrySentMessage"
            @edit="editSentMessage"
          />
        </aside>
      </div>
    </div>
  </div>
</template>
