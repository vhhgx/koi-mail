import type Router from '@koa/router'
import {
  exchangeGmailCode,
  exchangeOutlookCode,
  getOAuthClientConfig,
  getOAuthErrorMessage,
  getProviderEnv,
  normalizeOAuthProvider,
  oauthAccountSettingsPath,
  parseReconnectContext,
  redirectOAuthResult,
} from './provider.js'
import { createHttpError } from '../../shared/errors.js'
import { encryptSecret } from '../../../../../server/utils/crypto.js'
import { getCurrentUser, requireAdmin } from '../../shared/session.js'
import { getKoaRequestOrigin } from '../../shared/origin.js'
import { getOAuthRedirectUri, providerDefaults } from '../../../../../server/utils/providers.js'
import { isSecureRequest } from '../../middleware/security.js'
import { normalizeOptionalId } from '../../shared/request.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { randomBytes } from 'node:crypto'
import { writeAuditLog } from '../../shared/audit.js'

export function registerOauthRoutes(router: Router) {
  router.get('/api/oauth/config', async (ctx) => {
    await requireAdmin(ctx)
    const origin = getKoaRequestOrigin(ctx)
    ctx.body = {
      providers: (['gmail', 'outlook'] as const).map((provider) => {
        const clientId = getProviderEnv(provider, 'CLIENT_ID')
        const clientSecret = getProviderEnv(provider, 'CLIENT_SECRET')
        return {
          provider,
          clientIdConfigured: Boolean(clientId?.trim()),
          clientSecretConfigured: Boolean(clientSecret?.trim()),
          configured: Boolean(clientId?.trim() && clientSecret?.trim()),
          redirectUri: getOAuthRedirectUri(provider, origin),
          smtpPort: providerDefaults[provider].smtpPort,
          smtpTls: providerDefaults[provider].smtpTls,
          scopes: providerDefaults[provider].scopes,
        }
      }),
    }
  })

  router.get('/api/oauth/:provider/start', async (ctx) => {
    await requireAdmin(ctx)
    const provider = normalizeOAuthProvider(ctx.params.provider)
    const accountId = normalizeOptionalId(ctx.query.accountId, 'accountId') ?? ''
    const returnTo = accountId ? oauthAccountSettingsPath(accountId) : '/'
    if (accountId) {
      const account = await prisma.account.findUnique({
        where: { id: accountId, ownerUserId: null },
        select: { id: true, provider: true, oauthProvider: true, authType: true },
      })
      if (!account) {
        redirectOAuthResult(ctx, provider, 'error', 'Account not found', returnTo)
        return
      }
      if (account.authType !== 'oauth' || (account.oauthProvider || account.provider) !== provider) {
        redirectOAuthResult(ctx, provider, 'error', `Selected account is not a ${provider} OAuth account`, returnTo)
        return
      }
    }

    const config = getOAuthClientConfig(provider)
    if (!config.clientId || !config.clientSecret) {
      redirectOAuthResult(ctx, provider, 'error', `${config.envPrefix}_CLIENT_ID and ${config.envPrefix}_CLIENT_SECRET must be configured`, returnTo)
      return
    }

    const state = randomBytes(24).toString('base64url')
    ctx.cookies.set(`koi_oauth_state_${provider}`, state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecureRequest(ctx),
      path: `/api/oauth/${provider}`,
      maxAge: 10 * 60 * 1000,
    })
    if (accountId) {
      ctx.cookies.set(`koi_oauth_context_${provider}`, JSON.stringify({ accountId, returnTo }), {
        httpOnly: true,
        sameSite: 'lax',
        secure: isSecureRequest(ctx),
        path: `/api/oauth/${provider}`,
        maxAge: 10 * 60 * 1000,
      })
    } else {
      ctx.cookies.set(`koi_oauth_context_${provider}`, '', {
        path: `/api/oauth/${provider}`,
        maxAge: 0,
      })
    }

    if (provider === 'gmail') {
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
      url.searchParams.set('client_id', config.clientId)
      url.searchParams.set('redirect_uri', getOAuthRedirectUri('gmail', getKoaRequestOrigin(ctx)))
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('access_type', 'offline')
      url.searchParams.set('prompt', 'consent')
      url.searchParams.set('scope', providerDefaults.gmail.scopes.join(' '))
      url.searchParams.set('state', state)
      ctx.redirect(url.toString())
      return
    }

    const url = new URL('https://login.microsoftonline.com/common/oauth2/v2.0/authorize')
    url.searchParams.set('client_id', config.clientId)
    url.searchParams.set('redirect_uri', getOAuthRedirectUri('outlook', getKoaRequestOrigin(ctx)))
    url.searchParams.set('response_type', 'code')
    url.searchParams.set('response_mode', 'query')
    url.searchParams.set('scope', providerDefaults.outlook.scopes.join(' '))
    url.searchParams.set('state', state)
    ctx.redirect(url.toString())
  })

  router.get('/api/oauth/:provider/callback', async (ctx) => {
    const provider = normalizeOAuthProvider(ctx.params.provider)
    const code = typeof ctx.query.code === 'string' ? ctx.query.code : ''
    const state = typeof ctx.query.state === 'string' ? ctx.query.state : ''
    if (!code) {
      redirectOAuthResult(ctx, provider, 'error', 'Invalid OAuth callback')
      return
    }

    let reconnectContext: { accountId?: string, returnTo?: string } = {}
    try {
      const stateCookieName = `koi_oauth_state_${provider}`
      const expectedState = ctx.cookies.get(stateCookieName)
      ctx.cookies.set(stateCookieName, '', { path: `/api/oauth/${provider}`, maxAge: 0 })
      const contextCookieName = `koi_oauth_context_${provider}`
      reconnectContext = parseReconnectContext(ctx.cookies.get(contextCookieName))
      ctx.cookies.set(contextCookieName, '', { path: `/api/oauth/${provider}`, maxAge: 0 })

      if (!state || !expectedState || state !== expectedState) {
        throw createHttpError(400, 'Invalid OAuth state', 'OAUTH_STATE_INVALID')
      }

      const redirectUri = getOAuthRedirectUri(provider, getKoaRequestOrigin(ctx))
      const token = provider === 'gmail'
        ? await exchangeGmailCode(code, redirectUri)
        : await exchangeOutlookCode(code, redirectUri)

      if (!token.email) {
        throw createHttpError(400, 'OAuth response did not include an email address', 'OAUTH_EMAIL_MISSING')
      }

      const reconnectAccount = reconnectContext.accountId
        ? await prisma.account.findUnique({ where: { id: reconnectContext.accountId, ownerUserId: null } })
        : null
      if (reconnectContext.accountId && !reconnectAccount) {
        throw createHttpError(404, 'Account not found', 'ACCOUNT_NOT_FOUND')
      }
      if (reconnectAccount && reconnectAccount.email.toLowerCase() !== token.email.toLowerCase()) {
        throw createHttpError(400, `OAuth account mismatch: expected ${reconnectAccount.email}, got ${token.email}`, 'OAUTH_ACCOUNT_MISMATCH')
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
        ? await prisma.account.update({ where: { id: reconnectAccount.id }, data: accountData })
        : await prisma.account.upsert({
          where: { email: token.email, ownerUserId: null },
          create: { ...accountData, email: token.email, syncSpecialFolders: true },
          update: accountData,
        })
      const user = await getCurrentUser(ctx)
      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user?.id ?? null,
        actorEmail: user?.email ?? null,
        action: reconnectAccount ? 'account.oauth.reauthorize' : 'account.oauth.connect',
        targetType: 'account',
        targetId: connectedAccount.id,
        accountId: connectedAccount.id,
        metadata: { provider, redirectUri },
      })

      redirectOAuthResult(ctx, provider, 'success', `${token.email} connected`, reconnectContext.returnTo)
    } catch (error) {
      const user = await getCurrentUser(ctx).catch(() => null)
      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user?.id ?? null,
        actorEmail: user?.email ?? null,
        action: reconnectContext.accountId ? 'account.oauth.reauthorize' : 'account.oauth.connect',
        targetType: 'account',
        targetId: reconnectContext.accountId ?? null,
        accountId: reconnectContext.accountId ?? null,
        status: 'failure',
        errorSummary: getOAuthErrorMessage(error),
        metadata: { provider },
      })
      redirectOAuthResult(ctx, provider, 'error', getOAuthErrorMessage(error), reconnectContext.returnTo)
    }
  })
}
