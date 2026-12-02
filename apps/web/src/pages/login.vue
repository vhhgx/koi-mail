<script setup lang="ts">
import { Mail } from 'lucide-vue-next'

const username = ref('')
const password = ref('')
const errorMessage = ref('')
const isSubmitting = ref(false)
const route = useRoute()
const router = useRouter()

async function login() {
  errorMessage.value = ''
  isSubmitting.value = true
  try {
    const response = await $fetch<{ user: unknown }>('/api/auth/login', {
      method: 'POST',
      body: {
        email: username.value,
        password: password.value,
      },
    })
    useState('auth-me').value = { user: response.user, setupRequired: false }
    const redirect = typeof route.query.redirect === 'string'
      && route.query.redirect.startsWith('/')
      && !route.query.redirect.startsWith('//')
      ? route.query.redirect
      : '/'
    await router.push(redirect)
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <div class="lumina-canvas flex h-dvh items-center justify-center p-4 text-foreground">
    <form class="lumina-sheet w-full max-w-[380px] rounded-[18px] p-7" @submit.prevent="login">
      <div class="mb-6 flex flex-col items-start gap-3">
        <div class="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
          <Mail class="size-5" />
        </div>
        <div>
          <h1 class="text-[20px] font-semibold tracking-tight text-foreground">登录 Lumina Mail</h1>
          <p class="mt-1 text-xs text-muted-foreground">输入管理员或已授权成员账号继续</p>
        </div>
      </div>

      <div class="grid gap-3.5">
        <label class="grid gap-1.5">
          <span class="text-xs font-medium text-foreground/85">用户名</span>
          <Input v-model="username" type="text" autocomplete="username" class="h-10 rounded-[10px] bg-[var(--lumina-sheet-subtle)] text-[13px]" placeholder="输入用户名或邮箱" required />
        </label>
        <label class="grid gap-1.5">
          <span class="text-xs font-medium text-foreground/85">密码</span>
          <Input v-model="password" type="password" autocomplete="current-password" class="h-10 rounded-[10px] bg-[var(--lumina-sheet-subtle)] text-[13px]" placeholder="输入登录密码" required />
        </label>
      </div>

      <div v-if="errorMessage" class="mt-4 rounded-xl border border-red-500/20 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-400">
        {{ errorMessage }}
      </div>

      <button
        type="submit"
        class="mt-6 flex h-10 w-full items-center justify-center rounded-[10px] bg-primary text-[13px] font-medium text-primary-foreground shadow-sm transition-opacity hover:opacity-90 disabled:opacity-50"
        :disabled="isSubmitting"
      >
        {{ isSubmitting ? '登录中...' : '登录' }}
      </button>
    </form>
  </div>
</template>
