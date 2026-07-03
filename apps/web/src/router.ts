import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { $fetch, setCompatRouter, useState } from './nuxt-compat'

import IndexPage from './pages/index.vue'
import LoginPage from './pages/login.vue'
import SetupPage from './pages/setup.vue'
import ComposePage from './pages/compose.vue'
import SettingsPage from './pages/settings.vue'
import RulesPage from './pages/rules.vue'
import NotificationsPage from './pages/notifications.vue'
import TemplatesPage from './pages/templates.vue'
import AgentAuthorizePage from './pages/agent/authorize.vue'
import AdminAccountHealthPage from './pages/admin/account-health.vue'
import AdminAgentsPage from './pages/admin/agents.vue'
import AdminAuditPage from './pages/admin/audit.vue'
import AdminAuthorizationsPage from './pages/admin/authorizations.vue'
import AdminContactsPage from './pages/admin/contacts.vue'
import AdminGroupsPage from './pages/admin/groups.vue'
import AdminRetryJobsPage from './pages/admin/retry-jobs.vue'
import AdminSessionsPage from './pages/admin/sessions.vue'
import AdminSystemSettingsPage from './pages/admin/system-settings.vue'
import AdminUsersPage from './pages/admin/users.vue'

type AuthMe = {
  user?: { role?: string } | null
  setupRequired?: boolean
}

const routes: RouteRecordRaw[] = [
  { path: '/', component: IndexPage },
  { path: '/login', component: LoginPage },
  { path: '/setup', component: SetupPage },
  { path: '/compose', component: ComposePage },
  { path: '/settings', component: SettingsPage },
  { path: '/rules', component: RulesPage },
  { path: '/notifications', component: NotificationsPage },
  { path: '/templates', component: TemplatesPage },
  { path: '/agent/authorize', component: AgentAuthorizePage, meta: { public: true } },
  { path: '/admin/account-health', component: AdminAccountHealthPage, meta: { admin: true } },
  { path: '/admin/agents', component: AdminAgentsPage, meta: { admin: true } },
  { path: '/admin/audit', component: AdminAuditPage, meta: { admin: true } },
  { path: '/admin/authorizations', component: AdminAuthorizationsPage, meta: { admin: true } },
  { path: '/admin/contacts', component: AdminContactsPage, meta: { admin: true } },
  { path: '/admin/groups', component: AdminGroupsPage, meta: { admin: true } },
  { path: '/admin/retry-jobs', component: AdminRetryJobsPage, meta: { admin: true } },
  { path: '/admin/sessions', component: AdminSessionsPage, meta: { admin: true } },
  { path: '/admin/system-settings', component: AdminSystemSettingsPage, meta: { admin: true } },
  { path: '/admin/users', component: AdminUsersPage, meta: { admin: true } },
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
