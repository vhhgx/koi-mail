<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'
import type { AccountsResponse, NotificationLogItem, NotificationLogsResponse, NotificationRuleItem, NotificationRulesResponse } from '~/types/mail'

const notice = ref('')
const form = reactive({
  name: '',
  status: 'active' as 'active' | 'disabled',
  accountId: '',
  fromContains: '',
  subjectContains: '',
  keyword: '',
  browserEnabled: true,
  webhookUrl: '',
})

const [
  { data: accountsData },
  { data: rulesData, refresh: refreshRules },
  { data: logsData, refresh: refreshLogs },
] = await Promise.all([
  useFetch<AccountsResponse>('/api/accounts', { default: () => ({ accounts: [] }) }),
  useFetch<NotificationRulesResponse>('/api/notifications/rules', { default: () => ({ rules: [] }) }),
  useFetch<NotificationLogsResponse>('/api/notifications/logs', { default: () => ({ logs: [] }) }),
])

const accounts = computed(() => accountsData.value?.accounts ?? [])
const rules = computed(() => rulesData.value?.rules ?? [])
const logs = computed(() => logsData.value?.logs ?? [])

async function createRule() {
  notice.value = ''
  try {
    await $fetch('/api/notifications/rules', {
      method: 'POST',
      body: {
        name: form.name,
        status: form.status,
        accountId: form.accountId || null,
        fromContains: form.fromContains,
        subjectContains: form.subjectContains,
        keyword: form.keyword,
        browserEnabled: form.browserEnabled,
        webhookUrl: form.webhookUrl,
      },
    })
    Object.assign(form, {
      name: '',
      status: 'active',
      accountId: '',
      fromContains: '',
      subjectContains: '',
      keyword: '',
      browserEnabled: true,
      webhookUrl: '',
    })
    notice.value = '通知规则已创建'
    await refreshRules()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

async function deleteRule(rule: NotificationRuleItem) {
  notice.value = ''
  try {
    await $fetch(`/api/notifications/rules/${rule.id}`, { method: 'DELETE' })
    notice.value = '通知规则已删除'
    await Promise.all([refreshRules(), refreshLogs()])
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

function requestBrowserPermission() {
  if (!import.meta.client || !('Notification' in window)) {
    notice.value = '当前浏览器不支持通知'
    return
  }
  Notification.requestPermission()
    .then((permission) => {
      notice.value = permission === 'granted' ? '浏览器通知已允许' : '浏览器通知未允许'
    })
    .catch(() => {
      notice.value = '浏览器通知授权失败'
    })
}

function accountLabel(accountId?: string | null) {
  if (!accountId) return '全部邮箱'
  return accounts.value.find((account) => account.id === accountId)?.email ?? '指定邮箱'
}

function conditionText(rule: NotificationRuleItem) {
  return [
    rule.accountId ? accountLabel(rule.accountId) : '',
    rule.fromContains ? `发件人包含 ${rule.fromContains}` : '',
    rule.subjectContains ? `主题包含 ${rule.subjectContains}` : '',
    rule.keyword ? `关键词 ${rule.keyword}` : '',
  ].filter(Boolean).join('；')
}

function channelText(rule: NotificationRuleItem) {
  return [
    rule.browserEnabled ? '浏览器' : '',
    rule.webhookUrl ? 'Webhook' : '',
  ].filter(Boolean).join(' / ')
}

function statusLabel(log: NotificationLogItem) {
  if (log.status === 'sent') return '已发送'
  if (log.status === 'matched') return '已匹配'
  return '失败'
}

function getErrorMessage(error: unknown) {
  if (error && typeof error === 'object' && 'data' in error) {
    const data = (error as { data?: { statusMessage?: string, message?: string } }).data
    return data?.statusMessage || data?.message || '操作失败'
  }
  if (error instanceof Error) return error.message
  return '操作失败'
}
</script>

<template>
  <div class="min-h-screen bg-slate-50 text-foreground transition-colors duration-300 dark:bg-[#080808]">
    <main class="mx-auto flex min-h-screen w-full max-w-[1400px] flex-col gap-4 p-4 sm:p-6 lg:p-8">
      <header class="glass bento-card flex items-center justify-between gap-3 p-4">
        <div class="flex items-center gap-3">
          <Button as="a" href="/" variant="ghost" size="icon" class="h-9 w-9 rounded-xl">
            <ArrowLeft class="h-4 w-4" />
          </Button>
          <div>
            <h1 class="text-xl font-semibold tracking-tight">通知</h1>
            <p class="text-xs text-muted-foreground">按邮箱、发件人、主题和关键词触发浏览器通知或 Webhook。</p>
          </div>
        </div>
        <Button variant="outline" class="h-9 rounded-xl" @click="requestBrowserPermission">允许浏览器通知</Button>
      </header>

      <div v-if="notice" class="rounded-xl border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-sm text-indigo-700 dark:text-indigo-300">
        {{ notice }}
      </div>

      <section class="grid gap-4 xl:grid-cols-[420px_1fr]">
        <form class="glass bento-card grid gap-3 p-4" @submit.prevent="createRule">
          <h2 class="text-base font-semibold">创建通知规则</h2>
          <Input v-model="form.name" class="rounded-xl bg-white/70 dark:bg-white/5" placeholder="规则名称" />
          <select v-model="form.accountId" class="h-10 rounded-xl border border-input bg-background px-3 text-sm">
            <option value="">全部邮箱</option>
            <option v-for="account in accounts" :key="account.id" :value="account.id">{{ account.email }}</option>
          </select>
          <Input v-model="form.fromContains" class="rounded-xl bg-white/70 dark:bg-white/5" placeholder="发件人包含" />
          <Input v-model="form.subjectContains" class="rounded-xl bg-white/70 dark:bg-white/5" placeholder="主题包含" />
          <Input v-model="form.keyword" class="rounded-xl bg-white/70 dark:bg-white/5" placeholder="主题或摘要关键词" />
          <Input v-model="form.webhookUrl" class="rounded-xl bg-white/70 dark:bg-white/5" placeholder="Webhook URL" />
          <label class="flex items-center gap-2 text-sm text-muted-foreground">
            <input v-model="form.browserEnabled" type="checkbox">
            <span>浏览器通知</span>
          </label>
          <Button class="h-10 rounded-xl" type="submit">保存通知规则</Button>
        </form>

        <section class="grid gap-4">
          <div class="glass bento-card p-4">
            <div class="mb-3 flex items-center justify-between gap-3">
              <h2 class="text-base font-semibold">通知规则</h2>
              <Badge variant="secondary">{{ rules.length }}</Badge>
            </div>
            <div v-if="!rules.length" class="py-8 text-center text-sm text-muted-foreground">暂无通知规则</div>
            <div v-else class="divide-y divide-border">
              <div v-for="rule in rules" :key="rule.id" class="flex items-start justify-between gap-3 py-3">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-medium">{{ rule.name }}</span>
                    <Badge variant="secondary" class="text-[10px]">{{ rule.status === 'active' ? '启用' : '停用' }}</Badge>
                    <Badge variant="outline" class="text-[10px]">{{ channelText(rule) }}</Badge>
                  </div>
                  <div class="mt-1 text-xs text-muted-foreground">{{ conditionText(rule) }}</div>
                  <div v-if="rule.webhookUrl" class="mt-1 truncate text-xs text-muted-foreground">{{ rule.webhookUrl }}</div>
                </div>
                <Button variant="ghost" class="h-8 rounded-xl text-xs text-red-600 hover:text-red-700" @click="deleteRule(rule)">删除</Button>
              </div>
            </div>
          </div>

          <div class="glass bento-card p-4">
            <div class="mb-3 flex items-center justify-between gap-3">
              <h2 class="text-base font-semibold">通知日志</h2>
              <Badge variant="secondary">{{ logs.length }}</Badge>
            </div>
            <div v-if="!logs.length" class="py-8 text-center text-sm text-muted-foreground">暂无通知日志</div>
            <div v-else class="divide-y divide-border">
              <div v-for="log in logs" :key="log.id" class="py-3">
                <div class="flex flex-wrap items-center gap-2 text-sm">
                  <span class="font-medium">{{ log.ruleName }}</span>
                  <Badge variant="secondary" class="text-[10px]">{{ log.channel }}</Badge>
                  <Badge variant="outline" class="text-[10px]">{{ statusLabel(log) }}</Badge>
                  <span class="text-muted-foreground">{{ new Date(log.createdAt).toLocaleString('zh-CN') }}</span>
                </div>
                <div class="mt-1 truncate text-xs text-muted-foreground">{{ log.emailFromAddress }} / {{ log.emailSubject }}</div>
                <div v-if="log.errorSummary" class="mt-1 text-xs text-red-600 dark:text-red-300">{{ log.errorSummary }}</div>
              </div>
            </div>
          </div>
        </section>
      </section>
    </main>
  </div>
</template>
