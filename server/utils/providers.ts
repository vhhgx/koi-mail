export type MailProvider = 'gmail' | 'outlook'

export const providerDefaults = {
  gmail: {
    provider: 'gmail',
    imapHost: 'imap.gmail.com',
    imapPort: 993,
    smtpHost: 'smtp.gmail.com',
    smtpPort: 465,
    tls: true,
    smtpTls: true,
    scopes: ['openid', 'email', 'profile', 'https://mail.google.com/'],
  },
  outlook: {
    provider: 'outlook',
    imapHost: 'outlook.office365.com',
    imapPort: 993,
    smtpHost: 'smtp.office365.com',
    smtpPort: 587,
    tls: true,
    smtpTls: false,
    scopes: [
      'openid',
      'email',
      'profile',
      'offline_access',
      'https://outlook.office.com/IMAP.AccessAsUser.All',
      'https://outlook.office.com/SMTP.Send',
    ],
  },
}

export function getOAuthRedirectUri(provider: MailProvider, requestOrigin?: string) {
  const baseUrl = (process.env.APP_BASE_URL || requestOrigin || 'http://localhost:3000').replace(/\/$/, '')
  return `${baseUrl}/api/oauth/${provider}/callback`
}
