import { prisma } from '../../../utils/prisma'
import { providerDefaults, getOAuthRedirectUri, type MailProvider } from '../../../utils/providers'
import { requireAdmin } from '../../../utils/auth'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const provider = getRouterParam(event, 'provider') as MailProvider

  if (provider !== 'gmail' && provider !== 'outlook') {
    throw createError({ statusCode: 400, statusMessage: 'Unsupported OAuth provider' })
  }

  const query = getQuery(event)
  if (Array.isArray(query.accountId)) {
    return redirectOAuthResult(event, provider, 'error', 'accountId must be provided once')
  }
  const accountId = typeof query.accountId === 'string' && query.accountId.trim() ? query.accountId.trim() : ''
  const returnTo = accountId ? oauthAccountSettingsPath(accountId) : '/'
  if (accountId) {
    const account = await prisma.account.findUnique({
      where: { id: accountId },
      select: { id: true, provider: true, oauthProvider: true, authType: true },
    })

    if (!account) {
      return redirectOAuthResult(event, provider, 'error', 'Account not found', returnTo)
    }
    if (account.authType !== 'oauth' || (account.oauthProvider || account.provider) !== provider) {
      return redirectOAuthResult(event, provider, 'error', `Selected account is not a ${provider} OAuth account`, returnTo)
    }
  }

  const config = getOAuthClientConfig(provider)
  if (!config.clientId || !config.clientSecret) {
    return redirectOAuthResult(event, provider, 'error', `${config.envPrefix}_CLIENT_ID and ${config.envPrefix}_CLIENT_SECRET must be configured`, returnTo)
  }

  const state = crypto.randomUUID()
  setCookie(event, `lumina_oauth_state_${provider}`, state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: `/api/oauth/${provider}`,
    maxAge: 10 * 60,
  })
  if (accountId) {
    setCookie(event, `lumina_oauth_context_${provider}`, JSON.stringify({ accountId, returnTo }), {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: `/api/oauth/${provider}`,
      maxAge: 10 * 60,
    })
  } else {
    deleteCookie(event, `lumina_oauth_context_${provider}`, {
      path: `/api/oauth/${provider}`,
    })
  }

  if (provider === 'gmail') {
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
    url.searchParams.set('client_id', config.clientId)
    url.searchParams.set('redirect_uri', getOAuthRedirectUri('gmail', getRequestURL(event).origin))
    url.searchParams.set('response_type', 'code')
    url.searchParams.set('access_type', 'offline')
    url.searchParams.set('prompt', 'consent')
    url.searchParams.set('scope', providerDefaults.gmail.scopes.join(' '))
    url.searchParams.set('state', state)
    return sendRedirect(event, url.toString())
  }

  const url = new URL('https://login.microsoftonline.com/common/oauth2/v2.0/authorize')
  url.searchParams.set('client_id', config.clientId)
  url.searchParams.set('redirect_uri', getOAuthRedirectUri('outlook', getRequestURL(event).origin))
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('response_mode', 'query')
  url.searchParams.set('scope', providerDefaults.outlook.scopes.join(' '))
  url.searchParams.set('state', state)
  return sendRedirect(event, url.toString())
})

function redirectOAuthResult(event: Parameters<typeof sendRedirect>[0], provider: MailProvider, status: 'success' | 'error', message: string, returnTo = '/') {
  const url = new URL(returnTo.startsWith('/') ? returnTo : '/', getRequestURL(event))
  url.searchParams.set('oauth', status)
  url.searchParams.set('provider', provider)
  url.searchParams.set('message', message)
  return sendRedirect(event, url.pathname + url.search)
}

function oauthAccountSettingsPath(accountId: string) {
  return `/settings?section=accounts&accountId=${encodeURIComponent(accountId)}`
}

function getOAuthClientConfig(provider: MailProvider) {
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
