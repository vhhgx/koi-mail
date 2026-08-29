import { prisma } from '../../../utils/prisma'
import { encryptSecret } from '../../../utils/crypto'
import { providerDefaults, getOAuthRedirectUri, type MailProvider } from '../../../utils/providers'
import { auditFailure, auditSuccess } from '../../../utils/audit'

export default defineEventHandler(async (event) => {
  const provider = getRouterParam(event, 'provider') as MailProvider
  const query = getQuery(event)
  const code = typeof query.code === 'string' ? query.code : ''
  const state = typeof query.state === 'string' ? query.state : ''

  if ((provider !== 'gmail' && provider !== 'outlook') || !code) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid OAuth callback' })
  }

  let reconnectContext: { accountId?: string, returnTo?: string } = {}
  try {
    const stateCookieName = `lumina_oauth_state_${provider}`
    const expectedState = getCookie(event, stateCookieName)
    deleteCookie(event, stateCookieName, {
      path: `/api/oauth/${provider}`,
    })
    reconnectContext = parseReconnectContext(getCookie(event, `lumina_oauth_context_${provider}`))
    deleteCookie(event, `lumina_oauth_context_${provider}`, {
      path: `/api/oauth/${provider}`,
    })

    if (!state || !expectedState || state !== expectedState) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid OAuth state' })
    }

    const redirectUri = getOAuthRedirectUri(provider, getRequestURL(event).origin)
    const token = provider === 'gmail'
      ? await exchangeGmailCode(code, redirectUri)
      : await exchangeOutlookCode(code, redirectUri)

    if (!token.email) {
      throw createError({ statusCode: 400, statusMessage: 'OAuth response did not include an email address' })
    }

    const reconnectAccount = reconnectContext.accountId
      ? await prisma.account.findUnique({ where: { id: reconnectContext.accountId } })
      : null
    if (reconnectContext.accountId && !reconnectAccount) {
      throw createError({ statusCode: 404, statusMessage: 'Account not found' })
    }
    if (reconnectAccount && reconnectAccount.email.toLowerCase() !== token.email.toLowerCase()) {
      throw createError({ statusCode: 400, statusMessage: `OAuth account mismatch: expected ${reconnectAccount.email}, got ${token.email}` })
    }

    const defaults = providerDefaults[provider]
    const accountData = {
      provider,
      authType: 'oauth',
      status: 'connected',
      lastError: null,
      host: defaults.imapHost,
      port: defaults.imapPort,
      tls: defaults.tls,
      username: token.email,
      smtpHost: defaults.smtpHost,
      smtpPort: defaults.smtpPort,
      smtpTls: defaults.smtpTls,
      smtpUsername: token.email,
      oauthProvider: provider,
      oauthAccessToken: encryptSecret(token.accessToken),
      ...(token.refreshToken ? { oauthRefreshToken: encryptSecret(token.refreshToken) } : {}),
      oauthExpiresAt: token.expiresAt,
      oauthScopes: defaults.scopes.join(' '),
      oauthRedirectUri: redirectUri,
    }

    const connectedAccount = reconnectAccount
      ? await prisma.account.update({
        where: { id: reconnectAccount.id },
        data: accountData,
      })
      : await prisma.account.upsert({
        where: { email: token.email },
        create: {
          ...accountData,
          email: token.email,
        },
        update: accountData,
      })
    await auditSuccess(event, {
      action: reconnectAccount ? 'account.oauth.reauthorize' : 'account.oauth.connect',
      targetType: 'account',
      targetId: connectedAccount.id,
      accountId: connectedAccount.id,
      metadata: { provider, redirectUri },
    })

    return redirectOAuthResult(event, provider, 'success', `${token.email} connected`, reconnectContext.returnTo)
  } catch (error) {
    await auditFailure(event, {
      action: reconnectContext.accountId ? 'account.oauth.reauthorize' : 'account.oauth.connect',
      targetType: 'account',
      targetId: reconnectContext.accountId ?? null,
      accountId: reconnectContext.accountId ?? null,
      errorSummary: getOAuthErrorMessage(error),
      metadata: { provider },
    })
    return redirectOAuthResult(event, provider, 'error', getOAuthErrorMessage(error), reconnectContext.returnTo)
  }
})

function redirectOAuthResult(event: Parameters<typeof sendRedirect>[0], provider: MailProvider, status: 'success' | 'error', message: string, returnTo = '/') {
  const url = new URL(returnTo.startsWith('/') ? returnTo : '/', getRequestURL(event))
  url.searchParams.set('oauth', status)
  url.searchParams.set('provider', provider)
  url.searchParams.set('message', message)
  return sendRedirect(event, url.pathname + url.search)
}

function parseReconnectContext(value?: string) {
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

function getOAuthErrorMessage(error: unknown) {
  if (error && typeof error === 'object' && 'statusMessage' in error && typeof error.statusMessage === 'string') {
    return error.statusMessage
  }
  return error instanceof Error ? error.message : 'OAuth connection failed'
}

type OAuthTokenResponse = {
  access_token?: string
  refresh_token?: string
  expires_in?: string | number
  id_token?: string
  error?: string
  error_description?: string
}

async function exchangeGmailCode(code: string, redirectUri: string) {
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
  if (!response.ok) {
    throw createError({ statusCode: 502, statusMessage: token.error_description || 'Gmail token exchange failed' })
  }

  if (!token.access_token) {
    throw createError({ statusCode: 502, statusMessage: 'Gmail token exchange did not return an access token' })
  }

  const email = extractEmailFromIdToken(token.id_token) || await fetchGmailProfileEmail(token.access_token)
  if (!email) {
    throw createError({ statusCode: 502, statusMessage: 'Gmail OAuth response did not include an email address' })
  }

  return {
    email,
    accessToken: token.access_token,
    refreshToken: token.refresh_token,
    expiresAt: token.expires_in ? new Date(Date.now() + Number(token.expires_in) * 1000) : null,
  }
}

async function exchangeOutlookCode(code: string, redirectUri: string) {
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
  if (!response.ok) {
    throw createError({ statusCode: 502, statusMessage: token.error_description || 'Outlook token exchange failed' })
  }

  if (!token.access_token) {
    throw createError({ statusCode: 502, statusMessage: 'Outlook token exchange did not return an access token' })
  }

  const email = extractEmailFromIdToken(token.id_token) || await fetchOutlookProfileEmail(token.access_token)
  if (!email) {
    throw createError({ statusCode: 502, statusMessage: 'Outlook OAuth response did not include an email address' })
  }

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
  if (!profileResponse.ok) {
    return null
  }

  return typeof profile.email === 'string' ? profile.email : null
}

async function fetchOutlookProfileEmail(accessToken: string) {
  const profileResponse = await fetch('https://graph.microsoft.com/v1.0/me', {
    headers: { authorization: `Bearer ${accessToken}` },
  })
  const profile = await profileResponse.json()
  if (!profileResponse.ok) {
    return null
  }

  return typeof profile.mail === 'string' && profile.mail
    ? profile.mail
    : typeof profile.userPrincipalName === 'string'
      ? profile.userPrincipalName
      : null
}
