import { computed, ref, watch } from 'vue'
import { confirmDialog } from '~/composables/useConfirmDialog'
import { getErrorMessage } from '~/composables/useMailFormatters'
import type {
  AccountConnectionForm,
  AccountSettingsForm,
  AccountSummary,
  AccountsResponse,
} from '~/types/mail'

const providerPresets = {
  gmail: {
    host: 'imap.gmail.com',
    port: 993,
    tls: true,
    smtpHost: 'smtp.gmail.com',
    smtpPort: 465,
    smtpTls: true,
  },
  outlook: {
    host: 'outlook.office365.com',
    port: 993,
    tls: true,
    smtpHost: 'smtp.office365.com',
    smtpPort: 587,
    smtpTls: false,
  },
} as const

function createEmptyAccountForm(): AccountConnectionForm {
  return {
    adminVisible: false,
    email: '',
    displayName: '',
    alias: '',
    color: '',
    provider: 'custom',
    host: '',
    port: 993,
    tls: true,
    username: '',
    password: '',
    smtpHost: '',
    smtpPort: 465,
    smtpTls: true,
    smtpUsername: '',
  }
}

function createEmptyAccountSettings(): AccountSettingsForm {
  return {
    displayName: '',
    alias: '',
    color: '',
    provider: 'custom',
    host: '',
    port: 993,
    tls: true,
    username: '',
    password: '',
    smtpHost: '',
    smtpPort: 465,
    smtpTls: true,
    smtpUsername: '',
    syncFolders: ['INBOX'],
    syncInitialDays: 30,
    syncSpecialFolders: true,
    syncIntervalMinutes: null,
    syncMaxMessages: 500,
    syncMaxBodyChars: null,
  }
}

export function useAccounts(options: {
  initialAccountId?: string | null
  initialAccounts?: AccountSummary[]
  syncRouteQuery?: boolean
  setNotice?: (message: string) => void
} = {}) {
  const router = useRouter()
  const selectedAccountId = ref<string | null>(options.initialAccountId ?? null)
  const showAccountForm = ref(false)
  const isCreatingAccount = ref(false)
  const isSavingAccountSettings = ref(false)
  const isDeletingAccount = ref(false)
  const newAccount = ref<AccountConnectionForm>(createEmptyAccountForm())
  const accountSettings = ref<AccountSettingsForm>(createEmptyAccountSettings())

  const {
    data: accountsData,
    refresh: refreshAccounts,
  } = useFetch<AccountsResponse>('/api/accounts', {
    default: () => ({ accounts: options.initialAccounts ? [...options.initialAccounts] : [] }),
  })

  const accounts = computed(() => accountsData.value?.accounts ?? [])
  const selectedAccount = computed(() => accounts.value.find((account) => account.id === selectedAccountId.value) ?? null)

  watch(
    accounts,
    (list) => {
      if (!list.length) {
        selectedAccountId.value = null
        return
      }

      if (!selectedAccountId.value || !list.some((account) => account.id === selectedAccountId.value)) {
        selectedAccountId.value = list[0].id
      }
    },
    { immediate: true },
  )

  if (options.syncRouteQuery) {
    watch(selectedAccountId, (accountId) => {
      const query = { ...router.currentRoute.value.query }
      if (accountId) query.accountId = accountId
      else delete query.accountId
      void router.replace({ query })
    })
  }

  watch(
    selectedAccount,
    (account) => {
      if (!account) {
        accountSettings.value = createEmptyAccountSettings()
        return
      }

      accountSettings.value = {
        adminVisible: account.adminVisible,
        displayName: account.displayName ?? '',
        alias: account.alias ?? '',
        color: account.color ?? '',
        provider: account.provider || 'custom',
        host: account.host ?? '',
        port: account.port ?? 993,
        tls: account.tls ?? true,
        username: account.username ?? account.email,
        password: '',
        smtpHost: account.smtpHost ?? '',
        smtpPort: account.smtpPort ?? 465,
        smtpTls: account.smtpTls ?? true,
        smtpUsername: account.smtpUsername ?? account.username ?? account.email,
        syncFolders: account.syncFolders?.length ? [...account.syncFolders] : ['INBOX'],
        syncInitialDays: account.syncInitialDays ?? 30,
        syncSpecialFolders: account.syncSpecialFolders ?? false,
        syncIntervalMinutes: account.syncIntervalMs ? Math.round(account.syncIntervalMs / 60_000) : null,
        syncMaxMessages: account.syncMaxMessages ?? 500,
        syncMaxBodyChars: account.syncMaxBodyChars ?? null,
      }
    },
    { immediate: true },
  )

  watch(
    () => newAccount.value.provider,
    (provider, previousProvider) => {
      if (provider !== 'gmail' && provider !== 'outlook') return

      const preset = providerPresets[provider]
      const previousPreset = previousProvider === 'gmail' || previousProvider === 'outlook'
        ? providerPresets[previousProvider]
        : null

      if (!newAccount.value.host || newAccount.value.host === previousPreset?.host) newAccount.value.host = preset.host
      if (!newAccount.value.smtpHost || newAccount.value.smtpHost === previousPreset?.smtpHost) newAccount.value.smtpHost = preset.smtpHost
      if (newAccount.value.port === previousPreset?.port || newAccount.value.port === 993) newAccount.value.port = preset.port
      if (newAccount.value.smtpPort === previousPreset?.smtpPort || newAccount.value.smtpPort === 465) newAccount.value.smtpPort = preset.smtpPort
      if (newAccount.value.tls === previousPreset?.tls || newAccount.value.tls === true) newAccount.value.tls = preset.tls
      if (newAccount.value.smtpTls === previousPreset?.smtpTls || newAccount.value.smtpTls === true) newAccount.value.smtpTls = preset.smtpTls
    },
  )

  function setNotice(message: string) {
    options.setNotice?.(message)
  }

  function resetNewAccountForm() {
    newAccount.value = createEmptyAccountForm()
  }

  async function createAccount() {
    if (!newAccount.value.email || !newAccount.value.password) {
      return
    }

    isCreatingAccount.value = true
    try {
      const response = await $fetch<{ account: AccountSummary & { created?: boolean } }>('/api/accounts', {
        method: 'POST',
        body: {
          ...newAccount.value,
          username: newAccount.value.username || newAccount.value.email,
          smtpUsername: newAccount.value.smtpUsername || newAccount.value.username || newAccount.value.email,
        },
      })
      selectedAccountId.value = response.account.id
      setNotice(response.account.created ? '邮箱已保存。' : '邮箱已更新。')
      showAccountForm.value = false
      resetNewAccountForm()
      await refreshAccounts()
    } catch (error) {
      setNotice(`保存邮箱失败：${getErrorMessage(error)}`)
    } finally {
      isCreatingAccount.value = false
    }
  }

  async function saveAccountSettings() {
    if (!selectedAccountId.value) return

    isSavingAccountSettings.value = true
    try {
      await $fetch(`/api/accounts/${selectedAccountId.value}`, {
        method: 'PATCH',
        body: {
          ...(typeof selectedAccount.value?.adminVisible === 'boolean'
            ? { adminVisible: accountSettings.value.adminVisible } : {}),
          displayName: accountSettings.value.displayName,
          alias: accountSettings.value.alias,
          color: accountSettings.value.color || null,
          provider: accountSettings.value.provider,
          ...(accountSettings.value.host.trim() || selectedAccount.value?.host ? { host: accountSettings.value.host } : {}),
          port: Number(accountSettings.value.port),
          tls: accountSettings.value.tls,
          username: accountSettings.value.username,
          ...(accountSettings.value.password ? { password: accountSettings.value.password } : {}),
          ...(accountSettings.value.smtpHost.trim() || selectedAccount.value?.smtpHost ? { smtpHost: accountSettings.value.smtpHost } : {}),
          smtpPort: Number(accountSettings.value.smtpPort),
          smtpTls: accountSettings.value.smtpTls,
          smtpUsername: accountSettings.value.smtpUsername,
          syncFolders: accountSettings.value.syncFolders,
          syncInitialDays: Number(accountSettings.value.syncInitialDays),
          syncSpecialFolders: accountSettings.value.syncSpecialFolders,
          syncIntervalMs: accountSettings.value.syncIntervalMinutes ? Number(accountSettings.value.syncIntervalMinutes) * 60_000 : null,
          syncMaxMessages: Number(accountSettings.value.syncMaxMessages),
          syncMaxBodyChars: accountSettings.value.syncMaxBodyChars ? Number(accountSettings.value.syncMaxBodyChars) : null,
        },
      })
      accountSettings.value.password = ''
      setNotice('邮箱连接设置已保存')
      await refreshAccounts()
    } catch (error) {
      setNotice(`保存设置失败：${getErrorMessage(error)}`)
    } finally {
      isSavingAccountSettings.value = false
    }
  }

  async function updateSelectedAccount(payload: Partial<AccountSummary>) {
    if (!selectedAccountId.value) return

    try {
      await $fetch(`/api/accounts/${selectedAccountId.value}`, {
        method: 'PATCH',
        body: payload,
      })
      setNotice('账号设置已更新')
      await refreshAccounts()
    } catch (error) {
      setNotice(`账号更新失败：${getErrorMessage(error)}`)
    }
  }

  async function deleteSelectedAccount() {
    if (!selectedAccountId.value || !selectedAccount.value) return
    const confirmed = await confirmDialog({
      title: '删除邮箱账号',
      description: `确定删除「${selectedAccount.value.alias?.trim() || selectedAccount.value.email}」？删除后将移除本地同步记录与连接配置。`,
      confirmText: '确认删除',
      cancelText: '取消',
      variant: 'destructive',
    })
    if (!confirmed) return

    const deletedAccountId = selectedAccountId.value
    isDeletingAccount.value = true
    try {
      await $fetch(`/api/accounts/${deletedAccountId}`, { method: 'DELETE' })
      if (selectedAccountId.value === deletedAccountId) selectedAccountId.value = null
      setNotice('邮箱已删除')
      await refreshAccounts()
    } catch (error) {
      setNotice(`删除邮箱失败：${getErrorMessage(error)}`)
    } finally {
      isDeletingAccount.value = false
    }
  }

  return {
    accounts,
    selectedAccount,
    selectedAccountId,
    showAccountForm,
    isCreatingAccount,
    isSavingAccountSettings,
    isDeletingAccount,
    newAccount,
    accountSettings,
    refreshAccounts,
    createAccount,
    saveAccountSettings,
    updateSelectedAccount,
    deleteSelectedAccount,
  }
}
