<script setup lang="ts">
import { BellRing, ChevronLeft, Plus, Trash2 } from 'lucide-vue-next'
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
  subviewChange: [active: boolean]
}>()

const activeTab = ref<'rules' | 'logs'>('rules')
const showCreate = ref(false)

watch(showCreate, (active) => {
  emit('subviewChange', active)
})

function handleSubmit() {
  emit('create')
  showCreate.value = false
  activeTab.value = 'rules'
}

function accountLabel(accountId?: string | null) {
  if (!accountId) return '全部邮箱'
  return props.accounts.find((account) => account.id === accountId)?.email ?? '指定邮箱'
}

function conditionText(rule: NotificationRuleItem) {
  return [
    rule.accountId ? accountLabel(rule.accountId) : '',
    rule.fromContains ? `发件人含 ${rule.fromContains}` : '',
    rule.subjectContains ? `主题含 ${rule.subjectContains}` : '',
    rule.keyword ? `关键词 ${rule.keyword}` : '',
  ].filter(Boolean).join(' · ') || '全部新邮件'
}

function channelText(rule: NotificationRuleItem) {
  return [rule.browserEnabled ? '浏览器通知' : '', rule.webhookUrl ? 'Webhook' : ''].filter(Boolean).join(' + ') || '未配置渠道'
}

function statusLabel(log: NotificationLogItem) {
  if (log.status === 'sent') return '已发送'
  if (log.status === 'matched') return '已匹配'
  return '失败'
}
</script>

<template>
  <section class="flex flex-col gap-5">
    <div v-if="props.notice" class="rounded-xl border border-blue-500/20 bg-blue-500/10 px-3.5 py-2.5 text-xs text-blue-700 dark:text-blue-300">
      {{ props.notice }}
    </div>

    <!-- Drill-in Create Form -->
    <template v-if="showCreate">
      <div>
        <button
          type="button"
          class="mb-2 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          @click="showCreate = false"
        >
          <ChevronLeft class="size-4" />
          返回通知列表
        </button>
        <h2 class="text-[18px] font-semibold tracking-tight text-foreground">新建通知策略</h2>
        <p class="mt-0.5 text-xs text-muted-foreground">按邮箱、发件人或关键词触发桌面提醒与 Webhook 推送</p>
      </div>

      <form class="flex flex-col gap-5" @submit.prevent="handleSubmit">
        <div class="grid gap-2">
          <div class="px-1 text-xs font-medium text-muted-foreground">触发条件</div>
          <div class="lumina-inset-group grid gap-3.5 rounded-[13px] p-4">
            <div class="grid gap-3.5 sm:grid-cols-2">
              <label class="grid gap-1.5">
                <span class="text-xs font-medium text-foreground/85">规则名称</span>
                <Input v-model="props.form.name" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]" placeholder="例如：VIP 客户提醒" required />
              </label>
              <label class="grid gap-1.5">
                <span class="text-xs font-medium text-foreground/85">监听邮箱</span>
                <select v-model="props.form.accountId" class="h-9 rounded-[9px] border border-input bg-[var(--lumina-sheet)] px-2.5 text-[13px] text-foreground">
                  <option value="">全部邮箱</option>
                  <option v-for="account in props.accounts" :key="account.id" :value="account.id">{{ account.email }}</option>
                </select>
              </label>
            </div>

            <div class="grid gap-3.5 sm:grid-cols-2">
              <label class="grid gap-1.5">
                <span class="text-xs font-medium text-foreground/85">发件人包含</span>
                <Input v-model="props.form.fromContains" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]" placeholder="可选，例如：@client.com" />
              </label>
              <label class="grid gap-1.5">
                <span class="text-xs font-medium text-foreground/85">主题包含</span>
                <Input v-model="props.form.subjectContains" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]" placeholder="可选，例如：紧急 / 告警" />
              </label>
            </div>

            <label class="grid gap-1.5">
              <span class="text-xs font-medium text-foreground/85">主题或摘要关键词</span>
              <Input v-model="props.form.keyword" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]" placeholder="可选，匹配任意关键词" />
            </label>
          </div>
        </div>

        <div class="grid gap-2">
          <div class="px-1 text-xs font-medium text-muted-foreground">通知渠道</div>
          <div class="lumina-inset-group divide-y divide-border/60 rounded-[13px]">
            <div class="flex items-center justify-between gap-4 px-4 py-3.5">
              <div>
                <div class="text-[13px] font-medium text-foreground">浏览器桌面通知</div>
                <div class="text-xs text-muted-foreground">收到匹配新邮件时在系统右上角弹出提醒</div>
              </div>
              <button
                type="button"
                role="switch"
                :aria-checked="props.form.browserEnabled"
                class="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors"
                :class="props.form.browserEnabled ? 'bg-primary' : 'bg-black/15 dark:bg-white/20'"
                @click="props.form.browserEnabled = !props.form.browserEnabled"
              >
                <span class="pointer-events-none mt-0.5 inline-block size-4 rounded-full bg-white shadow-sm transition-transform dark:bg-zinc-950" :class="props.form.browserEnabled ? 'translate-x-[18px]' : 'translate-x-0.5'" />
              </button>
            </div>

            <div class="p-4">
              <label class="grid gap-1.5">
                <span class="text-xs font-medium text-foreground/85">Webhook URL（可选）</span>
                <Input v-model="props.form.webhookUrl" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]" placeholder="https://open.feishu.cn/open-apis/bot/v2/hook/..." />
              </label>
            </div>
          </div>
        </div>

        <div class="flex items-center justify-end gap-2">
          <button type="button" class="h-9 rounded-[9px] px-3.5 text-xs font-medium text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]" @click="showCreate = false">
            取消
          </button>
          <button type="submit" class="inline-flex h-9 items-center rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90">
            保存通知策略
          </button>
        </div>
      </form>
    </template>

    <!-- Main Tabbed Overview -->
    <template v-else>
      <div class="flex flex-wrap items-end justify-between gap-3 border-b border-border/70">
        <div class="flex items-center gap-5">
          <button
            type="button"
            class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
            :class="activeTab === 'rules' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
            @click="activeTab = 'rules'"
          >
            通知规则
            <span class="ml-1 tabular-nums text-muted-foreground">{{ props.rules.length }}</span>
          </button>
          <button
            type="button"
            class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
            :class="activeTab === 'logs' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
            @click="activeTab = 'logs'"
          >
            通知日志
            <span class="ml-1 tabular-nums text-muted-foreground">{{ props.logs.length }}</span>
          </button>
        </div>

        <div class="mb-2 flex items-center gap-2">
          <button
            type="button"
            class="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border/80 bg-[var(--lumina-sheet)] px-3 text-xs font-medium text-foreground transition-colors hover:bg-black/[0.035] dark:hover:bg-white/[0.05]"
            @click="emit('requestPermission')"
          >
            <BellRing class="size-3.5" />
            授权桌面通知
          </button>
          <button
            type="button"
            class="inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
            @click="showCreate = true"
          >
            <Plus class="size-3.5" />
            新建通知
          </button>
        </div>
      </div>

      <!-- Notification Rules -->
      <template v-if="activeTab === 'rules'">
        <div v-if="props.rules.length" class="lumina-inset-group divide-y divide-border/60 overflow-hidden rounded-[13px]">
          <div v-for="rule in props.rules" :key="rule.id" class="flex items-center justify-between gap-4 px-4 py-3.5">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-[13.5px] font-medium text-foreground">{{ rule.name }}</span>
                <span class="rounded-full bg-black/[0.06] px-2 py-0.5 text-[10.5px] text-muted-foreground dark:bg-white/[0.08]">
                  {{ channelText(rule) }}
                </span>
              </div>
              <div class="mt-1 text-xs text-muted-foreground">{{ conditionText(rule) }}</div>
              <div v-if="rule.webhookUrl" class="mt-0.5 truncate text-xs text-muted-foreground/80">{{ rule.webhookUrl }}</div>
            </div>
            <button
              type="button"
              class="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-600"
              title="删除规则"
              @click="emit('delete', rule)"
            >
              <Trash2 class="size-3.5" />
            </button>
          </div>
        </div>

        <div v-else class="lumina-inset-group rounded-[13px] px-6 py-12 text-center">
          <div class="text-sm font-medium text-foreground">暂无通知策略</div>
          <p class="mt-1 text-xs text-muted-foreground">设置重要发件人或关键词，第一时间收到桌面或 Webhook 提醒</p>
          <button
            type="button"
            class="mt-4 inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground"
            @click="showCreate = true"
          >
            <Plus class="size-3.5" />
            新建第一条通知
          </button>
        </div>
      </template>

      <!-- Notification Logs -->
      <template v-else>
        <div v-if="props.logs.length" class="lumina-inset-group divide-y divide-border/60 overflow-hidden rounded-[13px]">
          <div v-for="log in props.logs" :key="log.id" class="px-4 py-3">
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-2">
                <span class="font-medium text-foreground">{{ log.ruleName }}</span>
                <span class="rounded bg-black/[0.05] px-1.5 py-0.5 text-[10.5px] text-muted-foreground dark:bg-white/[0.08]">
                  {{ log.channel }} · {{ statusLabel(log) }}
                </span>
              </div>
              <span class="tabular-nums text-muted-foreground">{{ new Date(log.createdAt).toLocaleString('zh-CN') }}</span>
            </div>
            <div class="mt-1 truncate text-xs text-muted-foreground">{{ log.emailFromAddress }} · {{ log.emailSubject }}</div>
            <div v-if="log.errorSummary" class="mt-1 text-xs text-red-600 dark:text-red-300">{{ log.errorSummary }}</div>
          </div>
        </div>
        <div v-else class="lumina-inset-group rounded-[13px] px-6 py-12 text-center text-xs text-muted-foreground">
          暂无通知日志
        </div>
      </template>
    </template>
  </section>
</template>
