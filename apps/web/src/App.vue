<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

type AuthUser = {
  id: string
  email: string
  displayName: string | null
  role: string
  status: string
}

type AuthResponse = {
  user: AuthUser | null
  setupRequired: boolean
}

const auth = ref<AuthResponse | null>(null)
const isBooting = ref(true)
const isSubmitting = ref(false)
const errorMessage = ref('')
const route = ref(window.location.pathname)

const loginForm = ref({
  email: '',
  password: '',
})

const setupForm = ref({
  email: '',
  displayName: '',
  password: '',
})

const currentView = computed(() => {
  if (isBooting.value) return 'boot'
  if (auth.value?.setupRequired) return 'setup'
  if (!auth.value?.user) return 'login'
  return route.value === '/setup' || route.value === '/login' ? 'home' : 'home'
})

onMounted(async () => {
  window.addEventListener('popstate', () => {
    route.value = window.location.pathname
  })
  await refreshAuth()
})

async function refreshAuth() {
  isBooting.value = true
  errorMessage.value = ''
  try {
    auth.value = await api<AuthResponse>('/api/auth/me')
    if (auth.value.setupRequired) {
      replaceRoute('/setup')
    } else if (!auth.value.user) {
      replaceRoute('/login')
    } else if (route.value === '/login' || route.value === '/setup') {
      replaceRoute('/')
    }
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isBooting.value = false
  }
}

async function login() {
  await submit(async () => {
    const response = await api<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: loginForm.value,
    })
    auth.value = { user: response.user, setupRequired: false }
    replaceRoute('/')
  })
}

async function setup() {
  await submit(async () => {
    const response = await api<{ user: AuthUser }>('/api/setup', {
      method: 'POST',
      body: setupForm.value,
    })
    auth.value = { user: response.user, setupRequired: false }
    replaceRoute('/')
  })
}

async function logout() {
  await submit(async () => {
    await api('/api/auth/logout', { method: 'POST' })
    auth.value = { user: null, setupRequired: false }
    replaceRoute('/login')
  })
}

async function submit(action: () => Promise<void>) {
  errorMessage.value = ''
  isSubmitting.value = true
  try {
    await action()
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSubmitting.value = false
  }
}

async function api<T = unknown>(url: string, options: { method?: string, body?: unknown } = {}) {
  const response = await fetch(url, {
    method: options.method ?? 'GET',
    credentials: 'include',
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
  })
  const data = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(data?.error?.message ?? data?.message ?? `请求失败：${response.status}`)
  }

  return data as T
}

function replaceRoute(path: string) {
  if (window.location.pathname === path) {
    route.value = path
    return
  }
  window.history.replaceState({}, '', path)
  route.value = path
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : '操作失败'
}
</script>

<template>
  <main class="min-h-dvh bg-[#f4f5f8] text-foreground dark:bg-[#080808]">
    <section v-if="currentView === 'boot'" class="flex min-h-dvh items-center justify-center p-4">
      <div class="flex items-center gap-3 text-sm text-muted-foreground">
        <span class="size-4 animate-spin rounded-full border-2 border-indigo-500/20 border-t-indigo-600" />
        正在启动 Lumina Mail
      </div>
    </section>

    <section v-else-if="currentView === 'setup'" class="flex min-h-dvh items-center justify-center p-4">
      <form class="w-full max-w-md rounded-lg border border-border bg-white p-6 shadow-sm dark:bg-zinc-950" @submit.prevent="setup">
        <div class="mb-6">
          <p class="text-sm font-medium text-indigo-600 dark:text-indigo-300">Lumina Mail</p>
          <h1 class="mt-2 text-xl font-semibold">创建初始管理员</h1>
          <p class="mt-1 text-sm text-muted-foreground">系统还没有管理员时使用。创建后会直接进入新架构入口。</p>
        </div>

        <div class="space-y-3">
          <input v-model="setupForm.email" class="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" type="email" autocomplete="email" placeholder="管理员邮箱">
          <input v-model="setupForm.displayName" class="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" placeholder="显示名称">
          <input v-model="setupForm.password" class="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" type="password" autocomplete="new-password" placeholder="至少 12 位，包含大小写/数字/符号中的 3 类">
        </div>

        <div v-if="errorMessage" class="mt-4 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          {{ errorMessage }}
        </div>

        <button class="mt-5 h-11 w-full rounded-md bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60" :disabled="isSubmitting">
          {{ isSubmitting ? '创建中' : '创建管理员' }}
        </button>
      </form>
    </section>

    <section v-else-if="currentView === 'login'" class="flex min-h-dvh items-center justify-center p-4">
      <form class="w-full max-w-sm rounded-lg border border-border bg-white p-6 shadow-sm dark:bg-zinc-950" @submit.prevent="login">
        <div class="mb-6">
          <p class="text-sm font-medium text-indigo-600 dark:text-indigo-300">Lumina Mail</p>
          <h1 class="mt-2 text-xl font-semibold">登录</h1>
          <p class="mt-1 text-sm text-muted-foreground">请输入管理员或已授权用户账号。</p>
        </div>

        <div class="space-y-3">
          <input v-model="loginForm.email" class="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" type="email" autocomplete="email" placeholder="邮箱">
          <input v-model="loginForm.password" class="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" type="password" autocomplete="current-password" placeholder="密码">
        </div>

        <div v-if="errorMessage" class="mt-4 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          {{ errorMessage }}
        </div>

        <button class="mt-5 h-11 w-full rounded-md bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60" :disabled="isSubmitting">
          {{ isSubmitting ? '登录中' : '登录' }}
        </button>
      </form>
    </section>

    <section v-else class="mx-auto flex min-h-dvh max-w-5xl flex-col justify-center p-6">
      <div class="mb-8 flex items-start justify-between gap-4">
        <div>
          <p class="text-sm font-medium text-indigo-600 dark:text-indigo-300">Lumina Mail</p>
          <h1 class="mt-2 text-3xl font-semibold tracking-normal">Vue3 + Koa3 迁移入口</h1>
          <p class="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
            登录和初始化已经迁移到 Koa。下一批会迁移邮箱列表、邮件详情和同步接口。
          </p>
        </div>
        <button class="h-9 rounded-md border border-border bg-white px-3 text-sm hover:bg-slate-100 dark:bg-zinc-950 dark:hover:bg-white/10" :disabled="isSubmitting" @click="logout">
          退出登录
        </button>
      </div>

      <div class="grid gap-3 md:grid-cols-2">
        <div class="rounded-lg border border-border bg-white p-4 shadow-sm dark:bg-zinc-950">
          <div class="text-sm font-medium">当前用户</div>
          <div class="mt-3 text-sm text-muted-foreground">
            {{ auth?.user?.email }} / {{ auth?.user?.role }}
          </div>
        </div>

        <div class="rounded-lg border border-border bg-white p-4 shadow-sm dark:bg-zinc-950">
          <div class="text-sm font-medium">迁移状态</div>
          <div class="mt-3 text-sm text-muted-foreground">
            Vue3 前端、Koa3 API、Docker 镜像入口已就绪。
          </div>
        </div>
      </div>

      <div v-if="errorMessage" class="mt-4 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
        {{ errorMessage }}
      </div>
    </section>
  </main>
</template>
