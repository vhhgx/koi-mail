<script setup lang="ts">
import type { AccountSummary, MailRuleExecutionItem, MailRuleItem } from '~/types/mail'

const props = defineProps<{
  form: {
    name: string
    status: 'active' | 'disabled'
    fromContains: string
    toContains: string
    subjectContains: string
    hasAttachment: string
    addLabelsText: string
    archive: boolean
    markRead: boolean
    flag: boolean
    assignToAgentAccountId: string
  }
  accounts: AccountSummary[]
  rules: MailRuleItem[]
  executions: MailRuleExecutionItem[]
  notice: string
}>()

const emit = defineEmits<{
  create: []
  run: []
  delete: [rule: MailRuleItem]
}>()

function conditionText(rule: MailRuleItem) {
  return [
    rule.fromContains ? `发件人包含 ${rule.fromContains}` : '',
    rule.toContains ? `收件人包含 ${rule.toContains}` : '',
    rule.subjectContains ? `主题包含 ${rule.subjectContains}` : '',
    typeof rule.hasAttachment === 'boolean' ? (rule.hasAttachment ? '有附件' : '无附件') : '',
  ].filter(Boolean).join('；') || '无条件'
}

function actionText(rule: MailRuleItem) {
  return [
    ...rule.addLabels.map((label) => `添加标签 ${label}`),
    rule.archive ? '归档' : '',
    rule.markRead ? '标记已读' : '',
    rule.flag ? '星标' : '',
    rule.assignToAgentAccountId
      ? `分派到 ${props.accounts.find((account) => account.id === rule.assignToAgentAccountId)?.email ?? '专属 Agent 邮箱'}`
      : '',
  ].filter(Boolean).join('；') || '无动作'
}
</script>

<template>
  <section class="grid gap-4 xl:grid-cols-[360px_1fr]">
    <form class="rounded-lg border border-border bg-background p-4" @submit.prevent="emit('create')">
      <div class="flex items-center justify-between gap-3">
        <h3 class="text-sm font-semibold">创建规则</h3>
        <Button variant="outline" class="h-8 rounded-lg text-xs" type="button" @click="emit('run')">手动运行</Button>
      </div>
      <div v-if="props.notice" class="mt-3 rounded-md border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-700 dark:text-indigo-300">{{ props.notice }}</div>
      <div class="mt-4 grid gap-3">
        <Input v-model="props.form.name" class="h-10" placeholder="规则名称" />
        <Input v-model="props.form.fromContains" class="h-10" placeholder="发件人包含" />
        <Input v-model="props.form.toContains" class="h-10" placeholder="收件人包含" />
        <Input v-model="props.form.subjectContains" class="h-10" placeholder="主题包含" />
        <select v-model="props.form.hasAttachment" class="h-10 rounded-md border border-input bg-background px-3 text-sm">
          <option value="any">附件不限</option>
          <option value="true">有附件</option>
          <option value="false">无附件</option>
        </select>
        <Input v-model="props.form.addLabelsText" class="h-10" placeholder="添加标签，用逗号分隔" />
        <div class="grid gap-2 text-sm text-muted-foreground">
          <label class="flex items-center gap-2"><input v-model="props.form.archive" type="checkbox">归档</label>
          <label class="flex items-center gap-2"><input v-model="props.form.markRead" type="checkbox">标记已读</label>
          <label class="flex items-center gap-2"><input v-model="props.form.flag" type="checkbox">星标</label>
        </div>
        <select v-model="props.form.assignToAgentAccountId" class="h-10 rounded-md border border-input bg-background px-3 text-sm">
          <option value="">不分派到专属 Agent 邮箱</option>
          <option v-for="account in props.accounts" :key="account.id" :value="account.id">分派到 {{ account.displayName || account.email }}</option>
        </select>
        <Button class="h-10 rounded-lg" type="submit">保存规则</Button>
      </div>
    </form>

    <div class="grid gap-4">
      <div class="rounded-lg border border-border bg-background p-4">
        <div class="mb-3 flex items-center justify-between gap-3">
          <h3 class="text-sm font-semibold">规则列表</h3>
          <Badge variant="secondary">{{ props.rules.length }}</Badge>
        </div>
        <div v-if="!props.rules.length" class="py-8 text-center text-sm text-muted-foreground">暂无规则</div>
        <div v-else class="divide-y divide-border">
          <div v-for="rule in props.rules" :key="rule.id" class="flex items-start justify-between gap-3 py-3">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-medium">{{ rule.name }}</span>
                <Badge variant="secondary" class="text-[10px]">{{ rule.status === 'active' ? '启用' : '停用' }}</Badge>
                <Badge variant="outline" class="text-[10px]">执行 {{ rule.executionCount ?? 0 }}</Badge>
              </div>
              <div class="mt-1 text-xs text-muted-foreground">{{ conditionText(rule) }}</div>
              <div class="mt-1 text-xs text-muted-foreground">{{ actionText(rule) }}</div>
            </div>
            <Button variant="ghost" class="h-8 rounded-lg text-xs text-red-600 hover:text-red-700" @click="emit('delete', rule)">删除</Button>
          </div>
        </div>
      </div>

      <div class="rounded-lg border border-border bg-background p-4">
        <div class="mb-3 flex items-center justify-between gap-3">
          <h3 class="text-sm font-semibold">执行日志</h3>
          <Badge variant="secondary">{{ props.executions.length }}</Badge>
        </div>
        <div v-if="!props.executions.length" class="py-8 text-center text-sm text-muted-foreground">暂无执行日志</div>
        <div v-else class="divide-y divide-border">
          <div v-for="execution in props.executions" :key="execution.id" class="py-3">
            <div class="flex flex-wrap items-center gap-2 text-sm">
              <span class="font-medium">{{ execution.ruleName }}</span>
              <span class="text-muted-foreground">{{ new Date(execution.matchedAt).toLocaleString('zh-CN') }}</span>
            </div>
            <div class="mt-1 truncate text-xs text-muted-foreground">{{ execution.emailFromAddress }} / {{ execution.emailSubject }}</div>
            <div class="mt-1 flex flex-wrap gap-1">
              <Badge v-for="action in execution.actions" :key="action" variant="secondary" class="text-[10px]">{{ action }}</Badge>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
