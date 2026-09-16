<script setup lang="ts">
import { RefreshCw, Trash2 } from 'lucide-vue-next'
import type { AccountSummary, WatcherSummary } from '~/types/mail'

const props = defineProps<{
  selectedAccount: AccountSummary | null
  selectedAccountId: string | null
  selectedWatcher: WatcherSummary | null
  isTestingAccount: boolean
  isTestingSmtpAccount: boolean
  isSyncingAccount: boolean
  isDeletingAccount: boolean
}>()

const emit = defineEmits<{
  refresh: []
  testImap: []
  testSmtp: []
  sync: []
  toggleSync: []
  toggleIdle: []
  startWatcher: []
  stopWatcher: []
  deleteAccount: []
}>()
</script>

<template>
  <section class="glass bento-card p-4 xl:col-span-2">
    <div class="mb-4 flex items-center justify-between gap-3">
      <div>
        <div class="text-sm font-semibold">同步与实时监听</div>
        <div class="text-xs text-muted-foreground">
          {{ props.selectedWatcher?.reconnectAttempts ? `重试 ${props.selectedWatcher.reconnectAttempts} 次` : '用于测试连接、拉取邮件和启动 IDLE' }}
        </div>
      </div>
      <Button variant="ghost" size="icon" class="h-9 w-9 rounded-xl" aria-label="刷新同步状态" @click="emit('refresh')">
        <RefreshCw class="h-4 w-4" />
      </Button>
    </div>
    <div class="grid gap-2 md:grid-cols-4">
      <Button variant="outline" class="h-9 rounded-xl text-xs" :disabled="!props.selectedAccountId || props.isTestingAccount" @click="emit('testImap')">
        {{ props.isTestingAccount ? '测试中' : '测试 IMAP' }}
      </Button>
      <Button variant="outline" class="h-9 rounded-xl text-xs" :disabled="!props.selectedAccountId || props.isTestingSmtpAccount" @click="emit('testSmtp')">
        {{ props.isTestingSmtpAccount ? '测试中' : '测试 SMTP' }}
      </Button>
      <Button variant="outline" class="h-9 rounded-xl text-xs" :disabled="!props.selectedAccountId || props.isSyncingAccount" @click="emit('sync')">
        {{ props.isSyncingAccount ? '同步中' : '同步当前邮箱' }}
      </Button>
      <Button variant="ghost" class="h-9 rounded-xl text-xs" :disabled="!props.selectedAccount" @click="emit('toggleSync')">
        同步 {{ props.selectedAccount?.syncEnabled ? '开启' : '关闭' }}
      </Button>
      <Button variant="ghost" class="h-9 rounded-xl text-xs" :disabled="!props.selectedAccount" @click="emit('toggleIdle')">
        监听 {{ props.selectedAccount?.idleEnabled ? '开启' : '关闭' }}
      </Button>
      <Button variant="outline" class="h-9 rounded-xl text-xs" :disabled="!props.selectedAccountId" @click="emit('startWatcher')">
        开始监听
      </Button>
      <Button variant="outline" class="h-9 rounded-xl text-xs" :disabled="!props.selectedAccountId" @click="emit('stopWatcher')">
        停止监听
      </Button>
      <Button variant="ghost" class="h-9 rounded-xl text-xs text-destructive hover:bg-destructive/10 hover:text-destructive" :disabled="!props.selectedAccountId || props.isDeletingAccount" @click="emit('deleteAccount')">
        <Trash2 class="h-3.5 w-3.5" />
        {{ props.isDeletingAccount ? '删除中' : '删除邮箱' }}
      </Button>
    </div>
  </section>
</template>
