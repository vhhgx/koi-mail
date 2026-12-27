<script setup lang="ts">
import { Mail } from 'lucide-vue-next'

const username = ref('')
const displayName = ref('')
const password = ref('')
const setupToken = ref('')
const errorMessage = ref('')
const isSubmitting = ref(false)
const router = useRouter()

async function setup() {
  if (isSubmitting.value) return
  if (!setupToken.value.trim()) {
    errorMessage.value = '请输入初始化凭证'
    return
  }
  errorMessage.value = ''
  isSubmitting.value = true
  try {
    const response = await $fetch<{ user: unknown }>('/api/setup', {
      method: 'POST',
      body: {
        email: username.value,
        displayName: displayName.value,
        password: password.value,
        setupToken: setupToken.value,
      },
    })
    setupToken.value = ''
    useState('auth-me').value = { user: response.user, setupRequired: false }
    await router.push({ name: 'mailbox' })
  } catch (error) {
    const code = (error as { data?: { error?: { code?: string } } } | null)?.data?.error?.code
    if (code === 'SETUP_ALREADY_COMPLETE') {
      setupToken.value = ''
      password.value = ''
      useState('auth-me').value = await $fetch('/api/auth/me')
        .catch(() => ({ user: null, setupRequired: false }))
      await router.replace({ name: 'login' })
    } else if (code === 'SETUP_TOKEN_INVALID') {
      setupToken.value = ''
      errorMessage.value = '初始化凭证无效，请核对后重新输入。便携版重启后请使用新的临时凭证。'
    } else if (code === 'SETUP_TOKEN_NOT_CONFIGURED') {
      setupToken.value = ''
      errorMessage.value = '服务端尚未配置初始化凭证，请联系部署者设置 KOI_SETUP_TOKEN 并重启服务。'
    } else {
      errorMessage.value = getErrorMessage(error)
    }
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <div class="koi-canvas flex h-dvh items-start justify-center overflow-y-auto p-4 text-foreground">
    <form class="koi-sheet my-auto w-full max-w-[420px] rounded-[18px] p-7" @submit.prevent="setup">
      <div class="mb-6 flex flex-col items-start gap-3">
        <div class="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
          <Mail class="size-5" />
        </div>
        <div>
          <h1 class="text-[20px] font-semibold tracking-tight text-foreground">初始化 Koi Mail</h1>
          <p class="mt-1 text-xs text-muted-foreground">创建首个管理员账号，完成后将自动进入工作台</p>
        </div>
      </div>

      <div class="grid gap-3.5">
        <label class="grid gap-1.5">
          <span class="text-xs font-medium text-foreground/85">初始化凭证</span>
          <Input v-model="setupToken" type="password" autocomplete="off" aria-describedby="setup-token-hint" class="h-10 rounded-[10px] bg-[var(--koi-sheet-subtle)] text-[13px]" placeholder="请输入一次性初始化凭证" required />
          <span id="setup-token-hint" class="text-xs leading-5 text-muted-foreground">请使用部署者设置的 KOI_SETUP_TOKEN。便携版未设置时，请查看本机启动窗口中的临时凭证。</span>
        </label>
        <label class="grid gap-1.5">
          <span class="text-xs font-medium text-foreground/85">管理员用户名</span>
          <Input v-model="username" type="text" autocomplete="username" class="h-10 rounded-[10px] bg-[var(--koi-sheet-subtle)] text-[13px]" placeholder="例如：admin" required />
        </label>
        <label class="grid gap-1.5">
          <span class="text-xs font-medium text-foreground/85">显示名称</span>
          <Input v-model="displayName" class="h-10 rounded-[10px] bg-[var(--koi-sheet-subtle)] text-[13px]" placeholder="可选，例如：Koi Admin" />
        </label>
        <label class="grid gap-1.5">
          <span class="text-xs font-medium text-foreground/85">登录密码</span>
          <Input v-model="password" type="password" autocomplete="new-password" class="h-10 rounded-[10px] bg-[var(--koi-sheet-subtle)] text-[13px]" placeholder="至少 12 位，包含大小写/数字/符号中的 3 类" required />
        </label>
      </div>

      <div v-if="errorMessage" role="alert" class="mt-4 rounded-xl border border-red-500/20 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-400">
        {{ errorMessage }}
      </div>

      <button
        type="submit"
        class="mt-6 flex h-10 w-full items-center justify-center rounded-[10px] bg-primary text-[13px] font-medium text-primary-foreground shadow-sm transition-opacity hover:opacity-90 disabled:opacity-50"
        :disabled="isSubmitting"
      >
        {{ isSubmitting ? '创建中...' : '创建管理员并进入' }}
      </button>
    </form>
  </div>
</template>
