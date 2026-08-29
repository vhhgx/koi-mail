<script setup lang="ts">
import { useDark, useToggle } from '@vueuse/core'
import { defineAsyncComponent } from 'vue'

const SettingsPanel = defineAsyncComponent(() => import('~/components/settings/SettingsPanel.vue'))
const mobilePane = ref<'navigation' | 'list' | 'detail'>('list')

const isDark = useDark()
const toggleDark = useToggle(isDark)

const {
  searchInput,
  advancedFilters,
  agentQueueFilters,
  mailboxView,
  selectedAccountId,
  selectedEmailId,
  selectedBatchEmailIds,
  selectedFolder,
  showSettingsOverlay,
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

async function openEmail(email: Parameters<typeof selectEmail>[0]) {
  mobilePane.value = 'detail'
  await selectEmail(email)
}
</script>

<template>
  <div class="h-dvh w-full overflow-hidden bg-[#f4f5f8] text-foreground dark:bg-[#080808]">
    <div class="flex h-full min-h-0 w-full gap-2 overflow-hidden p-2 sm:gap-4 sm:p-4">
      <div :class="mobilePane === 'navigation' ? 'contents' : 'hidden lg:contents'">
        <MailSidebar
        v-model:selected-account-id="selectedAccountId"
        v-model:mailbox-view="mailboxView"
        v-model:search-input="searchInput"
        v-model:advanced-filters="advancedFilters"
        :accounts="accounts"
        :selected-account="selectedAccount"
        :total-unread="totalUnread"
        :starred-count="starredCount"
        :is-syncing="isSyncing"
        :is-dark="isDark"
        @sync-all="syncAllMailboxes"
        @compose="openComposeDialog"
        @toggle-dark="toggleDark"
        @reset-filters="resetAdvancedFilters"
        @open-settings="showSettingsOverlay = true"
        @close-navigation="mobilePane = 'list'"
        />
      </div>

      <div class="relative flex min-w-0 flex-1 gap-4 overflow-hidden">
        <div :class="mobilePane === 'list' ? 'contents' : 'hidden lg:contents'">
          <MailList
          v-model:selected-folder="selectedFolder"
          v-model:agent-queue-filters="agentQueueFilters"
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
          @select-email="openEmail"
          @toggle-batch-email="toggleBatchEmail"
          @clear-batch-selection="clearBatchSelection"
          @batch-operation="runBatchOperation"
          @batch-ticket-operation="runBatchTicketOperation"
          @assign-to-agent-mailbox="assignSelectedToAgentMailbox"
          @email-operation="runEmailOperation"
          @open-navigation="mobilePane = 'navigation'"
          />
        </div>

        <div :class="mobilePane === 'detail' ? 'contents' : 'hidden lg:contents'">
          <MailDetail
          :selected-email="selectedEmail"
          :ticket-history="selectedTicketHistory"
          :selected-account="selectedAccount"
          :detail-pending="detailPending"
          :email-body-html="emailBodyHtml"
          :has-remote-images="selectedEmailHasRemoteImages"
          :loads-remote-images="selectedEmailLoadsRemoteImages"
          @toggle-flag="toggleFlag"
          @mark-unread="markUnread"
          @reply="replyToSelectedEmail"
          @archive="archiveEmail"
          @delete="updateSelectedEmail({ isDeleted: true })"
          @load-remote-images="loadRemoteImagesForSelectedEmail"
          @always-load-remote-images="alwaysLoadRemoteImagesForSelectedEmail"
          @select-related-email="selectEmail"
          @add-label="label => updateSelectedEmail({ labels: [...new Set([...(selectedEmail?.labels ?? []), label])] })"
          @remove-label="label => updateSelectedEmail({ labels: (selectedEmail?.labels ?? []).filter(item => item !== label) })"
          @update-ticket="updateSelectedTicket"
          @back-to-list="mobilePane = 'list'"
          />
        </div>

        <div v-if="showSettingsOverlay" class="absolute inset-0 z-20 overflow-hidden rounded-2xl border border-border bg-background shadow-lg">
          <SettingsPanel embedded :initial-account-id="selectedAccountId" @close="showSettingsOverlay = false" />
        </div>
      </div>
    </div>
  </div>
</template>
