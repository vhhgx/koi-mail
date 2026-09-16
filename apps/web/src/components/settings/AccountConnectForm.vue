<script setup lang="ts">
import { Mail, Plus } from 'lucide-vue-next'
import { formatAccountStatus } from '~/composables/useMailFormatters'
import type { AccountSummary } from '~/types/mail'

type AccountForm = {
  email: string
  displayName: string
  provider: string
  host: string
  port: number
  tls: boolean
  username: string
  password: string
  smtpHost: string
  smtpPort: number
  smtpTls: boolean
  smtpUsername: string
}

const selectedAccountId = defineModel<string | null>('selectedAccountId', { required: true })
const showAccountForm = defineModel<boolean>('showAccountForm', { required: true })
const newAccount = defineModel<AccountForm>('newAccount', { required: true })

const props = defineProps<{
  accounts: AccountSummary[]
  selectedAccount: AccountSummary | null
  isCreatingAccount: boolean
}>()

const emit = defineEmits<{
  create: []
}>()
</script>

<template>
  <aside class="glass bento-card p-4">
    <div class="mb-4 flex items-center justify-between gap-2">
      <div class="text-sm font-semibold">账号</div>
      <Button
        variant="ghost"
        size="icon"
        class="h-8 w-8 rounded-lg"
        :aria-label="showAccountForm ? '关闭新增邮箱' : '新增邮箱'"
        @click="showAccountForm = !showAccountForm"
      >
        <Plus class="h-4 w-4" />
      </Button>
    </div>

    <Select v-model="selectedAccountId">
      <SelectTrigger class="h-11 rounded-xl bg-white/70 dark:bg-white/5">
        <div class="flex min-w-0 items-center gap-2">
          <Mail class="h-4 w-4 shrink-0 text-muted-foreground" />
          <span class="truncate text-sm">{{ props.selectedAccount?.email ?? '选择账号' }}</span>
        </div>
      </SelectTrigger>
      <SelectContent class="rounded-xl">
        <SelectGroup>
          <SelectItem v-for="account in props.accounts" :key="account.id" :value="account.id" class="cursor-pointer rounded-lg">
            <div class="min-w-0">
              <div class="truncate text-sm font-medium">{{ account.email }}</div>
              <div class="truncate text-xs text-muted-foreground">{{ account.provider }} · {{ formatAccountStatus(account.status) }}</div>
            </div>
          </SelectItem>
        </SelectGroup>
      </SelectContent>
    </Select>

    <div class="mt-4 grid grid-cols-2 gap-2">
      <Button as="a" href="/api/oauth/gmail/start" variant="outline" class="h-9 rounded-xl text-xs">Gmail</Button>
      <Button as="a" href="/api/oauth/outlook/start" variant="outline" class="h-9 rounded-xl text-xs">Outlook</Button>
    </div>

    <div v-if="showAccountForm" class="mt-4 grid gap-2">
      <Input v-model="newAccount.email" class="h-9 rounded-xl bg-white/70 dark:bg-white/5" placeholder="邮箱地址" />
      <Input v-model="newAccount.displayName" class="h-9 rounded-xl bg-white/70 dark:bg-white/5" placeholder="显示名称" />
      <Select v-model="newAccount.provider">
        <SelectTrigger class="h-9 rounded-xl bg-white/70 dark:bg-white/5">
          <span class="truncate text-sm">{{ newAccount.provider }}</span>
        </SelectTrigger>
        <SelectContent class="rounded-xl">
          <SelectGroup>
            <SelectItem value="custom">自定义 IMAP/SMTP</SelectItem>
            <SelectItem value="gmail">Gmail 密码/应用专用密码</SelectItem>
            <SelectItem value="outlook">Outlook 密码/应用专用密码</SelectItem>
          </SelectGroup>
        </SelectContent>
      </Select>
      <Input v-model="newAccount.host" class="h-9 rounded-xl bg-white/70 dark:bg-white/5" placeholder="IMAP 主机" />
      <div class="grid grid-cols-2 gap-2">
        <Input v-model.number="newAccount.port" class="h-9 rounded-xl bg-white/70 dark:bg-white/5" placeholder="993" />
        <Input v-model="newAccount.username" class="h-9 rounded-xl bg-white/70 dark:bg-white/5" placeholder="用户名" />
      </div>
      <Button variant="ghost" class="h-8 rounded-xl text-xs" @click="newAccount.tls = !newAccount.tls">
        IMAP TLS {{ newAccount.tls ? '开启' : '关闭' }}
      </Button>
      <Input v-model="newAccount.password" type="password" class="h-9 rounded-xl bg-white/70 dark:bg-white/5" placeholder="密码 / 应用专用密码" />
      <Input v-model="newAccount.smtpHost" class="h-9 rounded-xl bg-white/70 dark:bg-white/5" placeholder="SMTP 主机" />
      <div class="grid grid-cols-2 gap-2">
        <Input v-model.number="newAccount.smtpPort" class="h-9 rounded-xl bg-white/70 dark:bg-white/5" placeholder="465" />
        <Input v-model="newAccount.smtpUsername" class="h-9 rounded-xl bg-white/70 dark:bg-white/5" placeholder="SMTP 用户名" />
      </div>
      <Button variant="ghost" class="h-8 rounded-xl text-xs" @click="newAccount.smtpTls = !newAccount.smtpTls">
        SMTP TLS {{ newAccount.smtpTls ? '开启' : '关闭' }}
      </Button>
      <Button class="h-9 rounded-xl" :disabled="props.isCreatingAccount" @click="emit('create')">
        {{ props.isCreatingAccount ? '保存中' : '保存邮箱' }}
      </Button>
    </div>
  </aside>
</template>
