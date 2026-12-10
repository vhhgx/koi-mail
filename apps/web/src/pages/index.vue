<script setup lang="ts">
import { useDark, useToggle } from '@vueuse/core'
import { defineAsyncComponent, h } from 'vue'
import type { AiDigestRequest } from '~/components/mail/AiDigestModal.vue'
import { confirmDialog } from '~/composables/useConfirmDialog'
import { showToast } from '~/composables/useToast'

const loadSettingsPanel = () => import('~/components/settings/SettingsPanel.vue')
const LazySettingsPanel = defineAsyncComponent({
  loader: loadSettingsPanel,
  delay: 0,
  timeout: 15_000,
  loadingComponent: {
    render() {
      return h('div', { class: 'flex h-full items-center justify-center text-xs text-muted-foreground' }, '正在打开偏好设置...')
    },
  },
  errorComponent: {
    render() {
      return h('div', { class: 'flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-xs text-muted-foreground' }, [
        h('div', '加载偏好设置失败，请关闭后重试或刷新页面'),
      ])
    },
  },
})
const router = useRouter()

const mobilePane = ref<'list' | 'detail'>('list')
const mobileDrawerOpen = ref(false)
const sidebarCollapsed = ref(false)
const route = useRoute()
const showSettingsModal = ref(false)
const activeWorkspace = ref<'mail' | 'today' | 'attachments' | 'contacts'>(
  route.query.label || route.query.emailId || (route.query.view && route.query.view !== 'new')
    ? 'mail'
    : 'today',
)
const settingsInitialAccountId = ref<string | null>(null)
const settingsInitialAccountView = ref<'list' | 'detail' | 'connect' | null>(null)
const settingsInitialAccountTab = ref<'config' | 'sync' | 'diagnostics' | null>(null)
const showAiDigestModal = ref(false)
const aiDigestRequest = ref<AiDigestRequest | null>(null)

const mailListRef = ref<{
  focusSearch?: () => void
  getScrollTop?: () => number
  setScrollTop?: (top: number) => void
} | null>(null)
const mailDetailRef = ref<{ focusReply?: () => void } | null>(null)
let savedListScrollTop = 0

const isDark = useDark()
const toggleDark = useToggle(isDark)

const {
  searchInput,
  advancedFilters,
  agentQueueFilters,
  mailboxView,
  selectedLabel,
  userLabels,
  selectLabel,
  createUserLabel,
  deleteUserLabel,
  toggleSelectedEmailLabel,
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
  hasMoreEmails,
  isLoadingMoreEmails,
  isMarkingAllRead,
  loadMoreEmails,
  markAllRead,
  refreshMailboxState,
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
  const currentFullPath = `${window.location.pathname}${window.location.search}${window.location.hash}`
  window.history.pushState(
    { ...currentState, current: currentFullPath, luminaLayer: layer },
    '',
    currentFullPath,
  )
}

function restoreListScrollPosition() {
  const targetTop = savedListScrollTop
  if (targetTop <= 0) return
  nextTick(() => {
    requestAnimationFrame(() => {
      mailListRef.value?.setScrollTop?.(targetTop)
    })
  })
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
    restoreListScrollPosition()
  }
}

function openSettings() {
  mobileDrawerOpen.value = false
  settingsInitialAccountId.value = selectedAccountId.value
  settingsInitialAccountView.value = null
  settingsInitialAccountTab.value = null
  if (!showSettingsModal.value) {
    showSettingsModal.value = true
    pushOverlayHistory('settings')
  }
}

function openAddAccountModal() {
  mobileDrawerOpen.value = false
  settingsInitialAccountId.value = selectedAccountId.value
  settingsInitialAccountView.value = 'connect'
  settingsInitialAccountTab.value = null
  if (!showSettingsModal.value) {
    showSettingsModal.value = true
    pushOverlayHistory('settings')
  }
}

function openAccountDiagnostics(accountId: string) {
  mobileDrawerOpen.value = false
  settingsInitialAccountId.value = accountId
  settingsInitialAccountView.value = 'detail'
  settingsInitialAccountTab.value = 'diagnostics'
  if (!showSettingsModal.value) {
    showSettingsModal.value = true
    pushOverlayHistory('settings')
  }
}

async function handleMarkAllRead() {
  const scopeLabel = mailboxView.value === 'history'
    ? (selectedAccount.value?.alias?.trim() || selectedAccount.value?.email || '当前邮箱')
    : mailboxView.value === 'new'
      ? '新邮件'
      : mailboxView.value === 'starred'
        ? '星标邮件'
        : mailboxView.value === 'archive'
          ? '归档邮件'
          : '全部邮箱'
  const confirmed = await confirmDialog({
    title: '全部标为已读',
    description: `确定将「${scopeLabel}」中的未读邮件全部标为已读，并同步回邮箱服务器吗？`,
    confirmText: '确认全部已读',
    cancelText: '取消',
  })
  if (!confirmed) {
    return
  }
  const msg = await markAllRead()
  if (msg) showToast(msg)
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
  activeWorkspace.value = 'mail'
  selectLabel(null)
  mobileDrawerOpen.value = false
  mobilePane.value = 'list'
}

function handleSelectLabel(name: string) {
  activeWorkspace.value = 'mail'
  selectLabel(name)
  mobileDrawerOpen.value = false
  mobilePane.value = 'list'
}

async function handleCreateLabel(payload: { name: string; color?: string }) {
  try {
    await createUserLabel(payload)
    showToast(`已创建标签「${payload.name.trim()}」`, { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error) || '创建标签失败', { type: 'error' })
  }
}

async function handleDeleteLabel(name: string) {
  const confirmed = await confirmDialog({
    title: '删除标签',
    description: `确定删除标签「${name}」吗？相关邮件将移除该标签，不会删除邮件本身。`,
    confirmText: '确认删除',
    cancelText: '取消',
    variant: 'destructive',
  })
  if (!confirmed) return
  try {
    await deleteUserLabel(name)
    showToast(`已删除标签「${name}」`, { type: 'success' })
  } catch (error) {
    showToast(getErrorMessage(error) || '删除标签失败', { type: 'error' })
  }
}

async function handleToggleEmailLabel(name: string) {
  try {
    await toggleSelectedEmailLabel(name)
  } catch (error) {
    showToast(getErrorMessage(error) || '更新标签失败', { type: 'error' })
  }
}

function openTodayCenter() {
  activeWorkspace.value = 'today'
  mobileDrawerOpen.value = false
}

function openAttachmentsCenter() {
  activeWorkspace.value = 'attachments'
  mobileDrawerOpen.value = false
}

function openContactsCenter() {
  activeWorkspace.value = 'contacts'
  mobileDrawerOpen.value = false
}

function openEmailFromHub(payload: { emailId: string; accountId: string }) {
  activeWorkspace.value = 'mail'
  selectLabel(null)
  mailboxView.value = 'all'
  selectedEmailId.value = payload.emailId
  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
    mobilePane.value = 'detail'
    pushOverlayHistory('detail')
  }
}

function filterMailboxBySender(emailAddress: string) {
  activeWorkspace.value = 'mail'
  selectLabel(null)
  mailboxView.value = 'all'
  advancedFilters.value.from = emailAddress
  mobilePane.value = 'list'
}

async function openEmail(email: Parameters<typeof selectEmail>[0]) {
  if (mobilePane.value !== 'detail') {
    savedListScrollTop = mailListRef.value?.getScrollTop?.() ?? 0
    mobilePane.value = 'detail'
    pushOverlayHistory('detail')
  }
  await selectEmail(email)
}

function backToList() {
  closeOverlayWithHistory('detail', () => {
    mobilePane.value = 'list'
    restoreListScrollPosition()
  })
}

async function handleDeleteSelectedEmail() {
  const email = selectedEmail.value
  if (!email) return
  const confirmed = await confirmDialog({
    title: '删除邮件',
    description: `确定删除「${email.subject || '(无主题)'}」吗？`,
    confirmText: '确认删除',
    cancelText: '取消',
    variant: 'destructive',
  })
  if (!confirmed) return
  await updateSelectedEmail({ isDeleted: true })
  showToast('邮件已删除')
  if (mobilePane.value === 'detail') {
    backToList()
  }
}

async function handlePullRefresh() {
  await syncAllMailboxes()
  showToast('已同步最新邮件')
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
      returnTo: router.currentRoute.value.fullPath,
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

  if ((event.metaKey || event.ctrlKey) && event.altKey && event.key.toLowerCase() === 'a') {
    event.preventDefault()
    openContactsCenter()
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
  window.setTimeout(() => {
    void loadSettingsPanel().catch(() => undefined)
  }, 800)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('popstate', handlePopstate)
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
      :user-labels="userLabels"
      :selected-label="selectedLabel"
      :active-workspace="activeWorkspace"
      @sync-all="syncAllMailboxes"
      @compose="openComposeDialog"
      @toggle-dark="toggleDark"
      @toggle-collapse="toggleSidebar"
      @open-settings="openSettings"
      @open-account-diagnostics="openAccountDiagnostics"
      @add-account="openAddAccountModal"
      @close-navigation="closeMobileDrawer"
      @select-view="handleSidebarSelectView"
      @open-ai-review="openAiReview"
      @open-today="openTodayCenter"
      @open-attachments="openAttachmentsCenter"
      @open-contacts="openContactsCenter"
      @select-label="handleSelectLabel"
      @create-label="handleCreateLabel"
      @delete-label="handleDeleteLabel"
    />

    <!-- 2. Workspace Hub Views OR Email Stream + Reading Sheet -->
    <div v-if="activeWorkspace === 'today'" class="relative flex min-w-0 flex-1 overflow-hidden">
      <TodayCenter
        @open-navigation="openMobileDrawer"
        @open-email="openEmailFromHub"
        @draft-from-markdown="draftFromAiMarkdown"
      />
    </div>

    <div v-else-if="activeWorkspace === 'attachments'" class="relative flex min-w-0 flex-1 overflow-hidden">
      <AttachmentsCenter
        :accounts="accounts"
        @open-navigation="openMobileDrawer"
        @open-email="openEmailFromHub"
      />
    </div>

    <div v-else-if="activeWorkspace === 'contacts'" class="relative flex min-w-0 flex-1 overflow-hidden">
      <ContactsCenter
        @open-navigation="openMobileDrawer"
        @filter-by-sender="filterMailboxBySender"
      />
    </div>

    <div v-else class="relative flex min-w-0 flex-1 overflow-hidden lg:gap-2.5">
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
          :has-more-emails="hasMoreEmails"
          :is-loading-more-emails="isLoadingMoreEmails"
          :is-marking-all-read="isMarkingAllRead"
          :is-syncing="isSyncing"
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
          @load-more="loadMoreEmails"
          @mark-all-read="handleMarkAllRead"
          @pull-refresh="handlePullRefresh"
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
          :user-labels="userLabels"
          @toggle-flag="toggleFlag"
          @mark-unread="markUnread"
          @reply="replyToSelectedEmail"
          @archive="archiveEmail"
          @delete="handleDeleteSelectedEmail"
          @load-remote-images="loadRemoteImagesForSelectedEmail"
          @always-load-remote-images="alwaysLoadRemoteImagesForSelectedEmail"
          @select-related-email="selectEmail"
          @update-ticket="updateSelectedTicket"
          @back-to-list="backToList"
          @step-prev="stepEmail(-1)"
          @step-next="stepEmail(1)"
          @toggle-label="handleToggleEmailLabel"
          @create-label="handleCreateLabel"
          @filter-by-sender="filterMailboxBySender"
        />
      </div>
    </div>

    <!-- 4. Floating Crafted Preferences Modal -->
    <div
      v-if="showSettingsModal"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-0 backdrop-blur-[8px] lg:p-6"
      @click.self="closeSettings"
    >
      <div class="h-dvh w-full overflow-hidden bg-[var(--lumina-sheet)] lg:h-[660px] lg:max-h-[calc(100dvh/var(--lumina-font-scale,1)-48px)] lg:w-[960px] lg:max-w-full lg:rounded-[18px] lg:shadow-[var(--lumina-shadow-modal)]">
        <LazySettingsPanel
          embedded
          :initial-accounts="accounts"
          :initial-account-id="settingsInitialAccountId ?? selectedAccountId"
          :initial-account-view="settingsInitialAccountView"
          :initial-account-tab="settingsInitialAccountTab"
          @accounts-changed="refreshMailboxState"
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
  </div>
</template>
