<script setup lang="ts">
import type { AccountSummary, NotificationLogItem, NotificationRuleItem } from '~/types/mail'

const props = defineProps<{
  form: {
    name: string
    status: 'active' | 'disabled'
    accountId: string
    fromContains: string
    subjectContains: string
    keyword: string
    browserEnabled: boolean
    webhookUrl: string
  }
  accounts: AccountSummary[]
  rules: NotificationRuleItem[]
  logs: NotificationLogItem[]
  notice: string
}>()

const emit = defineEmits<{
  create: []
  requestPermission: []
  delete: [rule: NotificationRuleItem]
}>()

function accountLabel(accountId?: string | null) {
  if (!accountId) return '全部邮箱'
  return props.accounts.find((account) => account.id === accountId)?.email ?? '指定邮箱'
}

function conditionText(rule: NotificationRuleItem) {
  return [
    rule.accountId ? accountLabel(rule.accountId) : '',
    rule.fromContains ? `发件人包含 ${rule.fromContains}` : '',
    rule.subjectContains ? `主题包含 ${rule.subjectContains}` : '',
    rule.keyword ? `关键词 ${rule.keyword}` : '',
  ].filter(Boolean).join('；') || '全部新邮件'
}

function channelText(rule: NotificationRuleItem) {
  return [rule.browserEnabled ? '浏览器' : '', rule.webhookUrl ? 'Webhook' : ''].filter(Boolean).join(' / ') || '未配置'
}

function statusLabel(log: NotificationLogItem) {
  if (log.status === 'sent') return '已发送'
  if (log.status === 'matched') return '已匹配'
  return '失败'
}
</script>

<template>
  <section class="grid gap-4 xl:grid-cols-[360px_1fr]">
    <form class="rounded-lg border border-border bg-background p-4" @submit.prevent="emit('create')">
      <div class="flex items-center justify-between gap-3">
        <h3 class="text-sm font-semibold">创建通知规则</h3>
        <Button variant="outline" class="h-8 rounded-lg text-xs" type="button" @click="emit('requestPermission')">允许通知</Button>
      </div>
      <div v-if="props.notice" class="mt-3 rounded-md border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-700 dark:text-indigo-300">{{ props.notice }}</div>
      <div class="mt-4 grid gap-3">
        <Input v-model="props.form.name" class="h-10" placeholder="规则名称" />
        <select v-model="props.form.accountId" class="h-10 rounded-md border border-input bg-background px-3 text-sm">
          <option value="">全部邮箱</option>
          <option v-for="account in props.accounts" :key="account.id" :value="account.id">{{ account.email }}</option>
        </select>
        <Input v-model="props.form.fromContains" class="h-10" placeholder="发件人包含" />
        <Input v-model="props.form.subjectContains" class="h-10" placeholder="主题包含" />
        <Input v-model="props.form.keyword" class="h-10" placeholder="主题或摘要关键词" />
        <Input v-model="props.form.webhookUrl" class="h-10" placeholder="Webhook URL" />
        <label class="flex items-center gap-2 text-sm text-muted-foreground"><input v-model="props.form.browserEnabled" type="checkbox"><span>浏览器通知</span></label>
        <Button class="h-10 rounded-lg" type="submit">保存通知规则</Button>
      </div>
    </form>

    <div class="grid gap-4">
      <div class="rounded-lg border border-border bg-background p-4">
        <div class="mb-3 flex items-center justify-between gap-3"><h3 class="text-sm font-semibold">通知规则</h3><Badge variant="secondary">{{ props.rules.length }}</Badge></div>
        <div v-if="!props.rules.length" class="py-8 text-center text-sm text-muted-foreground">暂无通知规则</div>
        <div v-else class="divide-y divide-border">
          <div v-for="rule in props.rules" :key="rule.id" class="flex items-start justify-between gap-3 py-3">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2"><span class="font-medium">{{ rule.name }}</span><Badge variant="secondary" class="text-[10px]">{{ rule.status === 'active' ? '启用' : '停用' }}</Badge><Badge variant="outline" class="text-[10px]">{{ channelText(rule) }}</Badge></div>
              <div class="mt-1 text-xs text-muted-foreground">{{ conditionText(rule) }}</div>
              <div v-if="rule.webhookUrl" class="mt-1 truncate text-xs text-muted-foreground">{{ rule.webhookUrl }}</div>
            </div>
            <Button variant="ghost" class="h-8 rounded-lg text-xs text-red-600 hover:text-red-700" @click="emit('delete', rule)">删除</Button>
          </div>
        </div>
      </div>

      <div class="rounded-lg border border-border bg-background p-4">
        <div class="mb-3 flex items-center justify-between gap-3"><h3 class="text-sm font-semibold">通知日志</h3><Badge variant="secondary">{{ props.logs.length }}</Badge></div>
        <div v-if="!props.logs.length" class="py-8 text-center text-sm text-muted-foreground">暂无通知日志</div>
        <div v-else class="divide-y divide-border">
          <div v-for="log in props.logs" :key="log.id" class="py-3">
            <div class="flex flex-wrap items-center gap-2 text-sm"><span class="font-medium">{{ log.ruleName }}</span><Badge variant="secondary" class="text-[10px]">{{ log.channel }}</Badge><Badge variant="outline" class="text-[10px]">{{ statusLabel(log) }}</Badge><span class="text-muted-foreground">{{ new Date(log.createdAt).toLocaleString('zh-CN') }}</span></div>
            <div class="mt-1 truncate text-xs text-muted-foreground">{{ log.emailFromAddress }} / {{ log.emailSubject }}</div>
            <div v-if="log.errorSummary" class="mt-1 text-xs text-red-600 dark:text-red-300">{{ log.errorSummary }}</div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
