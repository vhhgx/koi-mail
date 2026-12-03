<script setup lang="ts">
import { useDark, useToggle } from '@vueuse/core'
import { defineAsyncComponent } from 'vue'
import type { AiDigestRequest } from '~/components/mail/AiDigestModal.vue'

const LazySettingsPanel = defineAsyncComponent(() => import('~/components/settings/SettingsPanel.vue'))
const router = useRouter()

const mobilePane = ref<'list' | 'detail'>('list')
const mobileDrawerOpen = ref(false)
const sidebarCollapsed = ref(false)
const showSettingsModal = ref(false)
const showAiDigestModal = ref(false)
const aiDigestRequest = ref<AiDigestRequest | null>(null)
const toastMessage = ref('')
let toastTimer: number | null = null

const mailListRef = ref<{ focusSearch?: () => void } | null>(null)
const mailDetailRef = ref<{ focusReply?: () => void } | null>(null)

const isDark = useDark()
const toggleDark = useToggle(isDark)

const {
  searchInput,
  advancedFilters,
  agentQueueFilters,
  mailboxView,
  groupBySender,
  selectedSenderAddress,
  senderGroups,
  senderGroupsPending,
  selectedAccountId,
  selectedEmailId,
  selectedBatchEmailIds,
  selectedFolder,
  isSyncing,
  accountsPending,
  emailsPending,
  detailPending,
  isRefreshingBootCache,
  accounts,
  selectedAccount,
  dedicatedAgentAccounts,
  selectedEmail,
  selectedTicketHistory,
  folders,
  emailBodyHtml,
  selectedEmailHasRemoteImages,
  selectedEmailLoadsRemoteImages,
  totalUnread,
  starredCount,
  viewTitle,
  visibleEmails,
  selectEmail,
  toggleBatchEmail,
  clearBatchSelection,
  runBatchOperation,
  runBatchTicketOperation,
  runEmailOperation,
  assignSelectedToAgentMailbox,
  markUnread,
  toggleFlag,
  archiveEmail,
  updateSelectedEmail,
  updateSelectedTicket,
  syncAllMailboxes,
  openComposeDialog,
  replyToSelectedEmail,
  loadRemoteImagesForSelectedEmail,
  alwaysLoadRemoteImagesForSelectedEmail,
  resetAdvancedFilters,
} = useMailbox()

function showToast(message: string) {
  toastMessage.value = message
  if (toastTimer) window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toastMessage.value = ''
  }, 2200)
}

function toggleSidebar() {
  sidebarCollapsed.value = !sidebarCollapsed.value
  try {
    localStorage.setItem('lumina:sidebar-collapsed', sidebarCollapsed.value ? '1' : '0')
  } catch {}
}

type HistoryOverlayLayer = 'detail' | 'settings'

function pushOverlayHistory(layer: HistoryOverlayLayer) {
  if (typeof window === 'undefined') return
  const currentState = (window.history.state && typeof window.history.state === 'object')
    ? window.history.state as Record<string, unknown>
    : {}
  if (currentState.luminaLayer === layer) return
  window.history.pushState({ ...currentState, luminaLayer: layer }, '')
}

function closeOverlayWithHistory(layer: HistoryOverlayLayer, applyClose: () => void) {
  if (typeof window !== 'undefined' && window.history.state?.luminaLayer === layer) {
    window.history.back()
    return
  }
  applyClose()
}

function handlePopstate() {
  if (showSettingsModal.value) {
    showSettingsModal.value = false
    return
  }
  if (mobileDrawerOpen.value) {
    mobileDrawerOpen.value = false
    return
  }
  if (mobilePane.value === 'detail') {
    mobilePane.value = 'list'
  }
}

function openSettings() {
  mobileDrawerOpen.value = false
  if (!showSettingsModal.value) {
    showSettingsModal.value = true
    pushOverlayHistory('settings')
  }
}

function closeSettings() {
  closeOverlayWithHistory('settings', () => {
    showSettingsModal.value = false
  })
}

function openMobileDrawer() {
  mobileDrawerOpen.value = true
}

function closeMobileDrawer() {
  mobileDrawerOpen.value = false
}

function handleSidebarSelectView() {
  mobileDrawerOpen.value = false
  mobilePane.value = 'list'
}

async function openEmail(email: Parameters<typeof selectEmail>[0]) {
  if (mobilePane.value !== 'detail') {
    mobilePane.value = 'detail'
    pushOverlayHistory('detail')
  }
  await selectEmail(email)
}

function backToList() {
  closeOverlayWithHistory('detail', () => {
    mobilePane.value = 'list'
  })
}

function openAiReview() {
  aiDigestRequest.value = {
    mode: 'review',
    accountId: mailboxView.value === 'history' ? selectedAccountId.value : null,
    range: 'week',
  }
  showAiDigestModal.value = true
}

function openAiDigestSelection() {
  const ids = [...selectedBatchEmailIds.value]
  if (!ids.length) return
  aiDigestRequest.value = {
    mode: 'selection',
    emailIds: ids,
    title: `多封邮件要点整理（${ids.length} 封）`,
  }
  showAiDigestModal.value = true
}

function openAiDigestSender(payload: { fromAddress: string; fromName: string | null }) {
  aiDigestRequest.value = {
    mode: 'sender',
    fromExact: payload.fromAddress,
    accountId: mailboxView.value === 'history' ? selectedAccountId.value : null,
    title: `与 ${payload.fromName || payload.fromAddress} 的往来整理`,
  }
  showAiDigestModal.value = true
}

function draftFromAiMarkdown(payload: { subject: string; bodyText: string }) {
  try {
    sessionStorage.setItem('lumina-ai-draft', JSON.stringify(payload))
  } catch {}
  void router.push({
    name: 'compose',
    query: {
      ...(selectedAccountId.value ? { accountId: selectedAccountId.value } : {}),
      aiDraft: '1',
    },
  })
}

function stepEmail(delta: number) {
  const list = visibleEmails.value
  if (!list.length) return
  const index = list.findIndex((item) => item.id === selectedEmailId.value)
  const nextIndex = index === -1 ? 0 : Math.max(0, Math.min(list.length - 1, index + delta))
  const target = list[nextIndex]
  if (target) {
    void openEmail(target)
  }
}

async function handleQuickReply(bodyText: string): Promise<boolean> {
  const email = selectedEmail.value
  if (!email || !bodyText.trim()) return false
  const accountId = email.accountId || selectedAccount.value?.id
  if (!accountId) {
    showToast('未找到可用的发件邮箱')
    return false
  }
  const subject = /^re:/i.test(email.subject || '') ? email.subject : `Re: ${email.subject || '(无主题)'}`
  try {
    await $fetch('/api/send', {
      method: 'POST',
      body: {
        accountId,
        to: email.fromAddress,
        subject,
        bodyText: bodyText.trim(),
        inReplyTo: email.messageId || undefined,
      },
    })
    showToast('回复已发送')
    return true
  } catch (error) {
    showToast(getErrorMessage(error) || '回复发送失败')
    return false
  }
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    if (showSettingsModal.value) {
      closeSettings()
      return
    }
    if (mobileDrawerOpen.value) {
      closeMobileDrawer()
      return
    }
    return
  }

  if ((event.metaKey || event.ctrlKey) && event.key === ',') {
    event.preventDefault()
    if (showSettingsModal.value) closeSettings()
    else openSettings()
    return
  }

  if (showSettingsModal.value) return

  const target = event.target as HTMLElement | null
  const tag = target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
    return
  }

  if (event.key === '[') {
    event.preventDefault()
    toggleSidebar()
  } else if (event.key === 'j' || event.key === 'J') {
    stepEmail(1)
  } else if (event.key === 'k' || event.key === 'K') {
    stepEmail(-1)
  } else if (event.key === 'c' || event.key === 'C') {
    event.preventDefault()
    openComposeDialog()
  } else if (event.key === 'r' || event.key === 'R') {
    event.preventDefault()
    mailDetailRef.value?.focusReply?.()
  } else if (event.key === 's' || event.key === 'S') {
    void toggleFlag()
  } else if (event.key === 'u' || event.key === 'U') {
    void markUnread()
  } else if (event.key === 'e' || event.key === 'E') {
    void archiveEmail()
  } else if (event.key === '/') {
    event.preventDefault()
    mailListRef.value?.focusSearch?.()
  }
}

onMounted(() => {
  try {
    sidebarCollapsed.value = localStorage.getItem('lumina:sidebar-collapsed') === '1'
  } catch {}
  window.addEventListener('keydown', handleKeydown)
  window.addEventListener('popstate', handlePopstate)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('popstate', handlePopstate)
  if (toastTimer) window.clearTimeout(toastTimer)
})
</script>

<template>
  <div class="lumina-canvas relative flex h-dvh w-full overflow-x-auto overflow-y-hidden text-foreground lg:py-2.5 lg:pr-2.5">
    <!-- Mobile Drawer Backdrop -->
    <div
      v-if="mobileDrawerOpen"
      class="fixed inset-0 z-40 bg-black/30 backdrop-blur-[4px] transition-opacity lg:hidden"
      @click="closeMobileDrawer"
    />

    <!-- 1. Collapsible Desktop Sidebar / Mobile Slide-Over Drawer -->
    <MailSidebar
      v-model:selected-account-id="selectedAccountId"
      v-model:mailbox-view="mailboxView"
      :accounts="accounts"
      :selected-account="selectedAccount"
      :total-unread="totalUnread"
      :starred-count="starredCount"
      :is-syncing="isSyncing"
      :is-dark="isDark"
      :collapsed="sidebarCollapsed"
      :mobile-open="mobileDrawerOpen"
      @sync-all="syncAllMailboxes"
      @compose="openComposeDialog"
      @toggle-dark="toggleDark"
      @toggle-collapse="toggleSidebar"
      @open-settings="openSettings"
      @close-navigation="closeMobileDrawer"
      @select-view="handleSidebarSelectView"
      @open-ai-review="openAiReview"
    />

    <!-- 2. Middle Email Stream + 3. Editorial Reading Sheet -->
    <div class="relative flex min-w-0 flex-1 overflow-hidden lg:gap-2.5">
      <div :class="mobilePane === 'list' ? 'flex min-w-0 flex-1 lg:flex-none' : 'hidden lg:flex'">
        <MailList
          ref="mailListRef"
          v-model:selected-folder="selectedFolder"
          v-model:search-input="searchInput"
          v-model:advanced-filters="advancedFilters"
          v-model:agent-queue-filters="agentQueueFilters"
          :accounts="accounts"
          :view-title="viewTitle"
          :mailbox-view="mailboxView"
          :folders="folders"
          :dedicated-agent-accounts="dedicatedAgentAccounts"
          :visible-emails="visibleEmails"
          :selected-email-id="selectedEmailId"
          :selected-batch-email-ids="selectedBatchEmailIds"
          :accounts-pending="accountsPending"
          :emails-pending="emailsPending"
          :is-refreshing-boot-cache="isRefreshingBootCache"
          :sidebar-collapsed="sidebarCollapsed"
          :group-by-sender="groupBySender"
          :selected-sender-address="selectedSenderAddress"
          :sender-groups="senderGroups"
          :sender-groups-pending="senderGroupsPending"
          @select-email="openEmail"
          @toggle-batch-email="toggleBatchEmail"
          @clear-batch-selection="clearBatchSelection"
          @batch-operation="runBatchOperation"
          @batch-ticket-operation="runBatchTicketOperation"
          @assign-to-agent-mailbox="assignSelectedToAgentMailbox"
          @email-operation="runEmailOperation"
          @reset-filters="resetAdvancedFilters"
          @open-navigation="openMobileDrawer"
          @expand-sidebar="toggleSidebar"
          @compose="openComposeDialog"
          @toggle-group-by-sender="groupBySender = !groupBySender"
          @select-sender="selectedSenderAddress = $event"
          @ai-digest-selection="openAiDigestSelection"
          @ai-digest-sender="openAiDigestSender"
        />
      </div>

      <div :class="mobilePane === 'detail' ? 'flex min-w-0 flex-1' : 'hidden lg:flex lg:min-w-[480px] lg:flex-1'">
        <MailDetail
          ref="mailDetailRef"
          :selected-email="selectedEmail"
          :ticket-history="selectedTicketHistory"
          :selected-account="selectedAccount"
          :detail-pending="detailPending"
          :email-body-html="emailBodyHtml"
          :has-remote-images="selectedEmailHasRemoteImages"
          :loads-remote-images="selectedEmailLoadsRemoteImages"
          :on-quick-reply="handleQuickReply"
          @toggle-flag="toggleFlag"
          @mark-unread="markUnread"
          @reply="replyToSelectedEmail"
          @archive="archiveEmail"
          @delete="updateSelectedEmail({ isDeleted: true })"
          @load-remote-images="loadRemoteImagesForSelectedEmail"
          @always-load-remote-images="alwaysLoadRemoteImagesForSelectedEmail"
          @select-related-email="selectEmail"
          @update-ticket="updateSelectedTicket"
          @back-to-list="backToList"
          @step-prev="stepEmail(-1)"
          @step-next="stepEmail(1)"
        />
      </div>
    </div>

    <!-- 4. Floating Crafted Preferences Modal -->
    <div
      v-if="showSettingsModal"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-0 backdrop-blur-[8px] lg:p-6"
      @click.self="closeSettings"
    >
      <div class="h-dvh w-full overflow-hidden bg-[var(--lumina-sheet)] lg:h-[660px] lg:max-h-[calc(100dvh-48px)] lg:w-[960px] lg:max-w-full lg:rounded-[18px] lg:shadow-[var(--lumina-shadow-modal)]">
        <LazySettingsPanel
          embedded
          :initial-account-id="selectedAccountId"
          @close="closeSettings"
        />
      </div>
    </div>

    <!-- 5. AI Multi-Email Digest & Work Review Modal -->
    <AiDigestModal
      :open="showAiDigestModal"
      :request="aiDigestRequest"
      @close="showAiDigestModal = false"
      @draft-from-markdown="draftFromAiMarkdown"
    />

    <!-- Subtle Floating Toast -->
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="translate-y-2 opacity-0"
      enter-to-class="translate-y-0 opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="translate-y-0 opacity-100"
      leave-to-class="translate-y-2 opacity-0"
    >
      <div
        v-if="toastMessage"
        class="fixed bottom-6 left-1/2 z-[120] -translate-x-1/2 rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground shadow-lg"
      >
        {{ toastMessage }}
      </div>
    </Transition>
  </div>
</template>
