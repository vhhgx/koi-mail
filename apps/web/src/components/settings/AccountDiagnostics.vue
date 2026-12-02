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
  <section class="flex flex-col gap-5">
    <div class="lumina-inset-group divide-y divide-border/60 rounded-[13px]">
      <div class="grid grid-cols-2 divide-x divide-border/60 sm:grid-cols-3">
        <div class="p-3.5">
          <div class="text-[11px] text-muted-foreground">IMAP 配置</div>
          <div class="mt-1 text-xs font-semibold" :class="props.diagnostics?.imapConfigured ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'">
            {{ props.diagnostics?.imapConfigured ? '已就绪' : '缺失' }}
          </div>
        </div>
        <div class="p-3.5">
          <div class="text-[11px] text-muted-foreground">SMTP 配置</div>
          <div class="mt-1 text-xs font-semibold" :class="props.diagnostics?.smtpConfigured ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'">
            {{ props.diagnostics?.smtpConfigured ? '已就绪' : '缺失' }}
          </div>
        </div>
        <div class="p-3.5">
          <div class="text-[11px] text-muted-foreground">实时监听</div>
          <div class="mt-1 text-xs font-semibold text-foreground">{{ formatWatcherStatus(props.selectedWatcher?.status) }}</div>
        </div>
      </div>

      <div class="grid grid-cols-2 divide-x divide-border/60 sm:grid-cols-3">
        <div class="p-3.5">
          <div class="text-[11px] text-muted-foreground">收信能力</div>
          <div class="mt-1 text-xs font-semibold" :class="props.diagnostics?.canSync ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'">
            {{ props.diagnostics?.canSync ? '可运行' : '受阻' }}
          </div>
        </div>
        <div class="p-3.5">
          <div class="text-[11px] text-muted-foreground">发信能力</div>
          <div class="mt-1 text-xs font-semibold" :class="props.diagnostics?.canSend ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'">
            {{ props.diagnostics?.canSend ? '可发送' : '受阻' }}
          </div>
        </div>
        <div class="p-3.5">
          <div class="text-[11px] text-muted-foreground">凭据密钥</div>
          <div class="mt-1 text-xs font-semibold" :class="props.diagnostics?.runtime.mailSecretConfigured ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'">
            {{ props.diagnostics?.runtime.mailSecretConfigured ? '已配置' : '示例占位值' }}
          </div>
        </div>
      </div>

      <div v-if="props.diagnostics?.lastLog || props.diagnostics?.lastSyncAt" class="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-muted-foreground">
        <span v-if="props.diagnostics?.lastLog">
          最近同步：{{ formatSyncMode(props.diagnostics.lastLog.mode) }} · {{ formatSyncStatus(props.diagnostics.lastLog.status) }} · 新增 {{ props.diagnostics.lastLog.newCount }} 封
        </span>
        <span v-if="props.diagnostics?.lastSyncAt" class="tabular-nums">
          {{ formatEmailDate(props.diagnostics.lastSyncAt) }}
        </span>
      </div>
    </div>

    <div v-if="props.diagnosticsIssues.length" class="grid gap-1.5">
      <div
        v-for="issue in props.diagnosticsIssues"
        :key="issue"
        class="rounded-xl border border-amber-500/20 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200"
      >
        {{ formatBackendMessage(issue) }}
      </div>
    </div>

    <div v-if="props.diagnostics?.authType === 'oauth'" class="lumina-inset-group divide-y divide-border/60 rounded-[13px] text-xs">
      <div class="flex items-start justify-between gap-4 px-4 py-3">
        <span class="shrink-0 text-muted-foreground">当前回调地址</span>
        <span class="break-all text-right text-foreground">{{ props.diagnostics.oauth.currentRedirectUri || '-' }}</span>
      </div>
      <div class="flex items-start justify-between gap-4 px-4 py-3">
        <span class="shrink-0 text-muted-foreground">授权时回调地址</span>
        <span class="break-all text-right" :class="props.diagnostics.oauth.redirectUriMismatch ? 'text-amber-600 dark:text-amber-400' : 'text-foreground'">
          {{ props.diagnostics.oauth.savedRedirectUri || '-' }}
        </span>
      </div>
    </div>

    <a
      v-if="props.diagnostics?.oauth.reconnectUrl && (props.diagnostics.oauth.needsReconnect || props.diagnostics.oauth.redirectUriMismatch)"
      :href="props.diagnostics.oauth.reconnectUrl"
      class="inline-flex h-9 w-fit items-center rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground"
    >
      重新连接 OAuth
    </a>
  </section>
</template>
