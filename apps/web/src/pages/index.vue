<script setup lang="ts">
import { useDark, useToggle } from '@vueuse/core'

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
</script>

<template>
  <div class="h-dvh w-full overflow-hidden bg-[#f4f5f8] text-foreground dark:bg-[#080808]">
    <div class="flex h-full min-h-0 w-full gap-4 overflow-hidden p-3 sm:p-4">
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
      />

      <div class="relative flex min-w-0 flex-1 gap-4 overflow-hidden">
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
          @select-email="selectEmail"
          @toggle-batch-email="toggleBatchEmail"
          @clear-batch-selection="clearBatchSelection"
          @batch-operation="runBatchOperation"
          @batch-ticket-operation="runBatchTicketOperation"
          @assign-to-agent-mailbox="assignSelectedToAgentMailbox"
          @email-operation="runEmailOperation"
        />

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
        />

        <div v-if="showSettingsOverlay" class="absolute inset-0 z-20 overflow-hidden rounded-2xl border border-border bg-background shadow-lg">
          <SettingsPanel embedded :initial-account-id="selectedAccountId" @close="showSettingsOverlay = false" />
        </div>
      </div>
    </div>
  </div>
</template>
