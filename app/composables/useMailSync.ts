import { ref } from 'vue'
import type { Ref } from 'vue'
import { getErrorMessage } from '~/composables/useMailFormatters'

export function useMailSync(options: {
  selectedAccountId: Ref<string | null>
  setNotice: (message: string) => void
  refresh: () => Promise<void>
}) {
  const isTestingAccount = ref(false)
  const isTestingSmtpAccount = ref(false)
  const isSyncingAccount = ref(false)

  async function testSelectedAccount() {
    if (!options.selectedAccountId.value) return

    isTestingAccount.value = true
    try {
      const response = await $fetch<{ ok: boolean, skipped?: boolean, reason?: string, message?: string, error?: string }>(`/api/accounts/${options.selectedAccountId.value}/test`, {
        method: 'POST',
      })
      options.setNotice(response.skipped
        ? `连接测试已跳过：${response.message ?? response.reason}`
        : response.ok
          ? '连接测试通过'
          : `连接测试失败：${response.error}`)
      await options.refresh()
    } catch (error) {
      options.setNotice(`连接测试失败：${getErrorMessage(error)}`)
    } finally {
      isTestingAccount.value = false
    }
  }

  async function testSelectedSmtpAccount() {
    if (!options.selectedAccountId.value) return

    isTestingSmtpAccount.value = true
    try {
      const response = await $fetch<{ ok: boolean, skipped?: boolean, reason?: string, message?: string, error?: string }>(`/api/accounts/${options.selectedAccountId.value}/smtp-test`, {
        method: 'POST',
      })
      options.setNotice(response.skipped
        ? `SMTP 测试已跳过：${response.message ?? response.reason}`
        : response.ok
          ? 'SMTP 测试通过'
          : `SMTP 测试失败：${response.error}`)
      await options.refresh()
    } catch (error) {
      options.setNotice(`SMTP 测试失败：${getErrorMessage(error)}`)
    } finally {
      isTestingSmtpAccount.value = false
    }
  }

  async function syncSelectedAccount() {
    if (!options.selectedAccountId.value) return

    isSyncingAccount.value = true
    try {
      const response = await $fetch<{ ok: boolean, skipped?: boolean, reason?: string, folder?: string, newCount?: number, error?: string }>(`/api/accounts/${options.selectedAccountId.value}/sync`, {
        method: 'POST',
      })
      options.setNotice(response.skipped
        ? `同步已跳过：${response.reason || '当前不可运行'}`
        : response.ok
          ? `${response.folder || 'INBOX'} 已同步，新增 ${response.newCount ?? 0} 封邮件`
          : `邮箱同步失败：${response.error}`)
      await options.refresh()
    } catch (error) {
      options.setNotice(`邮箱同步失败：${getErrorMessage(error)}`)
    } finally {
      isSyncingAccount.value = false
    }
  }

  async function startSelectedWatcher() {
    if (!options.selectedAccountId.value) return

    try {
      const response = await $fetch<{ watcher?: { skipped?: boolean, reason?: string } }>(`/api/accounts/${options.selectedAccountId.value}/watcher/start`, { method: 'POST' })
      options.setNotice(response.watcher?.skipped
        ? `实时监听已跳过：${response.watcher.reason || '当前不可运行'}`
        : '实时监听正在启动')
      await options.refresh()
    } catch (error) {
      options.setNotice(`实时监听启动失败：${getErrorMessage(error)}`)
    }
  }

  async function stopSelectedWatcher() {
    if (!options.selectedAccountId.value) return

    try {
      await $fetch(`/api/accounts/${options.selectedAccountId.value}/watcher/stop`, { method: 'POST' })
      options.setNotice('实时监听已停止')
      await options.refresh()
    } catch (error) {
      options.setNotice(`停止监听失败：${getErrorMessage(error)}`)
    }
  }

  return {
    isTestingAccount,
    isTestingSmtpAccount,
    isSyncingAccount,
    testSelectedAccount,
    testSelectedSmtpAccount,
    syncSelectedAccount,
    startSelectedWatcher,
    stopSelectedWatcher,
  }
}
