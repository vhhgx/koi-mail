<script setup lang="ts">
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Wrench } from 'lucide-vue-next'
import {
  formatEmailDate,
  formatSyncMode,
  formatSyncStatus,
  formatWatcherStatus,
} from '~/composables/useMailFormatters'
import { buildDiagnosticGuide } from '~/lib/account-diagnostics'
import type { AccountDiagnosticsResponse, AccountSummary, WatcherSummary } from '~/types/mail'

const props = defineProps<{
  selectedAccount?: AccountSummary | null
  diagnostics: AccountDiagnosticsResponse | null | undefined
  diagnosticsIssues: string[]
  selectedWatcher: WatcherSummary | null
  isTestingAccount?: boolean
  isTestingSmtpAccount?: boolean
  isSyncingAccount?: boolean
}>()

const emit = defineEmits<{
  testImap: []
  testSmtp: []
  sync: []
  goConfig: []
}>()

const allRawIssues = computed(() => {
  const list: string[] = []
  const lastErr = props.selectedAccount?.lastError?.trim()
  if (lastErr) list.push(lastErr)
  for (const issue of props.diagnosticsIssues) {
    if (issue && !list.includes(issue)) {
      list.push(issue)
    }
  }
  return list
})

const issueGuides = computed(() => allRawIssues.value.map((msg) => buildDiagnosticGuide(msg)))
</script>

<template>
  <section class="flex flex-col gap-5">
    <!-- Quick Diagnostic Actions -->
    <div class="flex flex-wrap items-center gap-2">
      <button
        type="button"
        class="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border/80 bg-[var(--lumina-sheet)] px-3 text-xs font-medium text-foreground transition-colors hover:bg-black/[0.04] disabled:opacity-50 dark:hover:bg-white/[0.06]"
        :disabled="props.isTestingAccount"
        @click="emit('testImap')"
      >
        <Loader2 v-if="props.isTestingAccount" class="size-3.5 animate-spin" />
        测试 IMAP 连接
      </button>
      <button
        type="button"
        class="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border/80 bg-[var(--lumina-sheet)] px-3 text-xs font-medium text-foreground transition-colors hover:bg-black/[0.04] disabled:opacity-50 dark:hover:bg-white/[0.06]"
        :disabled="props.isTestingSmtpAccount"
        @click="emit('testSmtp')"
      >
        <Loader2 v-if="props.isTestingSmtpAccount" class="size-3.5 animate-spin" />
        测试 SMTP 连接
      </button>
      <button
        type="button"
        class="inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
        :disabled="props.isSyncingAccount"
        @click="emit('sync')"
      >
        <RefreshCw class="size-3.5" :class="props.isSyncingAccount ? 'animate-spin' : ''" />
        {{ props.isSyncingAccount ? '同步中...' : '立即同步并清除异常' }}
      </button>
      <button
        type="button"
        class="inline-flex h-8 items-center gap-1.5 rounded-[9px] px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
        @click="emit('goConfig')"
      >
        <Wrench class="size-3.5" />
        修改连接参数
      </button>
    </div>

    <!-- Actionable Diagnostic Guides -->
    <div v-if="issueGuides.length" class="grid gap-3">
      <div
        v-for="(guide, idx) in issueGuides"
        :key="`${guide.rawMessage}-${idx}`"
        class="rounded-[13px] border border-amber-500/30 bg-amber-500/[0.08] p-4 text-xs"
      >
        <div class="flex items-start gap-2.5">
          <AlertTriangle class="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <div class="min-w-0 flex-1 space-y-2">
            <div class="text-[13px] font-semibold text-amber-900 dark:text-amber-200">
              {{ guide.title }}
            </div>
            <div class="rounded-lg bg-black/[0.04] px-2.5 py-1.5 font-mono text-[11px] break-all text-amber-950/85 dark:bg-white/[0.06] dark:text-amber-100/90">
              原始报错：{{ guide.rawMessage }}
            </div>
            <div class="text-amber-900/90 dark:text-amber-200/90">
              <span class="font-semibold">需要检查：</span>{{ guide.whatToCheck }}
            </div>
            <div class="space-y-1">
              <div class="font-semibold text-amber-900 dark:text-amber-200">如何排查：</div>
              <ol class="list-decimal space-y-1 pl-4 text-amber-900/85 dark:text-amber-100/85">
                <li v-for="step in guide.steps" :key="step">{{ step }}</li>
              </ol>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div
      v-else-if="props.diagnostics"
      class="flex items-center gap-2 rounded-[13px] border border-emerald-500/25 bg-emerald-500/[0.07] px-4 py-3 text-xs text-emerald-800 dark:text-emerald-300"
    >
      <CheckCircle2 class="size-4 shrink-0" />
      <span>当前未检测到连接或同步异常。</span>
    </div>

    <!-- Capability Matrix -->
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
