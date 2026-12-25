# Security Policy

Koi Mail handles sensitive credentials (IMAP/SMTP passwords, OAuth tokens, AI API keys, and Agent API keys) as well as untrusted email HTML and attachments. We take security issues seriously.

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for suspected security vulnerabilities.

Instead, report vulnerabilities privately through GitHub Security Advisories (Repository → **Security** → **Advisories** → **Report a vulnerability**), including:

- A clear description of the vulnerability and affected component(s)
- Reproduction steps or proof-of-concept
- Potential impact and any suggested remediation

We will acknowledge receipt and work on a fix as quickly as possible.

## Deployment Security Checklist

Before exposing a Koi Mail instance to the internet:

1. Set a strong, unique `MAIL_SECRET` (at least 32 random bytes, e.g. `openssl rand -hex 32`) and back it up safely — losing `MAIL_SECRET` makes stored encrypted mailbox/AI credentials unrecoverable.
2. Serve Koi Mail behind HTTPS and set `TRUST_PROXY="true"`, `APP_BASE_URL="https://mail.your-domain.com"`, and `CORS_ALLOWED_ORIGINS="https://mail.your-domain.com"`.
3. Keep SQLite database files and attachment storage on a restricted, backed-up volume.
4. For untrusted attachments in production, consider enabling ClamAV scanning (`KOI_ATTACHMENT_SCANNER="clamav"`).

## keygrip

The production dependency chain in [package-lock.json](package-lock.json) is
`koa@3.3.1 → cookies@0.9.2 → keygrip@1.1.0`. The lockfile marks `keygrip` as
unsupported. This flags a maintenance risk. The deprecation notice alone
does not establish a vulnerability.

1. Track [Koa](https://github.com/koajs/koa/releases) and [cookies](https://github.com/pillarjs/cookies/releases) for a compatible release that removes `keygrip`. Prefer upgrading the upstream dependency. If neither project resolves the issue, evaluate a maintained replacement compatible with the existing cookie format, signature verification and key rotation.
2. After upgrading or replacing the dependency, check that valid signed cookies still work and tampered signatures fail. Test login, authenticated requests across a restart, logout and rejection of the old session after logout.
3. Run `npm ls keygrip --omit=dev` in the rebuilt runner and confirm the tree has no matches. Check the entire lockfile for remaining `keygrip` package entries and dependency references. Repeat both [CI audits and image checks](.github/workflows/ci.yml) before closing the issue.
