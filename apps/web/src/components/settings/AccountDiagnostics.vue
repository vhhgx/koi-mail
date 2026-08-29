<script setup lang="ts">
import {
  formatBackendMessage,
  formatEmailDate,
  formatSyncMode,
  formatSyncStatus,
  formatWatcherStatus,
} from '~/composables/useMailFormatters'
import type { AccountDiagnosticsResponse, WatcherSummary } from '~/types/mail'

const props = defineProps<{
  diagnostics: AccountDiagnosticsResponse | null | undefined
  diagnosticsIssues: string[]
  selectedWatcher: WatcherSummary | null
}>()
</script>

<template>
  <section class="glass bento-card p-4">
    <div class="mb-4 text-sm font-semibold">诊断</div>
    <div class="grid grid-cols-2 gap-2">
      <div class="rounded-xl border border-border/50 bg-background/60 px-3 py-2">
        <div class="text-[10px] uppercase text-muted-foreground">IMAP</div>
        <div class="text-xs font-medium" :class="props.diagnostics?.imapConfigured ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'">
          {{ props.diagnostics?.imapConfigured ? '已配置' : '缺失' }}
        </div>
      </div>
      <div class="rounded-xl border border-border/50 bg-background/60 px-3 py-2">
        <div class="text-[10px] uppercase text-muted-foreground">SMTP</div>
        <div class="text-xs font-medium" :class="props.diagnostics?.smtpConfigured ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'">
          {{ props.diagnostics?.smtpConfigured ? '已配置' : '缺失' }}
        </div>
      </div>
      <div class="rounded-xl border border-border/50 bg-background/60 px-3 py-2">
        <div class="text-[10px] uppercase text-muted-foreground">同步</div>
        <div class="text-xs font-medium" :class="props.diagnostics?.canSync ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'">
          {{ props.diagnostics?.canSync ? '可运行' : '受阻' }}
        </div>
      </div>
      <div class="rounded-xl border border-border/50 bg-background/60 px-3 py-2">
        <div class="text-[10px] uppercase text-muted-foreground">发送</div>
        <div class="text-xs font-medium" :class="props.diagnostics?.canSend ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'">
          {{ props.diagnostics?.canSend ? '可发送' : '受阻' }}
        </div>
      </div>
      <div class="rounded-xl border border-border/50 bg-background/60 px-3 py-2">
        <div class="text-[10px] uppercase text-muted-foreground">实时监听</div>
        <div class="text-xs font-medium">{{ formatWatcherStatus(props.selectedWatcher?.status) }}</div>
      </div>
      <div class="rounded-xl border border-border/50 bg-background/60 px-3 py-2">
        <div class="text-[10px] uppercase text-muted-foreground">密钥</div>
        <div class="text-xs font-medium" :class="props.diagnostics?.runtime.mailSecretConfigured ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'">
          {{ props.diagnostics?.runtime.mailSecretConfigured ? '已配置' : '占位值' }}
        </div>
      </div>
    </div>

    <div v-if="props.diagnosticsIssues.length" class="mt-3 space-y-1.5">
      <div v-for="issue in props.diagnosticsIssues" :key="issue" class="line-clamp-2 rounded-lg bg-amber-500/10 px-2 py-1.5 text-xs text-amber-800 dark:text-amber-200">
        {{ formatBackendMessage(issue) }}
      </div>
    </div>
    <Button
      v-if="props.diagnostics?.oauth.reconnectUrl && (props.diagnostics.oauth.needsReconnect || props.diagnostics.oauth.redirectUriMismatch)"
      as="a"
      :href="props.diagnostics.oauth.reconnectUrl"
      variant="outline"
      class="mt-3 h-9 w-full rounded-xl text-xs"
    >
      重新连接 OAuth
    </Button>
    <div v-if="props.diagnostics?.authType === 'oauth'" class="mt-3 border-t border-border/60 pt-3 text-xs text-muted-foreground">
      <div class="flex items-start justify-between gap-3">
        <span>当前回调</span>
        <span class="max-w-[70%] break-all text-right text-foreground">{{ props.diagnostics.oauth.currentRedirectUri || '-' }}</span>
      </div>
      <div class="mt-1.5 flex items-start justify-between gap-3">
        <span>授权时回调</span>
        <span class="max-w-[70%] break-all text-right" :class="props.diagnostics.oauth.redirectUriMismatch ? 'text-amber-700 dark:text-amber-300' : 'text-foreground'">
          {{ props.diagnostics.oauth.savedRedirectUri || '-' }}
        </span>
      </div>
    </div>
    <div v-if="props.diagnostics?.lastLog" class="mt-3 rounded-lg border border-border/50 bg-background/60 px-2 py-1.5 text-xs text-muted-foreground">
      {{ formatSyncMode(props.diagnostics.lastLog.mode) }} · {{ formatSyncStatus(props.diagnostics.lastLog.status) }} · 新增 {{ props.diagnostics.lastLog.newCount }} 封
    </div>
    <div v-if="props.diagnostics?.lastSyncAt" class="mt-2 text-xs text-muted-foreground">
      上次同步 {{ formatEmailDate(props.diagnostics.lastSyncAt) }}
    </div>
  </section>
</template>
