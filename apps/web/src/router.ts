import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { $fetch, useState } from './nuxt-compat'

import IndexPage from './pages/index.vue'

type AuthMe = {
  user?: { role?: string } | null
  setupRequired?: boolean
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

router.beforeEach(async (to) => {
  const publicRoutes = new Set(['/login', '/setup'])
  const isPublic = publicRoutes.has(to.path) || to.meta.public
  const authState = useState<AuthMe | null>('auth-me', () => null)
  let auth = authState.value

  if (!auth) {
    try {
      auth = await $fetch<AuthMe>('/api/auth/me', {
        credentials: 'include',
      })
      authState.value = auth
    } catch {
      auth = { user: null, setupRequired: false }
    }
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
