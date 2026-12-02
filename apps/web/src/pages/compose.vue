<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { AlertCircle, ArrowLeft, CheckCircle2, Clock, Loader2, PanelRight, X } from 'lucide-vue-next'

const LazySettingsPanel = defineAsyncComponent(() => import('~/components/settings/SettingsPanel.vue'))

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
  refreshSignatures,
  refreshTemplates,
} = useCompose()

const sideTab = ref<'drafts' | 'sent'>('drafts')
const showDesktopSidePane = ref(true)
const showMobileSidePane = ref(false)
const showSettingsModal = ref(false)
const settingsInitialSection = ref<'accounts' | 'templates'>('accounts')
const toastVisible = ref(false)
let toastTimer: ReturnType<typeof setTimeout> | null = null

function openSettingsModal(section: 'accounts' | 'templates') {
  settingsInitialSection.value = section
  showSettingsModal.value = true
}

function closeSettingsModal() {
  showSettingsModal.value = false
  void Promise.all([refreshTemplates(), refreshSignatures()])
}

watch(operationNotice, (next) => {
  if (toastTimer) {
    clearTimeout(toastTimer)
    toastTimer = null
  }
  if (!next) {
    toastVisible.value = false
    return
  }
  toastVisible.value = true
  toastTimer = setTimeout(() => {
    toastVisible.value = false
    toastTimer = null
  }, 3200)
})

onBeforeUnmount(() => {
  if (toastTimer) {
    clearTimeout(toastTimer)
  }
})

function dismissToast() {
  toastVisible.value = false
  if (toastTimer) {
    clearTimeout(toastTimer)
    toastTimer = null
  }
}

function toggleSidePane() {
  if (typeof window !== 'undefined' && window.matchMedia('(min-width: 1280px)').matches) {
    showDesktopSidePane.value = !showDesktopSidePane.value
  } else {
    showMobileSidePane.value = !showMobileSidePane.value
  }
}

function handleLoadDraft(message: Parameters<typeof loadDraft>[0]) {
  loadDraft(message)
  showMobileSidePane.value = false
}

function handleEditSentMessage(message: Parameters<typeof editSentMessage>[0]) {
  editSentMessage(message)
  showMobileSidePane.value = false
}

function draftStatusClass(status: string) {
  if (status === 'saved') return 'text-emerald-700 dark:text-emerald-300'
  if (status === 'error') return 'text-red-600 dark:text-red-400'
  if (status === 'saving') return 'text-blue-600 dark:text-blue-400'
  if (status === 'blocked') return 'text-amber-700 dark:text-amber-300'
  return 'text-muted-foreground'
}
</script>

<template>
  <div class="lumina-canvas flex h-dvh flex-col overflow-hidden text-foreground">
    <!-- Minimalist Top Navigation Bar -->
    <header class="sticky top-0 z-20 flex h-[54px] shrink-0 items-center justify-between gap-3 border-b border-border/60 bg-[var(--lumina-canvas-elevated)]/90 px-4 backdrop-blur-md lg:px-6">
      <div class="flex min-w-0 items-center gap-3">
        <RouterLink
          :to="{ name: 'mailbox' }"
          class="inline-flex h-8 items-center gap-1.5 rounded-[9px] px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]"
          aria-label="返回邮件"
        >
          <ArrowLeft class="size-4" />
          <span class="hidden sm:inline">返回收件箱</span>
        </RouterLink>
        <span class="h-4 w-px bg-border" />
        <h1 class="truncate text-[14.5px] font-semibold tracking-tight text-foreground">写邮件</h1>
        <div
          v-if="draftSaveStatus !== 'idle'"
          class="hidden items-center gap-1.5 text-xs sm:inline-flex"
          :class="draftStatusClass(draftSaveStatus)"
        >
          <Loader2 v-if="draftSaveStatus === 'saving'" class="size-3 animate-spin" />
          <CheckCircle2 v-else-if="draftSaveStatus === 'saved'" class="size-3" />
          <AlertCircle v-else-if="draftSaveStatus === 'error' || draftSaveStatus === 'blocked'" class="size-3" />
          <Clock v-else class="size-3" />
          <span class="truncate">{{ draftSaveLabel }}</span>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          class="hidden h-8 items-center rounded-[9px] px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06] sm:inline-flex"
          @click="openSettingsModal('templates')"
        >
          模板与签名
        </button>
        <button
          type="button"
          class="hidden h-8 items-center rounded-[9px] px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06] sm:inline-flex"
          @click="openSettingsModal('accounts')"
        >
          偏好设置
        </button>
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border/70 bg-[var(--lumina-sheet)] px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          :class="(showDesktopSidePane || showMobileSidePane) ? 'text-foreground' : ''"
          @click="toggleSidePane"
        >
          <PanelRight class="size-3.5" />
          <span class="hidden sm:inline">草稿与记录</span>
        </button>
      </div>
    </header>

    <!-- Floating Centered Toast Notification -->
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="-translate-y-2 opacity-0"
      enter-to-class="translate-y-0 opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="translate-y-0 opacity-100"
      leave-to-class="-translate-y-2 opacity-0"
    >
      <div
        v-if="toastVisible && operationNotice"
        role="status"
        aria-live="polite"
        class="fixed left-1/2 top-16 z-50 flex max-w-[min(90vw,420px)] -translate-x-1/2 items-center gap-2.5 rounded-full border border-border/80 bg-zinc-900/95 px-4 py-2 text-xs text-zinc-50 shadow-lg backdrop-blur-md dark:bg-zinc-100/95 dark:text-zinc-950"
      >
        <span class="min-w-0 flex-1 truncate leading-relaxed">{{ operationNotice }}</span>
        <button
          type="button"
          class="shrink-0 rounded-full p-0.5 opacity-70 transition-opacity hover:opacity-100"
          aria-label="关闭提示"
          @click="dismissToast"
        >
          <X class="size-3.5" />
        </button>
      </div>
    </Transition>

    <!-- Main Workspace -->
    <div class="mx-auto flex min-h-0 w-full max-w-[1320px] flex-1 flex-col gap-3 overflow-hidden p-3 sm:p-5">
      <div v-if="recoveryConflict" class="shrink-0 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5 text-amber-900 dark:text-amber-200">
        <div class="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div class="min-w-0">
            <div class="flex items-center gap-2 text-xs font-semibold">
              <AlertCircle class="size-4 shrink-0" />
              <span>发现本地恢复内容与服务端草稿不一致</span>
            </div>
            <div class="mt-1.5 grid gap-1 text-xs opacity-85">
              <div class="truncate">
                本地版本 · {{ recoveryConflict.localSavedAtLabel }} · {{ recoveryConflict.localSubject }} · {{ recoveryConflict.localTo }} · {{ recoveryConflict.localAttachmentCount }} 个附件
              </div>
              <div class="truncate">
                服务端草稿 · {{ recoveryConflict.serverUpdatedAtLabel }} · {{ recoveryConflict.serverSubject }} · {{ recoveryConflict.serverTo }} · {{ recoveryConflict.serverAttachmentCount }} 个附件
              </div>
            </div>
          </div>
          <div class="flex shrink-0 flex-wrap gap-2">
            <button type="button" class="h-8 rounded-[9px] bg-amber-900 px-3 text-xs font-medium text-white hover:bg-amber-800 dark:bg-amber-200 dark:text-amber-950" @click="resolveRecoveryConflict('local')">
              恢复本地版本
            </button>
            <button type="button" class="h-8 rounded-[9px] border border-amber-500/30 bg-[var(--lumina-sheet)] px-3 text-xs" @click="resolveRecoveryConflict('server')">
              使用服务端草稿
            </button>
            <button type="button" class="h-8 rounded-[9px] px-2.5 text-xs hover:bg-amber-500/15" @click="resolveRecoveryConflict('discard')">
              丢弃本地
            </button>
          </div>
        </div>
      </div>

      <div class="grid min-h-0 min-w-0 flex-1 gap-4 overflow-hidden" :class="showDesktopSidePane ? 'xl:grid-cols-[minmax(0,1fr)_348px]' : 'mx-auto w-full max-w-[860px]'">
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

        <!-- Desktop Inline Right Sidebar for Drafts & Sent (xl+) -->
        <aside v-if="showDesktopSidePane" class="lumina-stream hidden min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl xl:flex xl:h-full">
          <div class="flex shrink-0 items-end gap-5 border-b border-border/70 px-4 pt-3">
            <button
              type="button"
              class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
              :class="sideTab === 'drafts' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
              @click="sideTab = 'drafts'"
            >
              草稿
              <span class="ml-1 tabular-nums text-muted-foreground">{{ draftMessages.length }}</span>
            </button>
            <button
              type="button"
              class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
              :class="sideTab === 'sent' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
              @click="sideTab = 'sent'"
            >
              已发送
              <span class="ml-1 tabular-nums text-muted-foreground">{{ sentMessages.length }}</span>
            </button>
          </div>

          <div class="min-h-0 flex-1 overflow-y-auto p-3">
            <DraftList
              v-if="sideTab === 'drafts'"
              :draft-messages="draftMessages"
              :deleting-draft-id="deletingDraftId"
              @load="loadDraft"
              @delete="deleteDraft"
            />

            <SentList
              v-else
              :sent-messages="sentMessages"
              :retrying-sent-message-id="retryingSentMessageId"
              v-model:filters="sentFilters"
              @retry="retrySentMessage"
              @edit="editSentMessage"
            />
          </div>
        </aside>
      </div>
    </div>

    <!-- Narrow Screen Slide-Over Drawer for Drafts & Sent (< xl) -->
    <div v-if="showMobileSidePane" class="fixed inset-0 z-40 flex justify-end xl:hidden">
      <div class="fixed inset-0 bg-black/30 backdrop-blur-[1px]" @click="showMobileSidePane = false" />
      <aside class="lumina-stream relative z-10 flex h-full w-[348px] max-w-[90vw] flex-col overflow-hidden border-l border-border/70 shadow-2xl">
        <div class="flex shrink-0 items-end justify-between border-b border-border/70 px-4 pt-3">
          <div class="flex items-end gap-5">
            <button
              type="button"
              class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
              :class="sideTab === 'drafts' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
              @click="sideTab = 'drafts'"
            >
              草稿
              <span class="ml-1 tabular-nums text-muted-foreground">{{ draftMessages.length }}</span>
            </button>
            <button
              type="button"
              class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
              :class="sideTab === 'sent' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
              @click="sideTab = 'sent'"
            >
              已发送
              <span class="ml-1 tabular-nums text-muted-foreground">{{ sentMessages.length }}</span>
            </button>
          </div>
          <button
            type="button"
            class="mb-2 inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
            aria-label="关闭草稿与记录"
            @click="showMobileSidePane = false"
          >
            <X class="size-4" />
          </button>
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto p-3">
          <DraftList
            v-if="sideTab === 'drafts'"
            :draft-messages="draftMessages"
            :deleting-draft-id="deletingDraftId"
            @load="handleLoadDraft"
            @delete="deleteDraft"
          />

          <SentList
            v-else
            :sent-messages="sentMessages"
            :retrying-sent-message-id="retryingSentMessageId"
            v-model:filters="sentFilters"
            @retry="retrySentMessage"
            @edit="handleEditSentMessage"
          />
        </div>
      </aside>
    </div>

    <!-- Floating Crafted Preferences Modal (unified with mailbox page) -->
    <div
      v-if="showSettingsModal"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-0 backdrop-blur-[8px] lg:p-6"
      @click.self="closeSettingsModal"
    >
      <div class="h-dvh w-full overflow-hidden bg-[var(--lumina-sheet)] lg:h-[660px] lg:max-h-[calc(100dvh-48px)] lg:w-[960px] lg:max-w-full lg:rounded-[18px] lg:shadow-[var(--lumina-shadow-modal)]">
        <LazySettingsPanel
          embedded
          :initial-account-id="composeAccountId ?? selectedAccountId"
          :initial-section="settingsInitialSection"
          @close="closeSettingsModal"
        />
      </div>
    </div>
  </div>
</template>
