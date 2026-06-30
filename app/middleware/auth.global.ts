type AuthMe = {
  user?: { role?: string } | null
  setupRequired?: boolean
}

export default defineNuxtRouteMiddleware(async (to) => {
  const publicRoutes = new Set(['/login', '/setup'])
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
    return navigateTo('/setup')
  }

  if (!setupRequired && to.path === '/setup') {
    return navigateTo(user ? '/' : '/login')
  }

  if (!user && !publicRoutes.has(to.path)) {
    return navigateTo({ path: '/login', query: { redirect: to.fullPath } })
  }

  if (user && to.path === '/login') {
    return navigateTo('/')
  }

  if (to.path === '/settings' && user?.role !== 'admin') {
    return navigateTo('/')
  }

  if (to.path.startsWith('/admin') && user?.role !== 'admin') {
    return navigateTo('/')
  }
})
