<script setup lang="ts">
import { onMounted, ref } from 'vue'

type HealthResponse = {
  ok: boolean
  service: string
  runtime: string
}

type AuthResponse = {
  user: {
    id: string
    email: string
    displayName: string | null
    role: string
    status: string
  } | null
  setupRequired: boolean
}

const health = ref<HealthResponse | null>(null)
const auth = ref<AuthResponse | null>(null)
const errorMessage = ref('')

onMounted(async () => {
  try {
    const [healthResponse, authResponse] = await Promise.all([
      fetch('/api/health').then((response) => response.json()),
      fetch('/api/auth/me', { credentials: 'include' }).then((response) => response.json()),
    ])
    health.value = healthResponse
    auth.value = authResponse
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '启动检查失败'
  }
})
</script>

<template>
  <main class="min-h-dvh bg-[#f4f5f8] p-6 text-foreground dark:bg-[#080808]">
    <section class="mx-auto flex min-h-[calc(100dvh-3rem)] max-w-5xl flex-col justify-center">
      <div class="mb-8">
        <p class="text-sm font-medium text-indigo-600 dark:text-indigo-300">Lumina Mail</p>
        <h1 class="mt-2 text-3xl font-semibold tracking-normal text-foreground">Vue3 + Koa3 迁移入口</h1>
        <p class="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
          新的前后端拆分骨架已经启动。后续会把 Nuxt 页面和 server/api 接口逐步迁移到这里。
        </p>
      </div>

      <div class="grid gap-3 md:grid-cols-2">
        <div class="rounded-lg border border-border bg-white p-4 shadow-sm dark:bg-zinc-950">
          <div class="text-sm font-medium">API 状态</div>
          <div class="mt-3 text-sm text-muted-foreground">
            <template v-if="health">
              {{ health.service }} / {{ health.runtime }} / {{ health.ok ? '正常' : '异常' }}
            </template>
            <template v-else>
              检查中...
            </template>
          </div>
        </div>

        <div class="rounded-lg border border-border bg-white p-4 shadow-sm dark:bg-zinc-950">
          <div class="text-sm font-medium">登录状态</div>
          <div class="mt-3 text-sm text-muted-foreground">
            <template v-if="auth?.user">
              {{ auth.user.email }} / {{ auth.user.role }}
            </template>
            <template v-else-if="auth">
              {{ auth.setupRequired ? '需要初始化管理员' : '未登录' }}
            </template>
            <template v-else>
              检查中...
            </template>
          </div>
        </div>
      </div>

      <div v-if="errorMessage" class="mt-4 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
        {{ errorMessage }}
      </div>
    </section>
  </main>
</template>
