import type Koa from 'koa'
import { getAccountSyncRun } from '../../../../../server/utils/sync-registry.js'
import { getKoaRequestOrigin } from '../../shared/origin.js'
import { getMailSchedulerState } from '../../../../../server/utils/mail-scheduler.js'
import { getOAuthRedirectUri } from '../../../../../server/utils/providers.js'
import { hasValue } from '../../shared/request.js'
import { isDemoAccount } from '../../../../../server/utils/real-mail.js'
import { isMailSecretConfigured } from '../../../../../server/utils/crypto.js'

export function buildAccountDiagnostics(ctx: Koa.Context, account: any) {
  const requestOrigin = getKoaRequestOrigin(ctx)
  const oauthProvider = account.oauthProvider || account.provider
  const gmailOAuthConfigured = hasValue(process.env.GMAIL_CLIENT_ID) && hasValue(process.env.GMAIL_CLIENT_SECRET)
  const outlookOAuthConfigured = hasValue(process.env.OUTLOOK_CLIENT_ID) && hasValue(process.env.OUTLOOK_CLIENT_SECRET)
  const oauthEnvConfigured = oauthProvider === 'gmail'
    ? gmailOAuthConfigured
    : oauthProvider === 'outlook'
      ? outlookOAuthConfigured
      : true

  const usesOAuth = account.authType === 'oauth'
  const authConfigured = usesOAuth ? hasValue(account.oauthRefreshToken) : hasValue(account.password)
  const imapConfigured = hasValue(account.host) && hasValue(account.port) && hasValue(account.username) && authConfigured
  const smtpConfigured = hasValue(account.smtpHost) && hasValue(account.smtpPort) && hasValue(account.smtpUsername || account.username) && authConfigured
  const schedulerDisabled = process.env.DISABLE_MAIL_SCHEDULER === 'true'
  const idleWatchersDisabled = process.env.DISABLE_MAIL_IDLE_WATCHERS === 'true'
  const schedulerState = getMailSchedulerState()
  const mailSecretConfigured = isMailSecretConfigured()
  const activeSync = getAccountSyncRun(account.id)
  const demoAccount = isDemoAccount(account)
  const disabledAccount = account.status === 'disabled'
  const currentOAuthRedirectUri = usesOAuth && (oauthProvider === 'gmail' || oauthProvider === 'outlook')
    ? getOAuthRedirectUri(oauthProvider, requestOrigin)
    : null
  const oauthRedirectUriMismatch = usesOAuth
    && Boolean(account.oauthRedirectUri)
    && Boolean(currentOAuthRedirectUri)
    && account.oauthRedirectUri !== currentOAuthRedirectUri
  const oauthNeedsReconnect = usesOAuth && (
    !authConfigured
    || /oauth reconnect required|invalid_grant|revoked|refresh token/i.test(account.lastError || '')
  )
  const remoteAuthReady = (!usesOAuth || oauthEnvConfigured) && !oauthNeedsReconnect
  const canSync = imapConfigured && remoteAuthReady && account.syncEnabled && !demoAccount && !disabledAccount
  const canSend = smtpConfigured && remoteAuthReady && !demoAccount && !disabledAccount
  const issues = new Set<string>()

  if (demoAccount) issues.add('Demo account does not connect to remote mail servers')
  if (disabledAccount) issues.add('Account is disabled')
  if (!account.syncEnabled) issues.add('Sync is disabled for this account')
  if (!hasValue(account.host)) issues.add('IMAP host is missing')
  if (!hasValue(account.port)) issues.add('IMAP port is missing')
  if (!hasValue(account.username)) issues.add('IMAP username is missing')
  if (!authConfigured) issues.add(usesOAuth ? 'OAuth refresh token is missing' : 'Password or app password is missing')
  if (!hasValue(account.smtpHost)) issues.add('SMTP host is missing')
  if (!hasValue(account.smtpPort)) issues.add('SMTP port is missing')
  if (!hasValue(account.smtpUsername || account.username)) issues.add('SMTP username is missing')
  if (usesOAuth && !oauthEnvConfigured) issues.add(`${oauthProvider} OAuth client id/secret is missing`)
  if (oauthRedirectUriMismatch) issues.add(`OAuth redirect URI changed since authorization: ${account.oauthRedirectUri}`)
  if (usesOAuth && account.oauthExpiresAt && account.oauthExpiresAt.getTime() <= Date.now()) issues.add('OAuth access token is expired')
  if (oauthNeedsReconnect) issues.add('OAuth reconnect is required')
  if (schedulerDisabled && account.syncEnabled) issues.add('Scheduled sync is disabled by environment')
  if (idleWatchersDisabled && account.idleEnabled) issues.add('IDLE watchers are disabled by environment')
  if (!mailSecretConfigured) issues.add('MAIL_SECRET is using a development or placeholder value')
  if (account.status === 'error' && account.lastError) issues.add(account.lastError)

  return {
    accountId: account.id,
    status: account.status,
    authType: account.authType,
    provider: account.provider,
    imapConfigured,
    smtpConfigured,
    authConfigured,
    canSync,
    canSend,
    syncEnabled: account.syncEnabled,
    idleEnabled: account.idleEnabled,
    lastSyncAt: account.lastSyncAt,
    activeSync,
    lastError: account.lastError,
    lastLog: account.syncLogs[0] ?? null,
    syncCursors: account.syncCursors.map((cursor: any) => ({
      folder: cursor.folder,
      uidValidity: cursor.uidValidity,
      lastUid: cursor.lastUid,
      lastSyncedAt: cursor.lastSyncedAt,
    })),
    runtime: {
      schedulerDisabled,
      scheduler: schedulerState,
      idleWatchersDisabled,
      syncIntervalMs: schedulerState.intervalMs,
      mailSecretConfigured,
      canRunIdleWatcher: canSync && account.idleEnabled && !idleWatchersDisabled,
    },
    oauth: {
      provider: usesOAuth ? oauthProvider : null,
      gmailConfigured: gmailOAuthConfigured,
      outlookConfigured: outlookOAuthConfigured,
      requiredConfigured: usesOAuth ? oauthEnvConfigured : true,
      needsReconnect: oauthNeedsReconnect,
      reconnectUrl: usesOAuth ? `/api/oauth/${oauthProvider}/start?accountId=${encodeURIComponent(account.id)}` : null,
      accessTokenExpiresAt: usesOAuth ? account.oauthExpiresAt : null,
      accessTokenExpired: usesOAuth && account.oauthExpiresAt ? account.oauthExpiresAt.getTime() <= Date.now() : false,
      savedRedirectUri: usesOAuth ? account.oauthRedirectUri : null,
      currentRedirectUri: currentOAuthRedirectUri,
      redirectUriMismatch: oauthRedirectUriMismatch,
      gmailRedirectUri: getOAuthRedirectUri('gmail', requestOrigin),
      outlookRedirectUri: getOAuthRedirectUri('outlook', requestOrigin),
    },
    issues: Array.from(issues),
  }
}
