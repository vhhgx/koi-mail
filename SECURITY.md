# Security Policy

Lumina Mail handles sensitive credentials (IMAP/SMTP passwords, OAuth tokens, AI API keys, and Agent API keys) as well as untrusted email HTML and attachments. We take security issues seriously.

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for suspected security vulnerabilities.

Instead, report vulnerabilities privately through GitHub Security Advisories (Repository → **Security** → **Advisories** → **Report a vulnerability**), including:

- A clear description of the vulnerability and affected component(s)
- Reproduction steps or proof-of-concept
- Potential impact and any suggested remediation

We will acknowledge receipt and work on a fix as quickly as possible.

## Deployment Security Checklist

Before exposing a Lumina Mail instance to the internet:

1. Set a strong, unique `MAIL_SECRET` (at least 32 random bytes, e.g. `openssl rand -hex 32`) and back it up safely — losing `MAIL_SECRET` makes stored encrypted mailbox/AI credentials unrecoverable.
2. Serve Lumina Mail behind HTTPS and set `TRUST_PROXY="true"`, `APP_BASE_URL="https://mail.your-domain.com"`, and `CORS_ALLOWED_ORIGINS="https://mail.your-domain.com"`.
3. Keep SQLite database files and attachment storage on a restricted, backed-up volume.
4. For untrusted attachments in production, consider enabling ClamAV scanning (`LUMINA_ATTACHMENT_SCANNER="clamav"`).
