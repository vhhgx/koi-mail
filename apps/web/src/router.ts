import { watch } from 'vue'
import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { $fetch, useState } from './nuxt-compat'

import IndexPage from './pages/index.vue'

type AuthMe = {
  user?: { role?: string } | null
  setupRequired?: boolean
}

const AUTH_CACHE_KEY = 'lumina-auth-me-cache-v1'
let authRevalidationStarted = false

function readCachedAuth(): AuthMe | null {
  try {
    const raw = sessionStorage.getItem(AUTH_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AuthMe | null
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

function writeCachedAuth(value: AuthMe | null) {
  try {
    if (value?.user) {
      sessionStorage.setItem(AUTH_CACHE_KEY, JSON.stringify(value))
    } else {
      sessionStorage.removeItem(AUTH_CACHE_KEY)
    }
  } catch {
    // ignore storage errors
  }
}

const routes: RouteRecordRaw[] = [
  { path: '/', name: 'mailbox', component: IndexPage },
  { path: '/login', name: 'login', component: () => import('./pages/login.vue') },
  { path: '/setup', name: 'setup', component: () => import('./pages/setup.vue') },
  { path: '/compose', name: 'compose', component: () => import('./pages/compose.vue') },
  { path: '/settings', name: 'settings', component: () => import('./pages/settings.vue') },
  { path: '/rules', name: 'rules', component: () => import('./pages/rules.vue') },
  { path: '/notifications', name: 'notifications', component: () => import('./pages/notifications.vue') },
  { path: '/templates', name: 'templates', component: () => import('./pages/templates.vue') },
  { path: '/agent/authorize', name: 'agent-authorize', component: () => import('./pages/agent/authorize.vue'), meta: { public: true } },
  { path: '/admin/account-health', name: 'admin-account-health', component: () => import('./pages/admin/account-health.vue'), meta: { admin: true } },
  { path: '/admin/agents', name: 'admin-agents', component: () => import('./pages/admin/agents.vue'), meta: { admin: true } },
  { path: '/admin/audit', name: 'admin-audit', component: () => import('./pages/admin/audit.vue'), meta: { admin: true } },
  { path: '/admin/authorizations', name: 'admin-authorizations', component: () => import('./pages/admin/authorizations.vue'), meta: { admin: true } },
  { path: '/admin/contacts', name: 'admin-contacts', component: () => import('./pages/admin/contacts.vue'), meta: { admin: true } },
  { path: '/admin/groups', name: 'admin-groups', component: () => import('./pages/admin/groups.vue'), meta: { admin: true } },
  { path: '/admin/retry-jobs', name: 'admin-retry-jobs', component: () => import('./pages/admin/retry-jobs.vue'), meta: { admin: true } },
  { path: '/admin/sessions', name: 'admin-sessions', component: () => import('./pages/admin/sessions.vue'), meta: { admin: true } },
  { path: '/admin/system-settings', name: 'admin-system-settings', component: () => import('./pages/admin/system-settings.vue'), meta: { admin: true } },
  { path: '/admin/users', name: 'admin-users', component: () => import('./pages/admin/users.vue'), meta: { admin: true } },
  { path: '/:pathMatch(.*)*', redirect: { name: 'mailbox', params: {} } },
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: (_to, _from, savedPosition) => savedPosition ?? { top: 0 },
})

const sharedAuthState = useState<AuthMe | null>('auth-me', () => null)
watch(sharedAuthState, (next) => {
  writeCachedAuth(next)
})

// 本次页面加载内是否已用实时接口确认过身份。缓存命中不算，
// 管理员路由必须建立在实时确认之上。
let authIsFresh = false
let inflightAuthRequest: Promise<AuthMe> | null = null

// 前台守卫与后台重验共用同一个 in-flight 请求，避免冷启动重复打 /api/auth/me。
function fetchFreshAuth() {
  inflightAuthRequest ??= $fetch<AuthMe>('/api/auth/me', { credentials: 'include' })
    .finally(() => {
      inflightAuthRequest = null
    })
  return inflightAuthRequest
}

function revalidateAuthInBackground() {
  if (authRevalidationStarted) return
  authRevalidationStarted = true
  void fetchFreshAuth()
    .then((fresh) => {
      sharedAuthState.value = fresh
      authIsFresh = true
      const current = router.currentRoute.value
      const publicRoutes = new Set(['/login', '/setup'])
      const isPublic = publicRoutes.has(current.path) || Boolean(current.meta.public)
      if (fresh.setupRequired && current.path !== '/setup') {
        void router.replace({ name: 'setup' })
      } else if (!fresh.user && !isPublic) {
        void router.replace({ name: 'login', query: { redirect: current.fullPath } })
      } else if (current.meta.admin && fresh.user?.role !== 'admin') {
        void router.replace({ name: 'mailbox' })
      }
    })
    .catch(() => {
      // Keep current view on transient network error
    })
}

router.beforeEach(async (to) => {
  const publicRoutes = new Set(['/login', '/setup'])
  const isPublic = publicRoutes.has(to.path) || to.meta.public
  let auth = sharedAuthState.value

  if (!auth) {
    const cached = readCachedAuth()
    if (cached?.user) {
      auth = cached
      sharedAuthState.value = cached
      authIsFresh = false
      revalidateAuthInBackground()
    } else {
      try {
        auth = await fetchFreshAuth()
      } catch {
        auth = { user: null, setupRequired: false }
      }
      sharedAuthState.value = auth
      authIsFresh = true
    }
  }

  // 管理员路由不能只信缓存或上一次导航留下的状态：会话/角色被吊销后必须立即拦截。
  if (to.meta.admin && !authIsFresh) {
    try {
      auth = await fetchFreshAuth()
    } catch {
      auth = { user: null, setupRequired: false }
    }
    sharedAuthState.value = auth
    authIsFresh = true
  }

  const user = auth?.user ?? null
  const setupRequired = Boolean(auth?.setupRequired)

  if (setupRequired && to.path !== '/setup') {
    return { name: 'setup' }
  }

  if (!setupRequired && to.path === '/setup') {
    return user ? { name: 'mailbox' } : { name: 'login' }
  }

  if (!user && !isPublic) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }

  if (user && to.path === '/login') {
    return { name: 'mailbox' }
  }

  if (to.meta.admin && user?.role !== 'admin') {
    return { name: 'mailbox' }
  }
})
