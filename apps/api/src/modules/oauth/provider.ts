import type Koa from 'koa'
import { createHttpError } from '../../shared/errors.js'

type OAuthProvider = 'gmail' | 'outlook'

export function normalizeOAuthProvider(value: unknown): OAuthProvider {
  if (value === 'gmail' || value === 'outlook') return value
  throw createHttpError(400, 'Unsupported OAuth provider', 'OAUTH_PROVIDER_INVALID')
}

export function getProviderEnv(provider: OAuthProvider, key: 'CLIENT_ID' | 'CLIENT_SECRET') {
  return provider === 'gmail' ? process.env[`GMAIL_${key}`] : process.env[`OUTLOOK_${key}`]
}

export function getOAuthClientConfig(provider: OAuthProvider) {
  if (provider === 'gmail') {
    return {
      envPrefix: 'GMAIL',
      clientId: process.env.GMAIL_CLIENT_ID,
      clientSecret: process.env.GMAIL_CLIENT_SECRET,
    }
  }
  return {
    envPrefix: 'OUTLOOK',
    clientId: process.env.OUTLOOK_CLIENT_ID,
    clientSecret: process.env.OUTLOOK_CLIENT_SECRET,
  }
}

export function redirectOAuthResult(ctx: Koa.Context, provider: OAuthProvider, status: 'success' | 'error', message: string, returnTo = '/') {
  const url = new URL(returnTo.startsWith('/') ? returnTo : '/', 'http://koi.local')
  url.searchParams.set('oauth', status)
  url.searchParams.set('provider', provider)
  url.searchParams.set('message', message)
  ctx.redirect(`${url.pathname}${url.search}`)
}

export function parseReconnectContext(value?: string) {
  if (!value) return {}
  try {
    const context = JSON.parse(value)
    return {
      ...(typeof context.accountId === 'string' ? { accountId: context.accountId } : {}),
      ...(typeof context.returnTo === 'string' && context.returnTo.startsWith('/') ? { returnTo: context.returnTo } : {}),
    }
  } catch {
    return {}
  }
}

export function oauthAccountSettingsPath(accountId: string) {
  return `/settings?section=accounts&accountId=${encodeURIComponent(accountId)}`
}

export function getOAuthErrorMessage(error: unknown) {
  if (typeof error === 'object' && error && 'message' in error && typeof error.message === 'string') {
    return error.message
  }
  return 'OAuth connection failed'
}

type OAuthTokenResponse = {
  access_token?: string
  refresh_token?: string
  expires_in?: string | number
  id_token?: string
  error?: string
  error_description?: string
}

export async function exchangeGmailCode(code: string, redirectUri: string) {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GMAIL_CLIENT_ID || '',
      client_secret: process.env.GMAIL_CLIENT_SECRET || '',
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  })
  const token = await response.json() as OAuthTokenResponse
  if (!response.ok) throw createHttpError(502, token.error_description || 'Gmail token exchange failed', 'OAUTH_TOKEN_EXCHANGE_FAILED')
  if (!token.access_token) throw createHttpError(502, 'Gmail token exchange did not return an access token', 'OAUTH_ACCESS_TOKEN_MISSING')
  const email = extractEmailFromIdToken(token.id_token) || await fetchGmailProfileEmail(token.access_token)
  if (!email) throw createHttpError(502, 'Gmail OAuth response did not include an email address', 'OAUTH_EMAIL_MISSING')
  return {
    email,
    accessToken: token.access_token,
    refreshToken: token.refresh_token,
    expiresAt: token.expires_in ? new Date(Date.now() + Number(token.expires_in) * 1000) : null,
  }
}

export async function exchangeOutlookCode(code: string, redirectUri: string) {
  const response = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.OUTLOOK_CLIENT_ID || '',
      client_secret: process.env.OUTLOOK_CLIENT_SECRET || '',
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  })
  const token = await response.json() as OAuthTokenResponse
  if (!response.ok) throw createHttpError(502, token.error_description || 'Outlook token exchange failed', 'OAUTH_TOKEN_EXCHANGE_FAILED')
  if (!token.access_token) throw createHttpError(502, 'Outlook token exchange did not return an access token', 'OAUTH_ACCESS_TOKEN_MISSING')
  const email = extractEmailFromIdToken(token.id_token) || await fetchOutlookProfileEmail(token.access_token)
  if (!email) throw createHttpError(502, 'Outlook OAuth response did not include an email address', 'OAUTH_EMAIL_MISSING')
  return {
    email,
    accessToken: token.access_token,
    refreshToken: token.refresh_token,
    expiresAt: token.expires_in ? new Date(Date.now() + Number(token.expires_in) * 1000) : null,
  }
}

function extractEmailFromIdToken(idToken?: string) {
  const payload = decodeJwtPayload(idToken)
  const email = payload?.email || payload?.preferred_username || payload?.upn
  return typeof email === 'string' && email.includes('@') ? email : null
}

function decodeJwtPayload(idToken?: string): Record<string, unknown> | null {
  if (!idToken) return null
  const [, payload] = idToken.split('.')
  if (!payload) return null
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>
  } catch {
    return null
  }
}

async function fetchGmailProfileEmail(accessToken: string) {
  const profileResponse = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { authorization: `Bearer ${accessToken}` },
  })
  const profile = await profileResponse.json()
  if (!profileResponse.ok) return null
  return typeof profile.email === 'string' ? profile.email : null
}

async function fetchOutlookProfileEmail(accessToken: string) {
  const profileResponse = await fetch('https://graph.microsoft.com/v1.0/me', {
    headers: { authorization: `Bearer ${accessToken}` },
  })
  const profile = await profileResponse.json()
  if (!profileResponse.ok) return null
  return typeof profile.mail === 'string' && profile.mail
    ? profile.mail
    : typeof profile.userPrincipalName === 'string'
      ? profile.userPrincipalName
      : null
}
