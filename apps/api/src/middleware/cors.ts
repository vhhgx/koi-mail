export function getAllowedCorsOrigins() {
  const origins = new Set<string>()
  const configured = [process.env.CORS_ALLOWED_ORIGINS, process.env.CORS_ORIGINS, process.env.WEB_ORIGIN]
    .flatMap((value) => value?.split(',') ?? [])
    .map((value) => normalizeCorsOrigin(value))
    .filter((value): value is string => Boolean(value))

  for (const origin of configured) origins.add(origin)

  const appBaseUrl = normalizeCorsOrigin(process.env.APP_BASE_URL)
  if (appBaseUrl) origins.add(appBaseUrl)

  if (process.env.NODE_ENV !== 'production') {
    origins.add('http://localhost:5173')
    origins.add('http://127.0.0.1:5173')
  }

  return origins
}

function normalizeCorsOrigin(value?: string) {
  if (!value?.trim()) return null
  try {
    const url = new URL(value.trim())
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.origin
  } catch {
    return null
  }
}
