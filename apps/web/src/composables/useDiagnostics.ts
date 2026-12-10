import { computed } from 'vue'
import type { Ref } from 'vue'
import type {
  AccountDiagnosticsResponse,
  WatchersResponse,
} from '~/types/mail'

export function useDiagnostics(selectedAccountId: Ref<string | null>, enabled?: Ref<boolean>) {
  const isEnabled = () => (enabled ? enabled.value : true)

  const watchersFetch = useAsyncData<WatchersResponse>(
    'settings-watchers',
    async () => {
      if (!isEnabled()) return { watchers: [] }
      return await $fetch<WatchersResponse>('/api/watchers')
    },
    {
      watch: enabled ? [enabled] : [],
      default: () => ({ watchers: [] }),
    },
  )
  const diagnosticsFetch = useAsyncData<AccountDiagnosticsResponse | null>(
    'settings-account-diagnostics',
    async () => {
      if (!isEnabled() || !selectedAccountId.value) {
        return null
      }

      return await $fetch<AccountDiagnosticsResponse>(`/api/accounts/${selectedAccountId.value}/diagnostics`)
    },
    {
      watch: enabled ? [selectedAccountId, enabled] : [selectedAccountId],
      default: () => null,
    },
  )
  const [
    { data: watchersData, refresh: refreshWatchers },
    { data: diagnosticsData, refresh: refreshDiagnostics },
  ] = [watchersFetch, diagnosticsFetch]

  const watchers = computed(() => watchersData.value?.watchers ?? [])
  const selectedWatcher = computed(() => watchers.value.find((watcher) => watcher.accountId === selectedAccountId.value) ?? null)
  const diagnostics = computed(() => diagnosticsData.value)
  const diagnosticsIssues = computed(() => diagnostics.value?.issues ?? [])

  async function refreshDiagnosticsState() {
    await Promise.all([refreshWatchers(), refreshDiagnostics()])
  }

  return {
    watchers,
    selectedWatcher,
    diagnostics,
    diagnosticsIssues,
    refreshWatchers,
    refreshDiagnostics,
    refreshDiagnosticsState,
  }
}
