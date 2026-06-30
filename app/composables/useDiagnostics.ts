import { computed } from 'vue'
import type { Ref } from 'vue'
import type {
  AccountDiagnosticsResponse,
  WatchersResponse,
} from '~/types/mail'

export async function useDiagnostics(selectedAccountId: Ref<string | null>) {
  const watchersFetch = useFetch<WatchersResponse>('/api/watchers', {
    default: () => ({ watchers: [] }),
  })
  const diagnosticsFetch = useAsyncData<AccountDiagnosticsResponse | null>(
    'settings-account-diagnostics',
    async () => {
      if (!selectedAccountId.value) {
        return null
      }

      return await $fetch<AccountDiagnosticsResponse>(`/api/accounts/${selectedAccountId.value}/diagnostics`)
    },
    {
      watch: [selectedAccountId],
      default: () => null,
    },
  )
  const [
    { data: watchersData, refresh: refreshWatchers },
    { data: diagnosticsData, refresh: refreshDiagnostics },
  ] = await Promise.all([watchersFetch, diagnosticsFetch])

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
