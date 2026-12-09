<script setup lang="ts">
import { onClickOutside } from '@vueuse/core'
import { Check, ChevronDown, ChevronUp, Info, Loader2, Lock, Server } from 'lucide-vue-next'
import { ACCOUNT_COLOR_PRESETS } from '~/lib/account-appearance'
import type { AccountConnectionForm, AccountSummary } from '~/types/mail'

type AccountForm = AccountConnectionForm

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
    hint: '需在 Google 账号开启两步验证并生成 16 位应用专用密码。',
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
    smtpTls: false,
    passwordPlaceholder: '输入应用专用密码',
    hint: 'Microsoft 账号请在安全设置中开启两步验证并生成应用密码（SMTP 587 走 STARTTLS）。',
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

const QUICK_PRESET_CARDS: Array<{ id: string; title: string }> = [
  { id: 'qq', title: 'QQ 邮箱' },
  { id: 'netease-163', title: '网易 163' },
  { id: 'gmail', title: 'Gmail' },
  { id: 'outlook', title: 'Outlook' },
  { id: 'exmail-qq', title: '腾讯企业邮' },
  { id: 'qiye-aliyun', title: '阿里企业邮' },
  { id: 'custom', title: '自定义 IMAP' },
]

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
      : 'qq',
)
const showAdvancedServer = ref(selectedPresetId.value === 'custom')
const imapUsernameCustomized = ref(false)
const smtpUsernameCustomized = ref(false)

const activePreset = computed(() =>
  PROVIDER_PRESETS.find((preset) => preset.id === selectedPresetId.value) ?? PROVIDER_PRESETS[PROVIDER_PRESETS.length - 1],
)

const fixedEmailDomain = computed(() => activePreset.value.domains?.[0] ?? null)
const emailLocalPart = ref('')

const previewName = computed(() => (
  newAccount.value.alias.trim()
  || (fixedEmailDomain.value ? emailLocalPart.value.trim() : newAccount.value.email.trim().split('@')[0])
  || '工作邮箱'
))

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
    showAdvancedServer.value = false
  } else {
    showAdvancedServer.value = true
  }

  const nextDomain = preset.domains?.[0] ?? null
  if (nextDomain) {
    const currentLocal = (emailLocalPart.value || newAccount.value.email.split('@')[0] || '').trim()
    emailLocalPart.value = currentLocal
    newAccount.value.email = currentLocal ? `${currentLocal}@${nextDomain}` : ''
  } else {
    emailLocalPart.value = newAccount.value.email.split('@')[0] || ''
  }
}

function onLocalPartInput(event: Event) {
  const raw = (event.target as HTMLInputElement).value.trim()
  if (raw.includes('@')) {
    const [local, domain] = raw.split('@')
    const matched = domain
      ? PROVIDER_PRESETS.find((preset) => preset.domains?.includes(domain.toLowerCase()))
      : null
    if (matched && matched.id !== selectedPresetId.value) {
      emailLocalPart.value = local
      selectedPresetId.value = matched.id
      return
    }
    emailLocalPart.value = local
  } else {
    emailLocalPart.value = raw
  }

  const domain = fixedEmailDomain.value
  newAccount.value.email = emailLocalPart.value && domain
    ? `${emailLocalPart.value}@${domain}`
    : ''
}

watch(selectedPresetId, (presetId) => {
  applyPreset(presetId)
}, { immediate: true })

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

  if (!trimmed) {
    emailLocalPart.value = ''
    return
  }

  const [local, domain] = trimmed.toLowerCase().split('@')
  if (fixedEmailDomain.value && domain === fixedEmailDomain.value) {
    emailLocalPart.value = trimmed.split('@')[0] || ''
    return
  }

  if (!domain) return
  const matched = PROVIDER_PRESETS.find((preset) => preset.domains?.includes(domain))
  if (matched && matched.id !== selectedPresetId.value) {
    emailLocalPart.value = local || ''
    selectedPresetId.value = matched.id
  }
})

const moreMenuOpen = ref(false)
const moreMenuRef = ref<HTMLElement | null>(null)
onClickOutside(moreMenuRef, () => {
  moreMenuOpen.value = false
})

function selectPresetFromMenu(id: string) {
  selectedPresetId.value = id
  moreMenuOpen.value = false
}
</script>

<template>
  <form class="flex flex-col gap-5" autocomplete="off" @submit.prevent="emit('create')">
    <!-- Title -->
    <div>
      <h2 class="text-[18px] font-semibold tracking-tight text-foreground">添加邮箱</h2>
      <p class="mt-0.5 text-xs text-muted-foreground">选择服务商或直接输入邮箱地址，系统会自动匹配 IMAP / SMTP 服务器参数</p>
    </div>

    <!-- 1. Quick Provider Picker -->
    <div class="grid gap-2">
      <div class="flex items-center justify-between gap-2 px-1">
        <span class="text-xs font-medium text-muted-foreground">选择邮箱服务商</span>
        <div ref="moreMenuRef" class="relative" @keydown.esc.stop="moreMenuOpen = false">
          <button
            type="button"
            class="inline-flex h-7 w-auto max-w-[220px] items-center justify-between gap-2 rounded-lg border border-border/70 bg-[var(--lumina-sheet)] px-2.5 text-[11.5px] transition-colors hover:border-foreground/25 hover:text-foreground"
            :aria-expanded="moreMenuOpen"
            @click="moreMenuOpen = !moreMenuOpen"
          >
            <span class="inline-flex min-w-0 items-center gap-1.5">
              <ProviderIcon :provider-key="activePreset.id" size="xs" />
              <span class="truncate text-muted-foreground">更多：{{ activePreset.label }}</span>
            </span>
            <ChevronDown class="size-3.5 shrink-0 text-muted-foreground transition-transform" :class="moreMenuOpen ? 'rotate-180' : ''" />
          </button>

          <Transition
            enter-active-class="transition duration-150 ease-out"
            enter-from-class="-translate-y-1 opacity-0 scale-95"
            enter-to-class="translate-y-0 opacity-100 scale-100"
            leave-active-class="transition duration-100 ease-in"
            leave-from-class="translate-y-0 opacity-100 scale-100"
            leave-to-class="-translate-y-1 opacity-0 scale-95"
          >
            <div
              v-if="moreMenuOpen"
              class="absolute right-0 top-full z-50 mt-1.5 max-h-80 w-64 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-border/80 bg-popover p-1 text-popover-foreground shadow-[0_12px_32px_rgba(24,24,27,0.16)]"
            >
              <div class="px-2 py-1.5 text-[11px] font-medium text-muted-foreground">常用个人邮箱</div>
              <button
                v-for="preset in personalPresets"
                :key="preset.id"
                type="button"
                class="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-accent hover:text-accent-foreground"
                :class="selectedPresetId === preset.id ? 'bg-accent/70 font-medium text-foreground' : 'text-foreground/90'"
                @click="selectPresetFromMenu(preset.id)"
              >
                <span class="inline-flex min-w-0 items-center gap-2">
                  <ProviderIcon :provider-key="preset.id" size="xs" />
                  <span class="truncate">{{ preset.label }}</span>
                </span>
                <Check v-if="selectedPresetId === preset.id" class="size-3.5 shrink-0 text-foreground" />
              </button>

              <div class="my-1 h-px bg-border/70" />

              <div class="px-2 py-1.5 text-[11px] font-medium text-muted-foreground">企业邮箱</div>
              <button
                v-for="preset in enterprisePresets"
                :key="preset.id"
                type="button"
                class="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-accent hover:text-accent-foreground"
                :class="selectedPresetId === preset.id ? 'bg-accent/70 font-medium text-foreground' : 'text-foreground/90'"
                @click="selectPresetFromMenu(preset.id)"
              >
                <span class="inline-flex min-w-0 items-center gap-2">
                  <ProviderIcon :provider-key="preset.id" size="xs" />
                  <span class="truncate">{{ preset.label }}</span>
                </span>
                <Check v-if="selectedPresetId === preset.id" class="size-3.5 shrink-0 text-foreground" />
              </button>

              <div class="my-1 h-px bg-border/70" />

              <div class="px-2 py-1.5 text-[11px] font-medium text-muted-foreground">海外与自定义</div>
              <button
                v-for="preset in otherPresets"
                :key="preset.id"
                type="button"
                class="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-accent hover:text-accent-foreground"
                :class="selectedPresetId === preset.id ? 'bg-accent/70 font-medium text-foreground' : 'text-foreground/90'"
                @click="selectPresetFromMenu(preset.id)"
              >
                <span class="inline-flex min-w-0 items-center gap-2">
                  <ProviderIcon :provider-key="preset.id" size="xs" />
                  <span class="truncate">{{ preset.label }}</span>
                </span>
                <Check v-if="selectedPresetId === preset.id" class="size-3.5 shrink-0 text-foreground" />
              </button>
            </div>
          </Transition>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        <button
          v-for="card in QUICK_PRESET_CARDS"
          :key="card.id"
          type="button"
          class="flex flex-col items-center justify-center gap-1.5 rounded-[11px] border px-2 py-2.5 text-center transition-all"
          :class="selectedPresetId === card.id
            ? 'border-primary bg-primary/[0.06] text-foreground shadow-sm dark:bg-primary/[0.12]'
            : 'border-border/70 bg-[var(--lumina-sheet)] text-muted-foreground hover:border-foreground/25 hover:text-foreground'"
          @click="selectedPresetId = card.id"
        >
          <ProviderIcon :provider-key="card.id" size="md" />
          <span class="truncate text-[11.5px] font-medium">{{ card.title }}</span>
        </button>
      </div>
    </div>

    <!-- 2. Core Account Credentials & Display -->
    <div class="grid gap-2">
      <div class="px-1 text-xs font-medium text-muted-foreground">账号与外观设置</div>
      <div class="lumina-inset-group grid gap-4 rounded-[13px] p-4">
        <div class="grid gap-3.5 sm:grid-cols-2">
          <label class="grid gap-1.5">
            <span class="text-xs font-medium text-foreground/85">邮箱地址 <span class="text-red-500">*</span></span>
            <div
              v-if="fixedEmailDomain"
              class="flex h-9 w-full items-center overflow-hidden rounded-[9px] border border-input bg-[var(--lumina-sheet)] transition-shadow focus-within:ring-1 focus-within:ring-ring"
            >
              <input
                :value="emailLocalPart"
                type="text"
                autocomplete="off"
                class="h-full min-w-0 flex-1 bg-transparent px-3 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none"
                placeholder="输入邮箱前缀"
                required
                @input="onLocalPartInput"
              >
              <span class="flex h-full shrink-0 items-center border-l border-border/70 bg-black/[0.03] px-2.5 text-[12.5px] font-medium text-muted-foreground select-none dark:bg-white/[0.04]">
                @{{ fixedEmailDomain }}
              </span>
            </div>
            <Input
              v-else
              v-model="newAccount.email"
              type="email"
              autocomplete="off"
              class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]"
              placeholder="name@example.com"
              required
            />
          </label>
          <label class="grid gap-1.5">
            <span class="flex items-center gap-1.5 text-xs font-medium text-foreground/85">
              <Lock class="size-3 text-muted-foreground" />
              密码 / 授权码 <span class="text-red-500">*</span>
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

        <div class="grid gap-3.5 sm:grid-cols-2">
          <label class="grid gap-1.5">
            <span class="text-xs font-medium text-foreground/85">邮箱备注名</span>
            <Input
              v-model="newAccount.alias"
              autocomplete="off"
              class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]"
              placeholder="如：工作主邮、个人 QQ（显示在首页与左侧栏）"
            />
          </label>
          <label class="grid gap-1.5">
            <span class="text-xs font-medium text-foreground/85">发件人显示名称</span>
            <Input
              v-model="newAccount.displayName"
              autocomplete="off"
              class="h-9 rounded-[9px] bg-[var(--lumina-sheet)] text-[13px]"
              placeholder="发信时展示给收件人的名称（可选）"
            />
          </label>
        </div>

        <!-- Custom Color Picker + Live Preview -->
        <div class="border-t border-border/60 pt-3.5">
          <AccountColorPicker
            v-model="newAccount.color"
            :fallback-color="ACCOUNT_COLOR_PRESETS[0].value"
            :preview-label="previewName"
          />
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

    <!-- 3. Collapsible IMAP & SMTP Server Settings -->
    <div class="grid gap-2">
      <button
        type="button"
        class="lumina-inset-group flex w-full items-center justify-between gap-3 rounded-[13px] px-4 py-3 text-left transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.03]"
        @click="showAdvancedServer = !showAdvancedServer"
      >
        <div class="min-w-0">
          <div class="flex items-center gap-2 text-xs font-semibold text-foreground">
            <Server class="size-3.5 text-muted-foreground" />
            <span>IMAP / SMTP 服务器参数</span>
            <span
              v-if="selectedPresetId !== 'custom'"
              class="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:text-emerald-300"
            >
              已按预设填充
            </span>
          </div>
          <div class="mt-0.5 truncate text-[11.5px] text-muted-foreground tabular-nums">
            {{ newAccount.host || '未填 IMAP' }}:{{ newAccount.port }} ({{ newAccount.tls ? 'TLS' : '明文' }})
            ·
            {{ newAccount.smtpHost || '未填 SMTP' }}:{{ newAccount.smtpPort }} ({{ newAccount.smtpTls ? 'TLS' : 'STARTTLS/明文' }})
          </div>
        </div>
        <span class="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
          {{ showAdvancedServer ? '收起' : '展开修改' }}
          <ChevronUp v-if="showAdvancedServer" class="size-3.5" />
          <ChevronDown v-else class="size-3.5" />
        </span>
      </button>

      <div v-if="showAdvancedServer" class="grid gap-4 lg:grid-cols-2">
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
