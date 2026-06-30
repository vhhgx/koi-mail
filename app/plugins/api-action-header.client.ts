const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export default defineNuxtPlugin(() => {
  const originalFetch = globalThis.$fetch
  const securedFetch = originalFetch.create({
    onRequest({ request, options }) {
      const method = normalizeMethod(options.method)
      if (!MUTATING_METHODS.has(method) || !isInternalApiRequest(request)) {
        return
      }

      const headers = new Headers(options.headers as HeadersInit | undefined)
      headers.set('X-Lumina-Action', 'true')
      options.headers = headers
    },
  })

  globalThis.$fetch = securedFetch as typeof globalThis.$fetch
})

function normalizeMethod(method: unknown) {
  return typeof method === 'string' ? method.toUpperCase() : 'GET'
}

function isInternalApiRequest(request: unknown) {
  if (typeof request === 'string') {
    return request.startsWith('/api/')
  }
  if (request instanceof URL) {
    return request.origin === window.location.origin && request.pathname.startsWith('/api/')
  }
  if (request instanceof Request) {
    try {
      const url = new URL(request.url)
      return url.origin === window.location.origin && url.pathname.startsWith('/api/')
    } catch {
      return false
    }
  }
  return false
}
