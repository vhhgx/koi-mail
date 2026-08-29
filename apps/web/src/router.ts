import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { $fetch, setCompatRouter, useState } from './nuxt-compat'

import IndexPage from './pages/index.vue'

type AuthMe = {
  user?: { role?: string } | null
  setupRequired?: boolean
}

const routes: RouteRecordRaw[] = [
  { path: '/', component: IndexPage },
  { path: '/login', component: () => import('./pages/login.vue') },
  { path: '/setup', component: () => import('./pages/setup.vue') },
  { path: '/compose', component: () => import('./pages/compose.vue') },
  { path: '/settings', component: () => import('./pages/settings.vue') },
  { path: '/rules', component: () => import('./pages/rules.vue') },
  { path: '/notifications', component: () => import('./pages/notifications.vue') },
  { path: '/templates', component: () => import('./pages/templates.vue') },
  { path: '/agent/authorize', component: () => import('./pages/agent/authorize.vue'), meta: { public: true } },
  { path: '/admin/account-health', component: () => import('./pages/admin/account-health.vue'), meta: { admin: true } },
  { path: '/admin/agents', component: () => import('./pages/admin/agents.vue'), meta: { admin: true } },
  { path: '/admin/audit', component: () => import('./pages/admin/audit.vue'), meta: { admin: true } },
  { path: '/admin/authorizations', component: () => import('./pages/admin/authorizations.vue'), meta: { admin: true } },
  { path: '/admin/contacts', component: () => import('./pages/admin/contacts.vue'), meta: { admin: true } },
  { path: '/admin/groups', component: () => import('./pages/admin/groups.vue'), meta: { admin: true } },
  { path: '/admin/retry-jobs', component: () => import('./pages/admin/retry-jobs.vue'), meta: { admin: true } },
  { path: '/admin/sessions', component: () => import('./pages/admin/sessions.vue'), meta: { admin: true } },
  { path: '/admin/system-settings', component: () => import('./pages/admin/system-settings.vue'), meta: { admin: true } },
  { path: '/admin/users', component: () => import('./pages/admin/users.vue'), meta: { admin: true } },
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
})

setCompatRouter(router)

router.beforeEach(async (to) => {
  const publicRoutes = new Set(['/login', '/setup'])
  const isPublic = publicRoutes.has(to.path) || to.meta.public
  const authState = useState<AuthMe | null>('auth-me', () => null)
  let auth = authState.value

  if (!auth) {
    auth = await $fetch<AuthMe>('/api/auth/me', {
      credentials: 'include',
    }).catch(() => ({ user: null, setupRequired: false }))
    authState.value = auth
  }

  const user = auth?.user ?? null
  const setupRequired = Boolean(auth?.setupRequired)

  if (setupRequired && to.path !== '/setup') {
    return { path: '/setup' }
  }

  if (!setupRequired && to.path === '/setup') {
    return user ? { path: '/' } : { path: '/login' }
  }

  if (!user && !isPublic) {
    return { path: '/login', query: { redirect: to.fullPath } }
  }

  if (user && to.path === '/login') {
    return { path: '/' }
  }

  if (to.meta.admin && user?.role !== 'admin') {
    return { path: '/' }
  }
})
