<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'
import type { AccountsResponse, MailRuleExecutionsResponse, MailRuleItem, MailRulesResponse } from '~/types/mail'

const notice = ref('')
const form = reactive({
  name: '',
  status: 'active' as 'active' | 'disabled',
  fromContains: '',
  toContains: '',
  subjectContains: '',
  hasAttachment: 'any',
  addLabelsText: '',
  archive: false,
  markRead: false,
  flag: false,
  assignToAgentAccountId: '',
})

const [
  { data: accountsData },
  { data: rulesData, refresh: refreshRules },
  { data: executionsData, refresh: refreshExecutions },
] = await Promise.all([
  useFetch<AccountsResponse>('/api/accounts', { default: () => ({ accounts: [] }) }),
  useFetch<MailRulesResponse>('/api/rules', { default: () => ({ rules: [] }) }),
  useFetch<MailRuleExecutionsResponse>('/api/rule-executions', { default: () => ({ executions: [] }) }),
])

const dedicatedAgentAccounts = computed(() => accountsData.value?.accounts.filter((account) => account.isAgentDedicated) ?? [])
const rules = computed(() => rulesData.value?.rules ?? [])
const executions = computed(() => executionsData.value?.executions ?? [])

async function createRule() {
  notice.value = ''
  try {
    await $fetch('/api/rules', {
      method: 'POST',
      body: {
        name: form.name,
        status: form.status,
        fromContains: form.fromContains,
        toContains: form.toContains,
        subjectContains: form.subjectContains,
        hasAttachment: form.hasAttachment === 'any' ? null : form.hasAttachment === 'true',
        addLabels: splitLabels(form.addLabelsText),
        archive: form.archive,
        markRead: form.markRead,
        flag: form.flag,
        assignToAgentAccountId: form.assignToAgentAccountId || null,
      },
    })
    Object.assign(form, {
      name: '',
      status: 'active',
      fromContains: '',
      toContains: '',
      subjectContains: '',
      hasAttachment: 'any',
      addLabelsText: '',
      archive: false,
      markRead: false,
      flag: false,
      assignToAgentAccountId: '',
    })
    notice.value = '规则已创建'
    await refreshRules()
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

async function runRules() {
  notice.value = ''
  try {
    const result = await $fetch<{ scanned: number, applied: number }>('/api/rules/run', { method: 'POST' })
    notice.value = `已扫描 ${result.scanned} 封邮件，执行 ${result.applied} 次规则`
    await Promise.all([refreshRules(), refreshExecutions()])
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

async function deleteRule(rule: MailRuleItem) {
  notice.value = ''
  try {
    await $fetch(`/api/rules/${rule.id}`, { method: 'DELETE' })
    notice.value = '规则已删除'
    await Promise.all([refreshRules(), refreshExecutions()])
  } catch (error) {
    notice.value = getErrorMessage(error)
  }
}

function splitLabels(value: string) {
  return value.split(/[,，]/).map((item) => item.trim()).filter(Boolean)
}

function conditionText(rule: MailRuleItem) {
  return [
    rule.fromContains ? `发件人包含 ${rule.fromContains}` : '',
    rule.toContains ? `收件人包含 ${rule.toContains}` : '',
    rule.subjectContains ? `主题包含 ${rule.subjectContains}` : '',
    typeof rule.hasAttachment === 'boolean' ? (rule.hasAttachment ? '有附件' : '无附件') : '',
  ].filter(Boolean).join('；')
}

function actionText(rule: MailRuleItem) {
  return [
    ...rule.addLabels.map((label) => `添加标签 ${label}`),
    rule.archive ? '归档' : '',
    rule.markRead ? '标记已读' : '',
    rule.flag ? '星标' : '',
    rule.assignToAgentAccountId ? `分派到 ${dedicatedAgentAccounts.value.find((account) => account.id === rule.assignToAgentAccountId)?.email ?? '专属 Agent 邮箱'}` : '',
  ].filter(Boolean).join('；')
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
            <h1 class="text-xl font-semibold tracking-tight">标签与规则</h1>
            <p class="text-xs text-muted-foreground">按发件人、主题、收件人和附件状态自动处理邮件。</p>
          </div>
        </div>
        <Button variant="outline" class="h-9 rounded-xl" @click="runRules">手动运行</Button>
      </header>

      <div v-if="notice" class="rounded-xl border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-sm text-indigo-700 dark:text-indigo-300">
        {{ notice }}
      </div>

      <section class="grid gap-4 xl:grid-cols-[420px_1fr]">
        <form class="glass bento-card grid gap-3 p-4" @submit.prevent="createRule">
          <h2 class="text-base font-semibold">创建规则</h2>
          <Input v-model="form.name" class="rounded-xl bg-white/70 dark:bg-white/5" placeholder="规则名称" />
          <Input v-model="form.fromContains" class="rounded-xl bg-white/70 dark:bg-white/5" placeholder="发件人包含" />
          <Input v-model="form.toContains" class="rounded-xl bg-white/70 dark:bg-white/5" placeholder="收件人包含" />
          <Input v-model="form.subjectContains" class="rounded-xl bg-white/70 dark:bg-white/5" placeholder="主题包含" />
          <select v-model="form.hasAttachment" class="h-10 rounded-xl border border-input bg-background px-3 text-sm">
            <option value="any">附件不限</option>
            <option value="true">有附件</option>
            <option value="false">无附件</option>
          </select>
          <Input v-model="form.addLabelsText" class="rounded-xl bg-white/70 dark:bg-white/5" placeholder="添加标签，用逗号分隔" />
          <div class="grid gap-2 text-sm text-muted-foreground">
            <label class="flex items-center gap-2"><input v-model="form.archive" type="checkbox">归档</label>
            <label class="flex items-center gap-2"><input v-model="form.markRead" type="checkbox">标记已读</label>
            <label class="flex items-center gap-2"><input v-model="form.flag" type="checkbox">星标</label>
          </div>
          <select v-model="form.assignToAgentAccountId" class="h-10 rounded-xl border border-input bg-background px-3 text-sm">
            <option value="">不分派到专属 Agent 邮箱</option>
            <option
              v-for="account in dedicatedAgentAccounts"
              :key="account.id"
              :value="account.id"
            >
              分派到 {{ account.displayName || account.email }}
            </option>
          </select>
          <Button class="h-10 rounded-xl" type="submit">保存规则</Button>
        </form>

        <section class="grid gap-4">
          <div class="glass bento-card p-4">
            <div class="mb-3 flex items-center justify-between gap-3">
              <h2 class="text-base font-semibold">规则列表</h2>
              <Badge variant="secondary">{{ rules.length }}</Badge>
            </div>
            <div v-if="!rules.length" class="py-8 text-center text-sm text-muted-foreground">暂无规则</div>
            <div v-else class="divide-y divide-border">
              <div v-for="rule in rules" :key="rule.id" class="flex items-start justify-between gap-3 py-3">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-medium">{{ rule.name }}</span>
                    <Badge variant="secondary" class="text-[10px]">{{ rule.status === 'active' ? '启用' : '停用' }}</Badge>
                    <Badge variant="outline" class="text-[10px]">执行 {{ rule.executionCount ?? 0 }}</Badge>
                  </div>
                  <div class="mt-1 text-xs text-muted-foreground">{{ conditionText(rule) }}</div>
                  <div class="mt-1 text-xs text-muted-foreground">{{ actionText(rule) }}</div>
                </div>
                <Button variant="ghost" class="h-8 rounded-xl text-xs text-red-600 hover:text-red-700" @click="deleteRule(rule)">删除</Button>
              </div>
            </div>
          </div>

          <div class="glass bento-card p-4">
            <div class="mb-3 flex items-center justify-between gap-3">
              <h2 class="text-base font-semibold">执行日志</h2>
              <Badge variant="secondary">{{ executions.length }}</Badge>
            </div>
            <div v-if="!executions.length" class="py-8 text-center text-sm text-muted-foreground">暂无执行日志</div>
            <div v-else class="divide-y divide-border">
              <div v-for="execution in executions" :key="execution.id" class="py-3">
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
        </section>
      </section>
    </main>
  </div>
</template>
