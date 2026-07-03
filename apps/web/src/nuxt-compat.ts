import { isRef, ref, toValue, watch, type Ref } from 'vue'
import type { Router, RouteLocationRaw } from 'vue-router'

// Temporary migration bridge for the former Nuxt SPA code.
// Keep this file small: new Vue code should prefer explicit router/API helpers.
type FetchOptions = {
  method?: string
  body?: unknown
  headers?: HeadersInit
  query?: unknown
  params?: unknown
  credentials?: RequestCredentials
}

type AsyncDataOptions<T> = {
  default?: () => T
  watch?: unknown[]
  query?: unknown
  key?: string
}

type AsyncDataResult<T> = {
  data: Ref<T>
  pending: Ref<boolean>
  error: Ref<unknown>
  refresh: () => Promise<T>
  then: <TResult1 = AsyncDataResult<T>, TResult2 = never>(
    onfulfilled?: ((value: AsyncDataResult<T>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ) => Promise<TResult1 | TResult2>
}

const states = new Map<string, Ref<unknown>>()
const refreshers = new Map<string, Set<() => Promise<unknown>>>()
let activeRouter: Router | null = null

export function setCompatRouter(router: Router) {
  activeRouter = router
}

export function useState<T>(key: string, init?: () => T): Ref<T> {
  if (!states.has(key)) {
    states.set(key, ref(init?.() ?? null))
  }

  return states.get(key) as Ref<T>
}

export async function navigateTo(target: string | RouteLocationRaw) {
  if (typeof target === 'string' && /^(https?:)?\/\//.test(target)) {
    window.location.href = target
    return
  }

  if (!activeRouter) {
    throw new Error('Router is not initialized')
  }

  await activeRouter.push(target)
}

export async function refreshNuxtData(key?: string) {
  const selected = key ? refreshers.get(key) : new Set([...refreshers.values()].flatMap((items) => [...items]))
  if (!selected) return
  await Promise.all([...selected].map((refresh) => refresh()))
}

export function useFetch<T>(request: string | (() => string), options: AsyncDataOptions<T> & FetchOptions = {}) {
  return createAsyncData<T>(
    options.key ?? (typeof request === 'string' ? request : undefined),
    () => $fetch<T>(typeof request === 'function' ? request() : request, options),
    options,
  )
}

export function useAsyncData<T>(
  key: string,
  handler: () => Promise<T> | T,
  options: AsyncDataOptions<T> = {},
) {
  return createAsyncData<T>(key, handler, options)
}

function createAsyncData<T>(
  key: string | undefined,
  handler: () => Promise<T> | T,
  options: AsyncDataOptions<T>,
): AsyncDataResult<T> {
  const data = ref(options.default?.() ?? null) as Ref<T>
  const pending = ref(false)
  const error = ref<unknown>(null)
  let currentRun = 0

  const refresh = async () => {
    const run = ++currentRun
    pending.value = true
    error.value = null
    try {
      const value = await handler()
      if (run === currentRun) {
        data.value = value
      }
      return value
    } catch (caught) {
      if (run === currentRun) {
        error.value = caught
      }
      throw caught
    } finally {
      if (run === currentRun) {
        pending.value = false
      }
    }
  }

  if (key) {
    const keyRefreshers = refreshers.get(key) ?? new Set()
    keyRefreshers.add(refresh as () => Promise<unknown>)
    refreshers.set(key, keyRefreshers)
  }

  const initial = refresh().catch(() => undefined)

  if (options.watch?.length) {
    watch(options.watch as never[], () => {
      void refresh().catch(() => undefined)
    }, { deep: true })
  }

  const result = {
    data,
    pending,
    error,
    refresh,
    then(onfulfilled, onrejected) {
      return initial.then(() => result).then(onfulfilled, onrejected)
    },
  } satisfies AsyncDataResult<T>

  return result
}

export async function $fetch<T = unknown>(request: string | URL | Request, options: FetchOptions = {}): Promise<T> {
  const url = buildUrl(request, options.query ?? options.params)
  const method = (options.method ?? 'GET').toUpperCase()
  const headers = new Headers(options.headers)
  const init: RequestInit = {
    method,
    headers,
    credentials: options.credentials ?? 'include',
  }

  if (options.body instanceof FormData) {
    init.body = options.body
  } else if (typeof options.body !== 'undefined') {
    headers.set('content-type', headers.get('content-type') ?? 'application/json')
    init.body = typeof options.body === 'string' ? options.body : JSON.stringify(toPlainValue(options.body))
  }

  if (isInternalMutatingApi(url, method)) {
    headers.set('x-lumina-action', 'true')
  }

  const response = await fetch(url, init)
  const contentType = response.headers.get('content-type') ?? ''
  const payload = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : await response.text()

  if (!response.ok) {
    throw createFetchError(response, payload)
  }

  return payload as T
}

function buildUrl(request: string | URL | Request, query?: unknown) {
  const raw = request instanceof Request ? request.url : request.toString()
  const url = new URL(raw, window.location.origin)
  const normalizedQuery = toPlainValue(query)

  if (normalizedQuery && typeof normalizedQuery === 'object' && !Array.isArray(normalizedQuery)) {
    for (const [key, value] of Object.entries(normalizedQuery as Record<string, unknown>)) {
      if (typeof value === 'undefined' || value === null || value === '') continue
      if (Array.isArray(value)) {
        for (const item of value) {
          if (typeof item !== 'undefined' && item !== null && item !== '') {
            url.searchParams.append(key, String(item))
          }
        }
      } else {
        url.searchParams.set(key, String(value))
      }
    }
  }

  return url.pathname.startsWith('/') && url.origin === window.location.origin
    ? `${url.pathname}${url.search}${url.hash}`
    : url.toString()
}

function toPlainValue(value: unknown): unknown {
  const unwrapped = toValue(value)
  if (isRef(unwrapped)) return toPlainValue(unwrapped.value)
  if (Array.isArray(unwrapped)) return unwrapped.map((item) => toPlainValue(item))
  if (unwrapped && typeof unwrapped === 'object') {
    return Object.fromEntries(Object.entries(unwrapped as Record<string, unknown>).map(([key, item]) => [key, toPlainValue(item)]))
  }
  return unwrapped
}

function isInternalMutatingApi(url: string, method: string) {
  return ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)
    && url.startsWith('/api/')
    && !url.startsWith('/api/auth/login')
    && url !== '/api/setup'
    && url !== '/api/setup/'
}

function createFetchError(response: Response, payload: unknown) {
  const message = extractErrorMessage(payload) ?? response.statusText ?? 'Request failed'
  const error = new Error(message) as Error & {
    status?: number
    statusCode?: number
    data?: unknown
  }
  error.status = response.status
  error.statusCode = response.status
  error.data = payload
  return error
}

function extractErrorMessage(payload: unknown) {
  if (!payload || typeof payload !== 'object') return null
  const record = payload as Record<string, unknown>
  if (typeof record.message === 'string') return record.message
  if (record.error && typeof record.error === 'object') {
    const nested = record.error as Record<string, unknown>
    if (typeof nested.message === 'string') return nested.message
  }
  return null
}
