<script setup lang="ts">
import { Info, Loader2, Lock, Server } from 'lucide-vue-next'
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

type ProviderPreset = {
  id: string
  group: 'personal' | 'enterprise' | 'other'
  label: string
  provider: 'custom' | 'gmail' | 'outlook'
  host: string
  port: number
  tls: boolean
  smtpHost: string
  smtpPort: number
  smtpTls: boolean
  passwordPlaceholder?: string
  hint?: string
  domains?: string[]
}

const PROVIDER_PRESETS: ProviderPreset[] = [
  // 常用个人邮箱
  {
    id: 'netease-163',
    group: 'personal',
    label: '网易 163 邮箱',
    provider: 'custom',
    host: 'imap.163.com',
    port: 993,
    tls: true,
    smtpHost: 'smtp.163.com',
    smtpPort: 465,
    smtpTls: true,
    passwordPlaceholder: '输入 16 位授权码',
    hint: '用户名为完整邮箱，密码请填写 16 位授权码（SMTP 亦支持 994 端口）。',
    domains: ['163.com'],
  },
  {
    id: 'netease-126',
    group: 'personal',
    label: '网易 126 邮箱',
    provider: 'custom',
    host: 'imap.126.com',
    port: 993,
    tls: true,
    smtpHost: 'smtp.126.com',
    smtpPort: 465,
    smtpTls: true,
    passwordPlaceholder: '输入 16 位授权码',
    hint: '用户名为完整邮箱，密码请填写 16 位授权码（SMTP 亦支持 994 端口）。',
    domains: ['126.com'],
  },
  {
    id: 'netease-yeah',
    group: 'personal',
    label: '网易 yeah.net',
    provider: 'custom',
    host: 'imap.yeah.net',
    port: 993,
    tls: true,
    smtpHost: 'smtp.yeah.net',
    smtpPort: 465,
    smtpTls: true,
    passwordPlaceholder: '输入 16 位授权码',
    hint: '用户名为完整邮箱，密码请填写 16 位授权码。',
    domains: ['yeah.net'],
  },
  {
    id: 'qq',
    group: 'personal',
    label: 'QQ 邮箱',
    provider: 'custom',
    host: 'imap.qq.com',
    port: 993,
    tls: true,
    smtpHost: 'smtp.qq.com',
    smtpPort: 465,
    smtpTls: true,
    passwordPlaceholder: '输入 16 位授权码',
    hint: '用户名为完整邮箱，密码请填写 16 位授权码（SMTP 587 端口走 STARTTLS）。',
    domains: ['qq.com'],
  },
  {
    id: 'foxmail',
    group: 'personal',
    label: 'Foxmail',
    provider: 'custom',
    host: 'imap.qq.com',
    port: 993,
    tls: true,
    smtpHost: 'smtp.qq.com',
    smtpPort: 465,
    smtpTls: true,
    passwordPlaceholder: '输入授权码',
    hint: '用户名为完整邮箱，密码请使用 QQ 邮箱授权码。',
    domains: ['foxmail.com'],
  },
  {
    id: 'sina',
    group: 'personal',
    label: '新浪 Sina',
    provider: 'custom',
    host: 'imap.sina.com',
    port: 993,
    tls: true,
    smtpHost: 'smtp.sina.com',
    smtpPort: 465,
    smtpTls: true,
    passwordPlaceholder: '输入授权码',
    hint: '用户名为完整邮箱，密码请使用授权码（SMTP 亦支持 587 端口）。',
    domains: ['sina.com', 'sina.cn'],
  },
  {
    id: 'sohu',
    group: 'personal',
    label: '搜狐 Sohu',
    provider: 'custom',
    host: 'imap.sohu.com',
    port: 993,
    tls: true,
    smtpHost: 'smtp.sohu.com',
    smtpPort: 465,
    smtpTls: true,
    passwordPlaceholder: '输入密码或授权码',
    hint: '用户名为完整邮箱，支持密码或授权码登录。',
    domains: ['sohu.com'],
  },

  // 企业邮箱
  {
    id: 'exmail-qq',
    group: 'enterprise',
    label: '腾讯企业邮（exmail / 企业微信邮）',
    provider: 'custom',
    host: 'imap.exmail.qq.com',
    port: 993,
    tls: true,
    smtpHost: 'smtp.exmail.qq.com',
    smtpPort: 465,
    smtpTls: true,
    passwordPlaceholder: '输入客户端专用密码 / 授权码',
    hint: '海外节点请将主机前缀改为 hwimap.exmail.qq.com / hwsmtp.exmail.qq.com。',
  },
  {
    id: 'qiye-163',
    group: 'enterprise',
    label: '网易企业邮（qiye.163）',
    provider: 'custom',
    host: 'imap.qiye.163.com',
    port: 993,
    tls: true,
    smtpHost: 'smtp.qiye.163.com',
    smtpPort: 994,
    smtpTls: true,
    passwordPlaceholder: '输入授权码或密码',
    hint: 'SMTP 支持 994 或 465 端口；部分账号需使用 imaphz / smtphz 前缀。',
  },
  {
    id: 'qiye-aliyun',
    group: 'enterprise',
    label: '阿里云企业邮（原万网）',
    provider: 'custom',
    host: 'imap.qiye.aliyun.com',
    port: 993,
    tls: true,
    smtpHost: 'smtp.qiye.aliyun.com',
    smtpPort: 465,
    smtpTls: true,
    hint: '老域名 mxhichina.com 仍可兼容使用。',
  },
  {
    id: 'aliyun-intl',
    group: 'enterprise',
    label: '阿里云邮箱 · 国际站',
    provider: 'custom',
    host: 'imap.sg.aliyun.com',
    port: 993,
    tls: true,
    smtpHost: 'smtp.sg.aliyun.com',
    smtpPort: 465,
    smtpTls: true,
    hint: '请按所在区域调整主机后缀（sg / hk / de），80 与 587 端口未开通。',
  },
  {
    id: 'huaweicloud',
    group: 'enterprise',
    label: '华为云企业邮箱',
    provider: 'custom',
    host: 'imap.sparkspace.huaweicloud.com',
    port: 993,
    tls: true,
    smtpHost: 'smtp.sparkspace.huaweicloud.com',
    smtpPort: 465,
    smtpTls: true,
    passwordPlaceholder: '输入客户端专有密码',
    hint: '密码请填写华为云企业邮箱生成的「客户端专有密码」。',
  },
  {
    id: 'sina-enterprise',
    group: 'enterprise',
    label: '新浪企业邮',
    provider: 'custom',
    host: 'imap.sina.net',
    port: 993,
    tls: true,
    smtpHost: 'smtp.sina.net',
    smtpPort: 465,
    smtpTls: true,
    hint: '非 SSL 端口为 143 / 25；部分账号存在北京 / 广州机房主机变体。',
  },
  {
    id: 'sohu-enterprise',
    group: 'enterprise',
    label: '搜狐企业邮',
    provider: 'custom',
    host: 'mail.sohu.net',
    port: 143,
    tls: false,
    smtpHost: 'mail.sohu.net',
    smtpPort: 25,
    smtpTls: false,
    hint: '老式配置（143 / 25），无独立 SSL 主机，已自动关闭 TLS。',
  },
  {
    id: '21cn-enterprise',
    group: 'enterprise',
    label: '21CN 企业邮',
    provider: 'custom',
    host: 'imap.bnet.cn',
    port: 993,
    tls: true,
    smtpHost: 'smtp.bnet.cn',
    smtpPort: 465,
    smtpTls: true,
    hint: '海外版账号请使用带 -enthk 后缀的服务器地址。',
  },
  {
    id: 'zoho-enterprise',
    group: 'enterprise',
    label: 'Zoho 企业邮（付费 / 自有域）',
    provider: 'custom',
    host: 'imappro.zoho.com',
    port: 993,
    tls: true,
    smtpHost: 'smtppro.zoho.com',
    smtpPort: 465,
    smtpTls: true,
    hint: 'SMTP 支持 465 或 587 端口；免费版请将主机改为 imap.zoho.com / smtp.zoho.com（去掉 pro）。',
  },
  {
    id: 'yunyou',
    group: 'enterprise',
    label: '全球云邮 yunyou',
    provider: 'custom',
    host: 'imap.yunyou.top',
    port: 993,
    tls: true,
    smtpHost: 'smtp.yunyou.top',
    smtpPort: 465,
    smtpTls: true,
    hint: 'SMTP 支持 465 或 587 端口。',
  },

  // 海外与自定义
  {
    id: 'gmail',
    group: 'other',
    label: 'Gmail（应用专用密码）',
    provider: 'gmail',
    host: 'imap.gmail.com',
    port: 993,
    tls: true,
    smtpHost: 'smtp.gmail.com',
    smtpPort: 465,
    smtpTls: true,
    passwordPlaceholder: '输入 Google 应用专用密码',
    hint: '需在 Google 账号开启两步验证并生成 16 位应用专用密码，或直接使用上方 OAuth 授权。',
    domains: ['gmail.com', 'googlemail.com'],
  },
  {
    id: 'outlook',
    group: 'other',
    label: 'Outlook（应用专用密码）',
    provider: 'outlook',
    host: 'outlook.office365.com',
    port: 993,
    tls: true,
    smtpHost: 'smtp.office365.com',
    smtpPort: 587,
    smtpTls: true,
    passwordPlaceholder: '输入应用专用密码',
    hint: '推荐优先使用上方 Microsoft OAuth 一键授权。',
    domains: ['outlook.com', 'hotmail.com', 'live.com'],
  },
  {
    id: 'custom',
    group: 'other',
    label: '自定义 IMAP / SMTP',
    provider: 'custom',
    host: '',
    port: 993,
    tls: true,
    smtpHost: '',
    smtpPort: 465,
    smtpTls: true,
  },
]

const personalPresets = PROVIDER_PRESETS.filter((p) => p.group === 'personal')
const enterprisePresets = PROVIDER_PRESETS.filter((p) => p.group === 'enterprise')
const otherPresets = PROVIDER_PRESETS.filter((p) => p.group === 'other')

// Keep models/props compatible with SettingsPanel bindings
defineModel<string | null>('selectedAccountId', { required: true })
defineModel<boolean>('showAccountForm', { required: true })
const newAccount = defineModel<AccountForm>('newAccount', { required: true })

const props = defineProps<{
  accounts: AccountSummary[]
  selectedAccount: AccountSummary | null
  isCreatingAccount: boolean
}>()

const emit = defineEmits<{
  create: []
}>()

const selectedPresetId = ref<string>(
  newAccount.value.provider === 'gmail'
    ? 'gmail'
    : newAccount.value.provider === 'outlook'
      ? 'outlook'
      : 'custom',
)
const imapUsernameCustomized = ref(false)
const smtpUsernameCustomized = ref(false)

const activePreset = computed(() =>
  PROVIDER_PRESETS.find((preset) => preset.id === selectedPresetId.value) ?? PROVIDER_PRESETS[PROVIDER_PRESETS.length - 1],
)

function applyPreset(presetId: string) {
  const preset = PROVIDER_PRESETS.find((item) => item.id === presetId)
  if (!preset) return

  newAccount.value.provider = preset.provider
  if (preset.id !== 'custom') {
    newAccount.value.host = preset.host
    newAccount.value.port = preset.port
    newAccount.value.tls = preset.tls
    newAccount.value.smtpHost = preset.smtpHost
    newAccount.value.smtpPort = preset.smtpPort
    newAccount.value.smtpTls = preset.smtpTls
  }
}

watch(selectedPresetId, (presetId) => {
  applyPreset(presetId)
})

function onImapUsernameInput() {
  imapUsernameCustomized.value = Boolean(newAccount.value.username.trim())
    && newAccount.value.username.trim() !== newAccount.value.email.trim()
}

function onSmtpUsernameInput() {
  smtpUsernameCustomized.value = Boolean(newAccount.value.smtpUsername.trim())
    && newAccount.value.smtpUsername.trim() !== newAccount.value.email.trim()
}

// Auto-sync email -> IMAP/SMTP username + smart domain auto-detection
watch(() => newAccount.value.email, (email) => {
  const trimmed = email.trim()
  if (!imapUsernameCustomized.value) {
    newAccount.value.username = trimmed
  }
  if (!smtpUsernameCustomized.value) {
    newAccount.value.smtpUsername = trimmed
  }

  const domain = trimmed.toLowerCase().split('@')[1]
  if (!domain || selectedPresetId.value !== 'custom' || newAccount.value.host) return
  const matched = PROVIDER_PRESETS.find((preset) => preset.domains?.includes(domain))
  if (matched) {
    selectedPresetId.value = matched.id
  }
})
</script>

<template>
  <form class="flex flex-col gap-5" autocomplete="off" @submit.prevent="emit('create')">
    <!-- Title -->
    <div>
      <h2 class="text-[18px] font-semibold tracking-tight text-foreground">添加邮箱</h2>
      <p class="mt-0.5 text-xs text-muted-foreground">输入邮箱地址或选择服务商预设，自动填充 IMAP / SMTP 参数</p>
    </div>

    <!-- 2. Basic Account Identity -->
    <div class="grid gap-2">
      <div class="px-1 text-xs font-medium text-muted-foreground">基本信息</div>
      <div class="lumina-inset-group grid gap-4 rounded-[13px] p-4">
        <div class="grid gap-3.5 sm:grid-cols-2">
          <label class="grid gap-1.5">
            <span class="text-xs font-medium text-foreground/85">邮箱地址</span>
            <Input
              v-model="newAccount.email"
              type="email"
              autocomplete="off"
              class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]"
              placeholder="name@example.com"
              required
            />
          </label>
          <label class="grid gap-1.5">
            <span class="text-xs font-medium text-foreground/85">显示名称</span>
            <Input
              v-model="newAccount.displayName"
              autocomplete="off"
              class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]"
              placeholder="发件人名称（可选）"
            />
          </label>
        </div>

        <div class="grid gap-3.5 sm:grid-cols-2">
          <label class="grid gap-1.5">
            <span class="text-xs font-medium text-foreground/85">服务商预设</span>
            <Select v-model="selectedPresetId">
              <SelectTrigger class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]">
                <span class="truncate">{{ activePreset.label }}</span>
              </SelectTrigger>
              <SelectContent class="max-h-80 rounded-xl">
                <SelectGroup>
                  <SelectLabel class="px-2 py-1.5 text-[11px] font-medium text-muted-foreground">常用个人邮箱</SelectLabel>
                  <SelectItem
                    v-for="preset in personalPresets"
                    :key="preset.id"
                    :value="preset.id"
                    class="cursor-pointer rounded-lg text-xs"
                  >
                    {{ preset.label }}
                  </SelectItem>
                </SelectGroup>
                <SelectSeparator />
                <SelectGroup>
                  <SelectLabel class="px-2 py-1.5 text-[11px] font-medium text-muted-foreground">企业邮箱</SelectLabel>
                  <SelectItem
                    v-for="preset in enterprisePresets"
                    :key="preset.id"
                    :value="preset.id"
                    class="cursor-pointer rounded-lg text-xs"
                  >
                    {{ preset.label }}
                  </SelectItem>
                </SelectGroup>
                <SelectSeparator />
                <SelectGroup>
                  <SelectLabel class="px-2 py-1.5 text-[11px] font-medium text-muted-foreground">海外与自定义</SelectLabel>
                  <SelectItem
                    v-for="preset in otherPresets"
                    :key="preset.id"
                    :value="preset.id"
                    class="cursor-pointer rounded-lg text-xs"
                  >
                    {{ preset.label }}
                  </SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </label>

          <label class="grid gap-1.5">
            <span class="flex items-center gap-1.5 text-xs font-medium text-foreground/85">
              <Lock class="size-3 text-muted-foreground" />
              密码 / 应用专用密码
            </span>
            <Input
              v-model="newAccount.password"
              type="password"
              autocomplete="new-password"
              class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]"
              :placeholder="activePreset.passwordPlaceholder || '输入授权码或密码'"
              required
            />
          </label>
        </div>

        <!-- Contextual Provider Tip -->
        <div
          v-if="activePreset.hint"
          class="flex items-start gap-2 rounded-[9px] bg-[var(--lumina-sheet)] px-3 py-2 text-xs text-muted-foreground"
        >
          <Info class="mt-0.5 size-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
          <span class="leading-relaxed">{{ activePreset.hint }}</span>
        </div>
      </div>
    </div>

    <!-- 3. IMAP & SMTP Server Settings -->
    <div class="grid gap-4 lg:grid-cols-2">
      <!-- IMAP Card -->
      <div class="lumina-inset-group flex flex-col gap-3.5 rounded-[13px] p-4">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 text-xs font-semibold text-foreground">
            <Server class="size-3.5 text-muted-foreground" />
            IMAP 收信服务器
          </div>
          <button
            type="button"
            class="inline-flex items-center gap-2 text-xs text-muted-foreground"
            role="switch"
            :aria-checked="newAccount.tls"
            @click="newAccount.tls = !newAccount.tls"
          >
            <span>TLS 加密</span>
            <span
              class="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors"
              :class="newAccount.tls ? 'bg-primary' : 'bg-black/15 dark:bg-white/20'"
            >
              <span
                class="pointer-events-none mt-0.5 inline-block size-4 rounded-full bg-white shadow-sm transition-transform dark:bg-zinc-950"
                :class="newAccount.tls ? 'translate-x-[18px]' : 'translate-x-0.5'"
              />
            </span>
          </button>
        </div>

        <div class="grid grid-cols-[1fr_84px] gap-2.5">
          <label class="grid gap-1">
            <span class="text-[11.5px] text-muted-foreground">主机地址</span>
            <Input
              v-model="newAccount.host"
              autocomplete="off"
              class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]"
              placeholder="imap.example.com"
            />
          </label>
          <label class="grid gap-1">
            <span class="text-[11.5px] text-muted-foreground">端口</span>
            <Input
              v-model.number="newAccount.port"
              type="number"
              autocomplete="off"
              class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px] tabular-nums"
              placeholder="993"
            />
          </label>
        </div>

        <label class="grid gap-1">
          <span class="flex items-center justify-between text-[11.5px] text-muted-foreground">
            <span>IMAP 用户名</span>
            <span class="text-[10.5px] opacity-75">默认同步邮箱地址</span>
          </span>
          <Input
            v-model="newAccount.username"
            autocomplete="off"
            class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]"
            placeholder="同完整邮箱地址，登录名不同时可手动修改"
            @input="onImapUsernameInput"
          />
        </label>
      </div>

      <!-- SMTP Card -->
      <div class="lumina-inset-group flex flex-col gap-3.5 rounded-[13px] p-4">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 text-xs font-semibold text-foreground">
            <Server class="size-3.5 text-muted-foreground" />
            SMTP 发信服务器
          </div>
          <button
            type="button"
            class="inline-flex items-center gap-2 text-xs text-muted-foreground"
            role="switch"
            :aria-checked="newAccount.smtpTls"
            @click="newAccount.smtpTls = !newAccount.smtpTls"
          >
            <span>TLS 加密</span>
            <span
              class="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors"
              :class="newAccount.smtpTls ? 'bg-primary' : 'bg-black/15 dark:bg-white/20'"
            >
              <span
                class="pointer-events-none mt-0.5 inline-block size-4 rounded-full bg-white shadow-sm transition-transform dark:bg-zinc-950"
                :class="newAccount.smtpTls ? 'translate-x-[18px]' : 'translate-x-0.5'"
              />
            </span>
          </button>
        </div>

        <div class="grid grid-cols-[1fr_84px] gap-2.5">
          <label class="grid gap-1">
            <span class="text-[11.5px] text-muted-foreground">主机地址</span>
            <Input
              v-model="newAccount.smtpHost"
              autocomplete="off"
              class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]"
              placeholder="smtp.example.com"
            />
          </label>
          <label class="grid gap-1">
            <span class="text-[11.5px] text-muted-foreground">端口</span>
            <Input
              v-model.number="newAccount.smtpPort"
              type="number"
              autocomplete="off"
              class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px] tabular-nums"
              placeholder="465"
            />
          </label>
        </div>

        <label class="grid gap-1">
          <span class="flex items-center justify-between text-[11.5px] text-muted-foreground">
            <span>SMTP 用户名</span>
            <span class="text-[10.5px] opacity-75">默认同步邮箱地址</span>
          </span>
          <Input
            v-model="newAccount.smtpUsername"
            autocomplete="off"
            class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]"
            placeholder="同完整邮箱地址，登录名不同时可手动修改"
            @input="onSmtpUsernameInput"
          />
        </label>
      </div>
    </div>

    <!-- Submit Footer -->
    <div class="flex items-center justify-end gap-3 pt-1">
      <button
        type="submit"
        class="inline-flex h-9 items-center gap-2 rounded-[9px] bg-primary px-5 text-[13px] font-medium text-primary-foreground shadow-sm transition-opacity hover:opacity-90 disabled:opacity-50"
        :disabled="props.isCreatingAccount"
      >
        <Loader2 v-if="props.isCreatingAccount" class="size-3.5 animate-spin" />
        {{ props.isCreatingAccount ? '保存中...' : '保存并连接' }}
      </button>
    </div>
  </form>
</template>
