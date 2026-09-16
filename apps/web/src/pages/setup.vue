<script setup lang="ts">
const username = ref('')
const displayName = ref('')
const password = ref('')
const errorMessage = ref('')
const isSubmitting = ref(false)
const router = useRouter()

async function setup() {
  errorMessage.value = ''
  isSubmitting.value = true
  try {
    const response = await $fetch<{ user: unknown }>('/api/setup', {
      method: 'POST',
      body: {
        email: username.value,
        displayName: displayName.value,
        password: password.value,
      },
    })
    useState('auth-me').value = { user: response.user, setupRequired: false }
    await router.push({ name: 'mailbox' })
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <div class="flex h-dvh items-center justify-center bg-slate-50 p-4 text-foreground dark:bg-[#080808]">
    <form class="w-full max-w-md rounded-xl border border-border/60 bg-white p-6 shadow-sm dark:bg-zinc-950" @submit.prevent="setup">
      <div class="mb-6">
        <h1 class="text-xl font-semibold">创建初始管理员</h1>
        <p class="mt-1 text-sm text-muted-foreground">仅在系统还没有管理员时开放。创建后会自动登录。</p>
      </div>

      <div class="space-y-3">
        <Input v-model="username" type="text" autocomplete="username" class="h-11" placeholder="管理员用户名" />
        <Input v-model="displayName" class="h-11" placeholder="显示名称" />
        <Input v-model="password" type="password" autocomplete="new-password" class="h-11" placeholder="至少 12 位，包含大小写/数字/符号中的 3 类" />
      </div>

      <div v-if="errorMessage" class="mt-4 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
        {{ errorMessage }}
      </div>

      <Button class="mt-5 h-11 w-full" :disabled="isSubmitting">
        {{ isSubmitting ? '创建中' : '创建管理员' }}
      </Button>
    </form>
  </div>
</template>
