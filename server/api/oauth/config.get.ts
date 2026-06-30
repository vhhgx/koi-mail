import { getOAuthRedirectUri, providerDefaults, type MailProvider } from '../../utils/providers'
import { requireAdmin } from '../../utils/auth'

const providers: MailProvider[] = ['gmail', 'outlook']

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const requestOrigin = getRequestURL(event).origin

  return {
    providers: providers.map((provider) => {
      const clientId = getProviderEnv(provider, 'CLIENT_ID')
      const clientSecret = getProviderEnv(provider, 'CLIENT_SECRET')

      return {
        provider,
        clientIdConfigured: Boolean(clientId?.trim()),
        clientSecretConfigured: Boolean(clientSecret?.trim()),
        configured: Boolean(clientId?.trim() && clientSecret?.trim()),
        redirectUri: getOAuthRedirectUri(provider, requestOrigin),
        smtpPort: providerDefaults[provider].smtpPort,
        smtpTls: providerDefaults[provider].smtpTls,
        scopes: providerDefaults[provider].scopes,
      }
    }),
  }
})

function getProviderEnv(provider: MailProvider, key: 'CLIENT_ID' | 'CLIENT_SECRET') {
  return provider === 'gmail'
    ? process.env[`GMAIL_${key}`]
    : process.env[`OUTLOOK_${key}`]
}
