<script setup lang="ts">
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
  <div class="flex h-dvh items-center justify-center bg-slate-50 p-4 text-foreground dark:bg-[#080808]">
    <form class="w-full max-w-sm rounded-xl border border-border/60 bg-white p-6 shadow-sm dark:bg-zinc-950" @submit.prevent="login">
      <div class="mb-6">
        <h1 class="text-xl font-semibold">登录 Lumina Mail</h1>
        <p class="mt-1 text-sm text-muted-foreground">请输入管理员或已授权用户账号。</p>
      </div>

      <div class="space-y-3">
        <Input v-model="username" type="text" autocomplete="username" class="h-11" placeholder="用户名" />
        <Input v-model="password" type="password" autocomplete="current-password" class="h-11" placeholder="密码" />
      </div>

      <div v-if="errorMessage" class="mt-4 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
        {{ errorMessage }}
      </div>

      <Button class="mt-5 h-11 w-full" :disabled="isSubmitting">
        {{ isSubmitting ? '登录中' : '登录' }}
      </Button>
    </form>
  </div>
</template>
