<script setup lang="ts">
import { AlertCircle, ArrowLeft, CheckCircle2, Clock, Loader2 } from 'lucide-vue-next'

const {
  accounts,
  composeAccount,
  composeAccountId,
  selectedAccountId,
  operationNotice,
  isSending,
  isSavingDraft,
  draftSaveStatus,
  draftSaveLabel,
  deletingDraftId,
  retryingSentMessageId,
  sentFilters,
  compose,
  sentMessages,
  draftMessages,
  recoveryConflict,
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
  resolveRecoveryConflict,
  addAttachments,
  removeAttachment,
  replaceAttachment,
  retryAttachment,
  addRecipient,
  insertSignature,
  insertTemplate,
} = useCompose()

function draftStatusClass(status: string) {
  if (status === 'saved') return 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
  if (status === 'error') return 'border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300'
  if (status === 'saving') return 'border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300'
  if (status === 'blocked') return 'border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300'
  return 'border-border bg-background/70 text-muted-foreground'
}
</script>

<template>
  <div class="min-h-screen bg-slate-50 text-foreground transition-colors duration-300 dark:bg-[#080808]">
    <div class="mx-auto flex min-h-screen w-full max-w-[1400px] flex-col gap-4 p-4 sm:p-6 lg:p-8">
      <header class="glass bento-card flex items-center justify-between gap-3 p-4">
        <div class="flex items-center gap-3">
          <Button as-child variant="ghost" size="icon" class="h-9 w-9 rounded-xl">
            <RouterLink :to="{ name: 'mailbox' }" aria-label="返回邮件">
              <ArrowLeft class="h-4 w-4" />
            </RouterLink>
          </Button>
          <div>
            <h1 class="text-xl font-semibold tracking-tight">写邮件</h1>
            <p class="text-xs text-muted-foreground">新建、回复、草稿和发送记录</p>
          </div>
        </div>
        <div class="flex flex-wrap gap-2">
          <Button as-child variant="outline" class="h-9 rounded-xl">
            <RouterLink :to="{ name: 'templates' }">模板与签名</RouterLink>
          </Button>
          <Button as-child variant="outline" class="h-9 rounded-xl">
            <RouterLink :to="{ name: 'settings', query: selectedAccountId ? { accountId: selectedAccountId } : {} }">
              邮箱设置
            </RouterLink>
          </Button>
        </div>
      </header>

      <div v-if="operationNotice" class="rounded-xl border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-700 dark:text-indigo-300">
        {{ operationNotice }}
      </div>

      <div v-if="recoveryConflict" class="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-amber-900 dark:text-amber-200">
        <div class="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div class="min-w-0">
            <div class="flex items-center gap-2 text-sm font-medium">
              <AlertCircle class="h-4 w-4 shrink-0" />
              <span>发现本地恢复内容与服务端草稿不一致</span>
            </div>
            <div class="mt-2 grid gap-1.5 text-xs text-amber-900/80 dark:text-amber-100/80">
              <div class="min-w-0 truncate">
                本地版本 · {{ recoveryConflict.localSavedAtLabel }} · {{ recoveryConflict.localSubject }} · {{ recoveryConflict.localTo }} · {{ recoveryConflict.localAttachmentCount }} 个附件
              </div>
              <div class="min-w-0 truncate">
                服务端草稿 · {{ recoveryConflict.serverUpdatedAtLabel }} · {{ recoveryConflict.serverSubject }} · {{ recoveryConflict.serverTo }} · {{ recoveryConflict.serverAttachmentCount }} 个附件
              </div>
            </div>
          </div>
          <div class="flex shrink-0 flex-wrap gap-2">
            <Button class="h-8 rounded-lg bg-amber-900 px-3 text-xs text-white hover:bg-amber-800 dark:bg-amber-200 dark:text-amber-950 dark:hover:bg-amber-100" @click="resolveRecoveryConflict('local')">
              恢复本地版本
            </Button>
            <Button variant="outline" class="h-8 rounded-lg border-amber-500/30 bg-background/70 px-3 text-xs" @click="resolveRecoveryConflict('server')">
              使用服务端草稿
            </Button>
            <Button variant="ghost" class="h-8 rounded-lg px-3 text-xs text-amber-900 hover:bg-amber-500/15 dark:text-amber-100" @click="resolveRecoveryConflict('discard')">
              丢弃本地版本
            </Button>
          </div>
        </div>
      </div>

      <div
        v-if="draftSaveStatus !== 'idle'"
        class="inline-flex w-fit max-w-full items-center gap-2 rounded-xl border px-3 py-2 text-xs"
        :class="draftStatusClass(draftSaveStatus)"
      >
        <Loader2 v-if="draftSaveStatus === 'saving'" class="h-3.5 w-3.5 shrink-0 animate-spin" />
        <CheckCircle2 v-else-if="draftSaveStatus === 'saved'" class="h-3.5 w-3.5 shrink-0" />
        <AlertCircle v-else-if="draftSaveStatus === 'error' || draftSaveStatus === 'blocked'" class="h-3.5 w-3.5 shrink-0" />
        <Clock v-else class="h-3.5 w-3.5 shrink-0" />
        <span class="truncate">{{ draftSaveLabel }}</span>
      </div>

      <div class="grid min-w-0 gap-4 xl:grid-cols-[1fr_360px]">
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

        <aside class="grid min-w-0 gap-4">
          <DraftList
            :draft-messages="draftMessages"
            :deleting-draft-id="deletingDraftId"
            @load="loadDraft"
            @delete="deleteDraft"
          />

          <SentList
            :sent-messages="sentMessages"
            :retrying-sent-message-id="retryingSentMessageId"
            v-model:filters="sentFilters"
            @retry="retrySentMessage"
            @edit="editSentMessage"
          />
        </aside>
      </div>
    </div>
  </div>
</template>
