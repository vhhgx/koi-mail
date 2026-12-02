<script setup lang="ts">
import { ChevronLeft, Play, Plus, Trash2 } from 'lucide-vue-next'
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

function conditionText(rule: MailRuleItem) {
  return [
    rule.fromContains ? `发件人含 ${rule.fromContains}` : '',
    rule.toContains ? `收件人含 ${rule.toContains}` : '',
    rule.subjectContains ? `主题含 ${rule.subjectContains}` : '',
    typeof rule.hasAttachment === 'boolean' ? (rule.hasAttachment ? '有附件' : '无附件') : '',
  ].filter(Boolean).join(' · ') || '匹配全部邮件'
}

function actionText(rule: MailRuleItem) {
  return [
    ...rule.addLabels.map((label) => `标签:${label}`),
    rule.archive ? '归档' : '',
    rule.markRead ? '标记已读' : '',
    rule.flag ? '星标' : '',
    rule.assignToAgentAccountId
      ? `分派至 ${props.accounts.find((account) => account.id === rule.assignToAgentAccountId)?.email ?? 'Agent 邮箱'}`
      : '',
  ].filter(Boolean).join(' · ') || '无动作'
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
          返回规则列表
        </button>
        <h2 class="text-[18px] font-semibold tracking-tight text-foreground">新建自动化规则</h2>
        <p class="mt-0.5 text-xs text-muted-foreground">设置邮件匹配条件与命中后自动执行的动作</p>
      </div>

      <form class="flex flex-col gap-5" @submit.prevent="handleSubmit">
        <div class="grid gap-2">
          <div class="px-1 text-xs font-medium text-muted-foreground">匹配条件</div>
          <div class="lumina-inset-group grid gap-3.5 rounded-[13px] p-4">
            <div class="grid gap-3.5 sm:grid-cols-2">
              <label class="grid gap-1.5">
                <span class="text-xs font-medium text-foreground/85">规则名称</span>
                <Input v-model="props.form.name" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]" placeholder="例如：自动归档账单邮件" required />
              </label>
              <label class="grid gap-1.5">
                <span class="text-xs font-medium text-foreground/85">附件条件</span>
                <Select v-model="props.form.hasAttachment">
                  <SelectTrigger class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]">
                    <span>{{ props.form.hasAttachment === 'true' ? '仅含附件' : props.form.hasAttachment === 'false' ? '不含附件' : '附件不限' }}</span>
                  </SelectTrigger>
                  <SelectContent class="rounded-xl">
                    <SelectItem value="any" class="cursor-pointer rounded-lg text-xs">附件不限</SelectItem>
                    <SelectItem value="true" class="cursor-pointer rounded-lg text-xs">仅含附件</SelectItem>
                    <SelectItem value="false" class="cursor-pointer rounded-lg text-xs">不含附件</SelectItem>
                  </SelectContent>
                </Select>
              </label>
            </div>

            <div class="grid gap-3.5 sm:grid-cols-2">
              <label class="grid gap-1.5">
                <span class="text-xs font-medium text-foreground/85">发件人包含</span>
                <Input v-model="props.form.fromContains" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]" placeholder="例如：billing@stripe.com" />
              </label>
              <label class="grid gap-1.5">
                <span class="text-xs font-medium text-foreground/85">收件人包含</span>
                <Input v-model="props.form.toContains" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]" placeholder="指定收件邮箱（可选）" />
              </label>
            </div>

            <label class="grid gap-1.5">
              <span class="text-xs font-medium text-foreground/85">主题包含</span>
              <Input v-model="props.form.subjectContains" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]" placeholder="关键词，例如：发票 / Receipt" />
            </label>
          </div>
        </div>

        <div class="grid gap-2">
          <div class="px-1 text-xs font-medium text-muted-foreground">命中后执行动作</div>
          <div class="lumina-inset-group divide-y divide-border/60 rounded-[13px]">
            <div class="flex items-center justify-between gap-4 px-4 py-3">
              <div>
                <div class="text-[13px] font-medium text-foreground">自动归档</div>
                <div class="text-xs text-muted-foreground">移出收件箱，保留在归档目录</div>
              </div>
              <button
                type="button"
                role="switch"
                :aria-checked="props.form.archive"
                class="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors"
                :class="props.form.archive ? 'bg-primary' : 'bg-black/15 dark:bg-white/20'"
                @click="props.form.archive = !props.form.archive"
              >
                <span class="pointer-events-none mt-0.5 inline-block size-4 rounded-full bg-white shadow-sm transition-transform dark:bg-zinc-950" :class="props.form.archive ? 'translate-x-[18px]' : 'translate-x-0.5'" />
              </button>
            </div>

            <div class="flex items-center justify-between gap-4 px-4 py-3">
              <div>
                <div class="text-[13px] font-medium text-foreground">自动标记已读</div>
                <div class="text-xs text-muted-foreground">不计入未读角标提醒</div>
              </div>
              <button
                type="button"
                role="switch"
                :aria-checked="props.form.markRead"
                class="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors"
                :class="props.form.markRead ? 'bg-primary' : 'bg-black/15 dark:bg-white/20'"
                @click="props.form.markRead = !props.form.markRead"
              >
                <span class="pointer-events-none mt-0.5 inline-block size-4 rounded-full bg-white shadow-sm transition-transform dark:bg-zinc-950" :class="props.form.markRead ? 'translate-x-[18px]' : 'translate-x-0.5'" />
              </button>
            </div>

            <div class="flex items-center justify-between gap-4 px-4 py-3">
              <div>
                <div class="text-[13px] font-medium text-foreground">自动标为星标</div>
                <div class="text-xs text-muted-foreground">重要邮件自动加入星标视图</div>
              </div>
              <button
                type="button"
                role="switch"
                :aria-checked="props.form.flag"
                class="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors"
                :class="props.form.flag ? 'bg-primary' : 'bg-black/15 dark:bg-white/20'"
                @click="props.form.flag = !props.form.flag"
              >
                <span class="pointer-events-none mt-0.5 inline-block size-4 rounded-full bg-white shadow-sm transition-transform dark:bg-zinc-950" :class="props.form.flag ? 'translate-x-[18px]' : 'translate-x-0.5'" />
              </button>
            </div>

            <div class="grid gap-3.5 p-4 sm:grid-cols-2">
              <label class="grid gap-1.5">
                <span class="text-xs font-medium text-foreground/85">添加标签</span>
                <Input v-model="props.form.addLabelsText" class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]" placeholder="多个标签用逗号分隔" />
              </label>
              <label class="grid gap-1.5">
                <span class="text-xs font-medium text-foreground/85">分派到专属 Agent 邮箱</span>
                <select v-model="props.form.assignToAgentAccountId" class="h-9 rounded-[9px] border border-input bg-[var(--lumina-sheet)] px-2.5 text-[13px] text-foreground">
                  <option value="">不分派</option>
                  <option v-for="account in props.accounts" :key="account.id" :value="account.id">
                    {{ account.displayName || account.email }}
                  </option>
                </select>
              </label>
            </div>
          </div>
        </div>

        <div class="flex items-center justify-end gap-2">
          <button type="button" class="h-9 rounded-[9px] px-3.5 text-xs font-medium text-muted-foreground hover:bg-black/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]" @click="showCreate = false">
            取消
          </button>
          <button type="submit" class="inline-flex h-9 items-center rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90">
            保存规则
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
            规则列表
            <span class="ml-1 tabular-nums text-muted-foreground">{{ props.rules.length }}</span>
          </button>
          <button
            type="button"
            class="-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors"
            :class="activeTab === 'logs' ? 'border-foreground text-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'"
            @click="activeTab = 'logs'"
          >
            执行日志
            <span class="ml-1 tabular-nums text-muted-foreground">{{ props.executions.length }}</span>
          </button>
        </div>

        <div class="mb-2 flex items-center gap-2">
          <button
            type="button"
            class="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-border/80 bg-[var(--lumina-sheet)] px-3 text-xs font-medium text-foreground transition-colors hover:bg-black/[0.035] dark:hover:bg-white/[0.05]"
            @click="emit('run')"
          >
            <Play class="size-3" />
            手动运行
          </button>
          <button
            type="button"
            class="inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
            @click="showCreate = true"
          >
            <Plus class="size-3.5" />
            新建规则
          </button>
        </div>
      </div>

      <!-- Rules List -->
      <template v-if="activeTab === 'rules'">
        <div v-if="props.rules.length" class="lumina-inset-group divide-y divide-border/60 overflow-hidden rounded-[13px]">
          <div v-for="rule in props.rules" :key="rule.id" class="flex items-center justify-between gap-4 px-4 py-3.5">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-[13.5px] font-medium text-foreground">{{ rule.name }}</span>
                <span class="rounded-full bg-black/[0.06] px-2 py-0.5 text-[10.5px] text-muted-foreground dark:bg-white/[0.08]">
                  {{ rule.status === 'active' ? '已启用' : '已停用' }} · 执行 {{ rule.executionCount ?? 0 }} 次
                </span>
              </div>
              <div class="mt-1 text-xs text-muted-foreground">{{ conditionText(rule) }}</div>
              <div class="mt-0.5 text-xs text-muted-foreground/80">动作：{{ actionText(rule) }}</div>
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
          <div class="text-sm font-medium text-foreground">还没有自动化规则</div>
          <p class="mt-1 text-xs text-muted-foreground">按发件人、主题或附件自动归档、标星与打标签</p>
          <button
            type="button"
            class="mt-4 inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-primary px-4 text-xs font-medium text-primary-foreground"
            @click="showCreate = true"
          >
            <Plus class="size-3.5" />
            创建第一条规则
          </button>
        </div>
      </template>

      <!-- Execution Logs -->
      <template v-else>
        <div v-if="props.executions.length" class="lumina-inset-group divide-y divide-border/60 overflow-hidden rounded-[13px]">
          <div v-for="execution in props.executions" :key="execution.id" class="px-4 py-3">
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span class="font-medium text-foreground">{{ execution.ruleName }}</span>
              <span class="tabular-nums text-muted-foreground">{{ new Date(execution.matchedAt).toLocaleString('zh-CN') }}</span>
            </div>
            <div class="mt-1 truncate text-xs text-muted-foreground">{{ execution.emailFromAddress }} · {{ execution.emailSubject }}</div>
            <div v-if="execution.actions.length" class="mt-1.5 flex flex-wrap gap-1.5">
              <span v-for="action in execution.actions" :key="action" class="rounded bg-black/[0.05] px-1.5 py-0.5 text-[10.5px] text-muted-foreground dark:bg-white/[0.08]">
                {{ action }}
              </span>
            </div>
          </div>
        </div>
        <div v-else class="lumina-inset-group rounded-[13px] px-6 py-12 text-center text-xs text-muted-foreground">
          暂无执行日志
        </div>
      </template>
    </template>
  </section>
</template>
