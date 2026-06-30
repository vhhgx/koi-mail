export default defineNuxtRouteMiddleware(async (to) => {
  const publicRoutes = new Set(['/login', '/setup'])
  const cachedAuth = useNuxtData<{ user?: { role?: string } | null, setupRequired?: boolean }>('auth-me')
  let auth = cachedAuth.data.value

  if (!auth) {
    const { data } = await useFetch('/api/auth/me', {
      key: 'auth-me',
      credentials: 'include',
    })
    auth = data.value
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
