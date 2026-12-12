<script setup lang="ts">
import { Loader2, RefreshCw, Trash2 } from 'lucide-vue-next'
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
  <section class="flex flex-col gap-5">
    <!-- 1. Sync & IDLE Toggles -->
    <div class="koi-inset-group divide-y divide-border/60 rounded-[13px]">
      <div class="flex items-center justify-between gap-4 px-4 py-3.5">
        <div>
          <div class="text-[13px] font-medium text-foreground">启用后台定时同步</div>
          <div class="text-xs text-muted-foreground">按设定的间隔自动拉取新邮件与状态变更</div>
        </div>
        <button
          type="button"
          role="switch"
          :aria-checked="Boolean(props.selectedAccount?.syncEnabled)"
          :disabled="!props.selectedAccount"
          class="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors"
          :class="props.selectedAccount?.syncEnabled ? 'bg-primary' : 'bg-black/15 dark:bg-white/20'"
          @click="emit('toggleSync')"
        >
          <span class="pointer-events-none mt-0.5 inline-block size-4 rounded-full bg-white shadow-sm transition-transform dark:bg-zinc-950" :class="props.selectedAccount?.syncEnabled ? 'translate-x-[18px]' : 'translate-x-0.5'" />
        </button>
      </div>

      <div class="flex items-center justify-between gap-4 px-4 py-3.5">
        <div>
          <div class="text-[13px] font-medium text-foreground">新邮件实时推送</div>
          <div class="text-xs text-muted-foreground">
            {{ props.selectedWatcher?.reconnectAttempts ? `已自动重连 ${props.selectedWatcher.reconnectAttempts} 次` : '保持轻量长连接，收到新邮件后几秒内自动送达' }}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          :aria-checked="Boolean(props.selectedAccount?.idleEnabled)"
          :disabled="!props.selectedAccount"
          class="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors"
          :class="props.selectedAccount?.idleEnabled ? 'bg-primary' : 'bg-black/15 dark:bg-white/20'"
          @click="emit('toggleIdle')"
        >
          <span class="pointer-events-none mt-0.5 inline-block size-4 rounded-full bg-white shadow-sm transition-transform dark:bg-zinc-950" :class="props.selectedAccount?.idleEnabled ? 'translate-x-[18px]' : 'translate-x-0.5'" />
        </button>
      </div>
    </div>

    <!-- 2. Manual Actions -->
    <div class="grid gap-2">
      <div class="flex items-center justify-between px-1">
        <span class="text-xs font-medium text-muted-foreground">连接测试与手动控制</span>
        <button type="button" class="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" @click="emit('refresh')">
          <RefreshCw class="size-3" />
          刷新状态
        </button>
      </div>

      <div class="koi-inset-group divide-y divide-border/60 rounded-[13px]">
        <div class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <div class="text-[13px] font-medium text-foreground">连接连通性测试</div>
            <div class="text-xs text-muted-foreground">验证当前 IMAP 收信与 SMTP 发信凭据是否正常</div>
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border/80 bg-[var(--koi-sheet)] px-3 text-xs font-medium hover:bg-black/[0.035] disabled:opacity-50"
              :disabled="!props.selectedAccountId || props.isTestingAccount"
              @click="emit('testImap')"
            >
              <Loader2 v-if="props.isTestingAccount" class="size-3 animate-spin" />
              测试 IMAP
            </button>
            <button
              type="button"
              class="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border/80 bg-[var(--koi-sheet)] px-3 text-xs font-medium hover:bg-black/[0.035] disabled:opacity-50"
              :disabled="!props.selectedAccountId || props.isTestingSmtpAccount"
              @click="emit('testSmtp')"
            >
              <Loader2 v-if="props.isTestingSmtpAccount" class="size-3 animate-spin" />
              测试 SMTP
            </button>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <div class="text-[13px] font-medium text-foreground">同步与实时推送控制</div>
            <div class="text-xs text-muted-foreground">立即拉取最新邮件，或手动启停实时推送连接</div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-primary px-3 text-xs font-medium text-primary-foreground disabled:opacity-50"
              :disabled="!props.selectedAccountId || props.isSyncingAccount"
              @click="emit('sync')"
            >
              <Loader2 v-if="props.isSyncingAccount" class="size-3 animate-spin" />
              {{ props.isSyncingAccount ? '同步中' : '立即同步' }}
            </button>
            <button
              type="button"
              class="h-8 rounded-[9px] border border-border/80 bg-[var(--koi-sheet)] px-3 text-xs hover:bg-black/[0.035] disabled:opacity-50"
              :disabled="!props.selectedAccountId"
              @click="emit('startWatcher')"
            >
              启动监听
            </button>
            <button
              type="button"
              class="h-8 rounded-[9px] border border-border/80 bg-[var(--koi-sheet)] px-3 text-xs hover:bg-black/[0.035] disabled:opacity-50"
              :disabled="!props.selectedAccountId"
              @click="emit('stopWatcher')"
            >
              停止监听
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 3. Danger Zone -->
    <div v-if="props.selectedAccount?.access?.canDelete" class="koi-inset-group flex items-center justify-between gap-4 rounded-[13px] px-4 py-3.5">
      <div>
        <div class="text-[13px] font-medium text-red-600 dark:text-red-400">移除此邮箱账号</div>
        <div class="text-xs text-muted-foreground">仅从 Koi 移除本地同步记录与凭据，不影响远端邮箱数据</div>
      </div>
      <button
        type="button"
        class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[9px] border border-red-500/25 bg-red-500/10 px-3 text-xs font-medium text-red-600 transition-colors hover:bg-red-500/15 disabled:opacity-50 dark:text-red-400"
        :disabled="!props.selectedAccountId || props.isDeletingAccount"
        @click="emit('deleteAccount')"
      >
        <Trash2 class="size-3.5" />
        {{ props.isDeletingAccount ? '移除中...' : '删除邮箱' }}
      </button>
    </div>
  </section>
</template>
