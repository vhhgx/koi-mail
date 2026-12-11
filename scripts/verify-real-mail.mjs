const baseUrl = (process.env.BASE_URL || process.env.APP_BASE_URL || 'http://localhost:3000').replace(/\/$/, '')
const accountIdFilter = process.env.ACCOUNT_ID || ''
const loginEmail = process.env.LOGIN_EMAIL || ''
const loginPassword = process.env.LOGIN_PASSWORD || ''
const runConnectionTests = process.env.RUN_CONNECTION_TESTS === '1'
const runSync = process.env.RUN_SYNC === '1'
const runIdle = process.env.RUN_IDLE === '1'
const runOAuth = process.env.RUN_OAUTH === '1'
const sendTest = process.env.SEND_TEST === '1'
const sendTo = process.env.SEND_TO || ''
const idleReadyTimeoutMs = normalizePositiveInteger(process.env.IDLE_READY_TIMEOUT_MS, 10_000)
let sessionCookie = process.env.LUMINA_SESSION_COOKIE || ''

const results = []

class SkipCheck extends Error {
  constructor(message) {
    super(message)
    this.name = 'SkipCheck'
  }
}

async function request(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase()
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(sessionCookie ? { cookie: sessionCookie } : {}),
      ...(['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) ? { 'x-lumina-action': 'true' } : {}),
      ...options.headers,
    },
  })
  const text = await response.text()
  let body = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = text
  }

  if (!response.ok) {
    const message = typeof body === 'object' && body && 'message' in body ? body.message : response.statusText
    throw new Error(`${response.status} ${message}`)
  }

  return body
}

async function requestRedirect(path) {
  const response = await fetch(`${baseUrl}${path}`, {
    redirect: 'manual',
    headers: {
      ...(sessionCookie ? { cookie: sessionCookie } : {}),
    },
  })
  const location = response.headers.get('location') || ''

  if (response.status < 300 || response.status >= 400 || !location) {
    throw new Error(`Expected redirect, got ${response.status || 'unknown status'}`)
  }

  return location
}

async function check(name, operation) {
  try {
    const data = await operation()
    results.push({ name, ok: true })
    console.log(`ok - ${name}`)
    return data
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (error instanceof SkipCheck) {
      results.push({ name, ok: true, skipped: true, reason: message })
      console.log(`skip - ${name}: ${message}`)
      return null
    }

    results.push({ name, ok: false, error: message })
    console.error(`fail - ${name}: ${message}`)
    return null
  }
}

function recordResult(name, ok, error) {
  results.push({ name, ok, ...(error ? { error } : {}) })
  if (ok) {
    console.log(`ok - ${name}`)
  } else {
    console.error(`fail - ${name}: ${error}`)
  }
}

async function expectRequestFailure(name, operation, expectedMessage) {
  try {
    await operation()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (message.includes(expectedMessage)) {
      return
    }

    throw new Error(`${name} failed with unexpected error: ${message}`)
  }

  throw new Error(`${name} unexpectedly succeeded`)
}

function normalizePositiveInteger(value, fallback) {
  if (!value) return fallback
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function loginIfConfigured() {
  if (sessionCookie) return

  if (!loginEmail || !loginPassword) {
    const auth = await fetch(`${baseUrl}/api/auth/me`, {
      headers: sessionCookie ? { cookie: sessionCookie } : {},
    }).then((response) => response.ok ? response.json() : null).catch(() => null)
    if (auth?.user) return
    throw new Error('verify-real-mail requires authentication. Set LOGIN_EMAIL and LOGIN_PASSWORD, or provide LUMINA_SESSION_COOKIE.')
  }

  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: loginEmail, password: loginPassword }),
  })
  const text = await response.text()
  if (!response.ok) {
    throw new Error(`login failed: ${response.status} ${text}`)
  }
  const setCookie = response.headers.get('set-cookie')
  if (!setCookie) {
    throw new Error('login response did not include a session cookie')
  }
  sessionCookie = setCookie.split(';')[0]
}

function isRealAccount(account) {
  return account.status !== 'demo' && account.status !== 'disabled'
}

function pickAccounts(accounts) {
  const filtered = accountIdFilter
    ? accounts.filter((account) => account.id === accountIdFilter)
    : accounts.filter(isRealAccount)

  return filtered
}

await loginIfConfigured()

const accountsPayload = await check('load accounts', () => request('/api/accounts'))
const accounts = Array.isArray(accountsPayload?.accounts) ? pickAccounts(accountsPayload.accounts) : []
let mailSecretConfigured = null

if (accounts.length) {
  const diagnostics = await request(`/api/accounts/${accounts[0].id}/diagnostics`).catch(() => null)
  if (typeof diagnostics?.runtime?.mailSecretConfigured === 'boolean') {
    mailSecretConfigured = diagnostics.runtime.mailSecretConfigured
  }
}

if (!accounts.length) {
  console.log(accountIdFilter
    ? `No account matched ACCOUNT_ID=${accountIdFilter}.`
    : 'No real connected account found. Add a Gmail/Outlook OAuth or custom IMAP/SMTP account first.')
}

const newMailPayload = await check('load aggregated new mail', () => request('/api/emails?view=new&limit=20'))
const newMail = Array.isArray(newMailPayload?.emails) ? newMailPayload.emails : []
const newMailWithoutAccount = newMail.filter((email) => !email.account?.email)
if (newMailWithoutAccount.length) {
  results.push({
    name: 'new mail account labels',
    ok: false,
    error: `${newMailWithoutAccount.length} aggregated new mail item(s) are missing account labels`,
  })
  console.error(`fail - new mail account labels: ${newMailWithoutAccount.length} item(s) missing account labels`)
} else {
  results.push({ name: 'new mail account labels', ok: true })
  console.log('ok - new mail account labels')
}

const deletedNewMail = newMail.filter((email) => email.isDeleted)
if (deletedNewMail.length) {
  results.push({
    name: 'new mail excludes deleted',
    ok: false,
    error: `${deletedNewMail.length} deleted item(s) appeared in aggregated new mail`,
  })
  console.error(`fail - new mail excludes deleted: ${deletedNewMail.length} deleted item(s) appeared`)
} else {
  results.push({ name: 'new mail excludes deleted', ok: true })
  console.log('ok - new mail excludes deleted')
}

if (accountsPayload?.accounts?.length && newMail.length) {
  const firstAccountId = accountsPayload.accounts[0].id
  const filteredNewMailPayload = await check('new mail ignores selected account', () => request(`/api/emails?view=new&accountId=${encodeURIComponent(firstAccountId)}&limit=20`))
  const filteredNewMail = Array.isArray(filteredNewMailPayload?.emails) ? filteredNewMailPayload.emails : []
  const newMailIds = new Set(newMail.map((email) => email.id))
  const filteredNewMailIds = new Set(filteredNewMail.map((email) => email.id))
  const sameNewMailSet = newMailIds.size === filteredNewMailIds.size
    && Array.from(newMailIds).every((id) => filteredNewMailIds.has(id))

  recordResult(
    'new mail is account-aggregated',
    sameNewMailSet,
    'New mail changed when accountId was provided',
  )
}

const demoAccountIds = new Set((Array.isArray(accountsPayload?.accounts) ? accountsPayload.accounts : [])
  .filter((account) => account.status === 'demo')
  .map((account) => account.id))
const demoNewMail = newMail.find((email) => demoAccountIds.has(email.accountId))
if (demoNewMail) {
  await check('demo read flow removes new mail but keeps history', async () => {
    try {
      const patchResponse = await request(`/api/emails/${demoNewMail.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isRead: true, isNew: false }),
      })
      if (patchResponse?.email?.isNew || !patchResponse?.email?.isRead) {
        throw new Error('Read patch did not set isRead=true and isNew=false')
      }

      const afterNewPayload = await request('/api/emails?view=new&limit=200')
      const afterNew = Array.isArray(afterNewPayload?.emails) ? afterNewPayload.emails : []
      if (afterNew.some((email) => email.id === demoNewMail.id)) {
        throw new Error('Read message still appears in New mail')
      }

      const historyPayload = await request(`/api/emails?view=history&accountId=${encodeURIComponent(demoNewMail.accountId)}&limit=200`)
      const history = Array.isArray(historyPayload?.emails) ? historyPayload.emails : []
      if (!history.some((email) => email.id === demoNewMail.id)) {
        throw new Error('Read message is missing from account History')
      }

      return patchResponse
    } finally {
      await request(`/api/emails/${demoNewMail.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isRead: demoNewMail.isRead, isNew: demoNewMail.isNew }),
      }).catch(() => undefined)
    }
  })
}

const demoAccount = (Array.isArray(accountsPayload?.accounts) ? accountsPayload.accounts : [])
  .find((account) => account.status === 'demo')
if (demoAccount) {
  await check('demo draft lifecycle', async () => {
    let draftId = ''
    try {
      const subject = `Verification draft ${Date.now()}`
      const created = await request('/api/drafts', {
        method: 'POST',
        body: JSON.stringify({
          accountId: demoAccount.id,
          to: 'draft-recipient@example.com',
          subject,
          bodyText: 'Temporary draft created by verify-real-mail.',
        }),
      })
      draftId = created?.draft?.id || ''
      if (!draftId) {
        throw new Error('Draft create response did not include an id')
      }

      const draftsPayload = await request(`/api/drafts?accountId=${encodeURIComponent(demoAccount.id)}&limit=20`)
      const drafts = Array.isArray(draftsPayload?.drafts) ? draftsPayload.drafts : []
      if (!drafts.some((draft) => draft.id === draftId && draft.subject === subject)) {
        throw new Error('Created draft was not found in account draft list')
      }

      const updatedSubject = `${subject} updated`
      const updated = await request(`/api/drafts/${draftId}`, {
        method: 'PATCH',
        body: JSON.stringify({ subject: updatedSubject }),
      })
      if (updated?.draft?.subject !== updatedSubject) {
        throw new Error('Draft patch did not update the subject')
      }

      await request(`/api/drafts/${draftId}`, { method: 'DELETE' })
      draftId = ''

      const afterDeletePayload = await request(`/api/drafts?accountId=${encodeURIComponent(demoAccount.id)}&limit=20`)
      const afterDeleteDrafts = Array.isArray(afterDeletePayload?.drafts) ? afterDeletePayload.drafts : []
      if (afterDeleteDrafts.some((draft) => draft.id === updated?.draft?.id)) {
        throw new Error('Deleted draft still appears in account draft list')
      }

      return updated
    } finally {
      if (draftId) {
        await request(`/api/drafts/${draftId}`, { method: 'DELETE' }).catch(() => undefined)
      }
    }
  })
}

await check('disabled account guard rails', async () => {
  if (mailSecretConfigured === false) {
    throw new SkipCheck('MAIL_SECRET is not configured; password-account encryption checks require a real mail secret')
  }

  let accountId = ''
  try {
    const email = `disabled-${Date.now()}@example.com`
    const created = await request('/api/accounts', {
      method: 'POST',
      body: JSON.stringify({
        email,
        displayName: 'Temporary Disabled',
        provider: 'custom',
        host: 'imap.example.com',
        port: 993,
        tls: true,
        username: email,
        password: 'temporary-app-password',
        smtpHost: 'smtp.example.com',
        smtpPort: 465,
        smtpTls: true,
        smtpUsername: email,
      }),
    })
    accountId = created?.account?.id || ''
    if (!accountId) {
      throw new Error('Temporary account create response did not include an id')
    }

    const patched = await request(`/api/accounts/${accountId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'disabled' }),
    })
    if (patched?.account?.status !== 'disabled') {
      throw new Error(`Expected disabled account status, got ${patched?.account?.status || 'missing'}`)
    }

    const sync = await request(`/api/accounts/${accountId}/sync`, {
      method: 'POST',
      body: JSON.stringify({ folder: 'INBOX' }),
    })
    if (!sync?.skipped || sync.reason !== 'disabled-account') {
      throw new Error(`Expected disabled sync skip, got ${JSON.stringify(sync)}`)
    }

    const imapTest = await request(`/api/accounts/${accountId}/test`, { method: 'POST' })
    if (!imapTest?.skipped || imapTest.reason !== 'disabled-account') {
      throw new Error(`Expected disabled IMAP test skip, got ${JSON.stringify(imapTest)}`)
    }

    const smtpTest = await request(`/api/accounts/${accountId}/smtp-test`, { method: 'POST' })
    if (!smtpTest?.skipped || smtpTest.reason !== 'disabled-account') {
      throw new Error(`Expected disabled SMTP test skip, got ${JSON.stringify(smtpTest)}`)
    }

    const watcherStart = await request(`/api/accounts/${accountId}/watcher/start`, { method: 'POST' })
    if (!watcherStart?.watcher?.skipped || watcherStart.watcher.reason !== 'disabled-account') {
      throw new Error(`Expected disabled watcher skip, got ${JSON.stringify(watcherStart?.watcher ?? null)}`)
    }
    const watchersPayload = await request('/api/watchers')
    const watcher = Array.isArray(watchersPayload?.watchers)
      ? watchersPayload.watchers.find((item) => item.accountId === accountId)
      : null
    if (watcher) {
      throw new Error(`Disabled account created an active watcher: ${watcher.status}`)
    }

    await expectRequestFailure('disabled draft create', () => request('/api/drafts', {
      method: 'POST',
      body: JSON.stringify({
        accountId,
        to: 'nobody@example.com',
        subject: 'Should not save',
        bodyText: 'Disabled accounts must not create drafts.',
      }),
    }), 'Account is disabled')

    await expectRequestFailure('disabled send', () => request('/api/send', {
      method: 'POST',
      body: JSON.stringify({
        accountId,
        to: 'nobody@example.com',
        subject: 'Should not send',
        bodyText: 'Disabled accounts must not send mail.',
      }),
    }), 'Account is disabled')

    return { accountId }
  } finally {
    if (accountId) {
      await request(`/api/accounts/${accountId}`, { method: 'DELETE' }).catch(() => undefined)
    }
  }
})

await check('password account endpoint rejects OAuth accounts', async () => {
  await expectRequestFailure('OAuth account create through password endpoint', () => request('/api/accounts', {
    method: 'POST',
    body: JSON.stringify({
      email: `oauth-through-password-${Date.now()}@example.com`,
      provider: 'gmail',
      authType: 'oauth',
      host: 'imap.gmail.com',
      port: 993,
      tls: true,
      smtpHost: 'smtp.gmail.com',
      smtpPort: 465,
      smtpTls: true,
    }),
  }), 'OAuth accounts must be connected through the OAuth flow')
})

if (runOAuth) {
  const oauthConfigPayload = await check('load OAuth config', () => request('/api/oauth/config'))
  const configs = Array.isArray(oauthConfigPayload?.providers) ? oauthConfigPayload.providers : []
  for (const provider of ['gmail', 'outlook']) {
    const config = configs.find((item) => item.provider === provider)
    if (!config) {
      recordResult(`${provider} OAuth config present`, false, 'Provider config was not returned')
      continue
    }

    recordResult(`${provider} OAuth client id`, Boolean(config.clientIdConfigured), `${provider.toUpperCase()}_CLIENT_ID is not configured`)
    recordResult(`${provider} OAuth client secret`, Boolean(config.clientSecretConfigured), `${provider.toUpperCase()}_CLIENT_SECRET is not configured`)
    recordResult(`${provider} OAuth redirect URI`, config.redirectUri === `${baseUrl}/api/oauth/${provider}/callback`, `Expected ${baseUrl}/api/oauth/${provider}/callback, got ${config.redirectUri}`)
    recordResult(`${provider} OAuth scopes`, Array.isArray(config.scopes) && config.scopes.length > 0, 'OAuth scopes are missing')
    const smtpDefaultsValid = provider === 'gmail'
      ? config.smtpPort === 465 && config.smtpTls === true
      : config.smtpPort === 587 && config.smtpTls === false
    recordResult(`${provider} SMTP defaults`, smtpDefaultsValid, `Unexpected SMTP defaults: port=${config.smtpPort}, smtpTls=${config.smtpTls}`)

    if (config.configured) {
      await check(`${provider} OAuth start redirect`, async () => {
        const location = await requestRedirect(`/api/oauth/${provider}/start`)
        const authUrl = new URL(location)
        const expectedHost = provider === 'gmail' ? 'accounts.google.com' : 'login.microsoftonline.com'
        if (authUrl.hostname !== expectedHost) {
          throw new Error(`Expected redirect host ${expectedHost}, got ${authUrl.hostname}`)
        }
        if (authUrl.searchParams.get('redirect_uri') !== config.redirectUri) {
          throw new Error(`OAuth start redirect_uri mismatch: ${authUrl.searchParams.get('redirect_uri')}`)
        }
        if (!authUrl.searchParams.get('state')) {
          throw new Error('OAuth start did not include state')
        }
        if (!authUrl.searchParams.get('scope')) {
          throw new Error('OAuth start did not include scope')
        }

        return location
      })
    }
  }
}

for (const account of accounts) {
  const label = account.email || account.id

  const diagnostics = await check(`${label} diagnostics`, () => request(`/api/accounts/${account.id}/diagnostics`))
  if (diagnostics?.issues?.length) {
    console.log(`issues - ${label}: ${diagnostics.issues.join('; ')}`)
  }
  if (diagnostics?.oauth?.redirectUriMismatch) {
    recordResult(`${label} OAuth redirect URI unchanged`, false, `Saved ${diagnostics.oauth.savedRedirectUri}, current ${diagnostics.oauth.currentRedirectUri}`)
  }
  if (runConnectionTests && !diagnostics?.imapConfigured) {
    recordResult(`${label} IMAP configured`, false, 'Diagnostics reports IMAP is not configured')
  }
  if (runConnectionTests && !diagnostics?.smtpConfigured) {
    recordResult(`${label} SMTP configured`, false, 'Diagnostics reports SMTP is not configured')
  }
  if (runSync && !diagnostics?.canSync) {
    recordResult(`${label} can sync`, false, `Diagnostics reports sync is blocked${diagnostics?.issues?.length ? `: ${diagnostics.issues.join('; ')}` : ''}`)
  }
  if (runIdle && !diagnostics?.runtime?.canRunIdleWatcher) {
    recordResult(`${label} can run IDLE watcher`, false, `Diagnostics reports IDLE watcher is blocked${diagnostics?.issues?.length ? `: ${diagnostics.issues.join('; ')}` : ''}`)
  }
  if (diagnostics?.runtime?.idleWatchersDisabled) {
    await check(`${label} IDLE disabled guard`, async () => {
      const watchersPayload = await request('/api/watchers')
      const watcher = Array.isArray(watchersPayload?.watchers)
        ? watchersPayload.watchers.find((item) => item.accountId === account.id)
        : null
      if (watcher) {
        throw new Error(`Watcher is active while IDLE watchers are disabled: ${watcher.status}`)
      }

      const response = await request(`/api/accounts/${account.id}/watcher/start`, { method: 'POST' })
      if (!response?.watcher?.skipped || response.watcher.reason !== 'idle-watchers-disabled') {
        throw new Error(`Expected idle-watchers-disabled skipped response, got ${JSON.stringify(response?.watcher ?? null)}`)
      }

      return response
    })
  }
  if (sendTest && !diagnostics?.canSend) {
    recordResult(`${label} can send`, false, `Diagnostics reports send is blocked${diagnostics?.issues?.length ? `: ${diagnostics.issues.join('; ')}` : ''}`)
  }

  await check(`${label} logs`, () => request(`/api/accounts/${account.id}/logs`))
  let folders = []
  if (diagnostics?.runtime?.mailSecretConfigured === false) {
    results.push({
      name: `${label} folders`,
      ok: true,
      skipped: true,
      reason: 'MAIL_SECRET is not configured; folder listing requires decrypting account credentials',
    })
    console.log(`skip - ${label} folders: MAIL_SECRET is not configured; folder listing requires decrypting account credentials`)
    results.push({
      name: `${label} inbox folder role`,
      ok: true,
      skipped: true,
      reason: 'MAIL_SECRET is not configured; folder listing was skipped',
    })
    console.log(`skip - ${label} inbox folder role: MAIL_SECRET is not configured; folder listing was skipped`)
  } else {
    const foldersPayload = await check(`${label} folders`, () => request(`/api/accounts/${account.id}/folders`))
    folders = Array.isArray(foldersPayload?.folders) ? foldersPayload.folders : []
    const inboxFolder = folders.find((folder) => folder.role === 'inbox' || folder.specialUse === '\\Inbox' || folder.path?.toLowerCase() === 'inbox')
    if (!inboxFolder) {
      results.push({ name: `${label} inbox folder role`, ok: false, error: 'INBOX folder role was not detected' })
      console.error(`fail - ${label} inbox folder role: INBOX folder role was not detected`)
    } else {
      results.push({ name: `${label} inbox folder role`, ok: true })
      console.log(`ok - ${label} inbox folder role`)
    }
  }

  await check(`${label} history`, async () => {
    const response = await request(`/api/emails?view=history&accountId=${encodeURIComponent(account.id)}&limit=20`)
    const history = Array.isArray(response?.emails) ? response.emails : []
    const foreign = history.find((email) => email.accountId !== account.id)
    if (foreign) {
      throw new Error(`History included message from ${foreign.account?.email || foreign.accountId}`)
    }

    return response
  })

  if (runConnectionTests) {
    await check(`${label} IMAP connection`, async () => {
      const response = await request(`/api/accounts/${account.id}/test`, { method: 'POST' })
      if (response?.skipped) {
        throw new Error(`Connection test was skipped: ${response.reason || response.message || 'unknown reason'}`)
      }
      if (!response?.ok) {
        throw new Error(response?.error || 'Connection test failed')
      }
      return response
    })
    await check(`${label} SMTP connection`, async () => {
      const response = await request(`/api/accounts/${account.id}/smtp-test`, { method: 'POST' })
      if (response?.skipped) {
        throw new Error(`SMTP test was skipped: ${response.reason || response.message || 'unknown reason'}`)
      }
      if (!response?.ok) {
        throw new Error(response?.error || 'SMTP connection test failed')
      }
      return response
    })
  }

  if (runSync) {
    await check(`${label} sync INBOX`, async () => {
      const response = await request(`/api/accounts/${account.id}/sync`, {
        method: 'POST',
        body: JSON.stringify({ folder: 'INBOX' }),
      })
      if (response?.skipped) {
        throw new Error(`Sync was skipped: ${response.reason || 'unknown reason'}`)
      }
      if (!response?.ok) {
        throw new Error(response?.error || 'Sync failed')
      }
      if (response.folder !== 'INBOX') {
        throw new Error(`Expected sync folder INBOX, got ${response.folder || 'missing'}`)
      }
      if (!Number.isInteger(response.lastUid) || response.lastUid < 0) {
        throw new Error(`Expected numeric lastUid, got ${response.lastUid ?? 'missing'}`)
      }
      if (typeof response.previousLastUid !== 'undefined' && (!Number.isInteger(response.previousLastUid) || response.previousLastUid < 0)) {
        throw new Error(`Expected numeric previousLastUid, got ${response.previousLastUid}`)
      }
      if (Number.isInteger(response.previousLastUid) && response.lastUid < response.previousLastUid) {
        throw new Error(`Sync cursor moved backwards from ${response.previousLastUid} to ${response.lastUid}`)
      }
      return response
    })
  }

  if (runIdle) {
    await check(`${label} IDLE watcher start`, async () => {
      try {
        const response = await request(`/api/accounts/${account.id}/watcher/start`, { method: 'POST' })
        if (response?.watcher?.skipped) {
          throw new Error(`IDLE watcher start was skipped: ${response.watcher.reason || 'unknown reason'}`)
        }
        if (!['starting', 'idle', 'reconnecting'].includes(response?.watcher?.status)) {
          throw new Error(`Unexpected watcher status: ${response?.watcher?.status || 'missing'}`)
        }

        const watcher = await waitForIdleWatcher(account.id, idleReadyTimeoutMs)

        return { response, watcher }
      } catch (error) {
        await request(`/api/accounts/${account.id}/watcher/stop`, { method: 'POST' }).catch(() => undefined)
        throw error
      }
    })

    await check(`${label} IDLE watcher stop`, async () => {
      const response = await request(`/api/accounts/${account.id}/watcher/stop`, { method: 'POST' })
      if (response?.watcher?.status !== 'stopped') {
        throw new Error(`Unexpected watcher stop status: ${response?.watcher?.status || 'missing'}`)
      }
      return response
    })
  }

  if (sendTest) {
    if (!sendTo) {
      results.push({ name: `${label} send test`, ok: false, error: 'SEND_TO is required when SEND_TEST=1' })
      console.error(`fail - ${label} send test: SEND_TO is required when SEND_TEST=1`)
      continue
    }

    await check(`${label} send test`, async () => {
      const subject = `Lumina Mail verification ${new Date().toISOString()}`
      const response = await request('/api/send', {
        method: 'POST',
        body: JSON.stringify({
          accountId: account.id,
          to: sendTo,
          subject,
          bodyText: `Verification message from ${label}.`,
        }),
      })
      if (!response?.ok || !response?.messageId) {
        throw new Error(`Send response did not include ok/messageId: ${JSON.stringify(response)}`)
      }

      const sentPayload = await request(`/api/sent?accountId=${encodeURIComponent(account.id)}&limit=20`)
      const sentMessages = Array.isArray(sentPayload?.messages) ? sentPayload.messages : []
      const sentRecord = sentMessages.find((message) => message.subject === subject)
      if (!sentRecord) {
        throw new Error('Sent message was not found in recent sent records')
      }
      if (!['sent', 'sent-local'].includes(sentRecord.status)) {
        throw new Error(`Unexpected sent record status: ${sentRecord.status}`)
      }

      return response
    })
  }
}

async function waitForIdleWatcher(accountId, timeoutMs) {
  const startedAt = Date.now()
  let lastWatcher = null

  while (Date.now() - startedAt <= timeoutMs) {
    const watchersPayload = await request('/api/watchers')
    lastWatcher = Array.isArray(watchersPayload?.watchers)
      ? watchersPayload.watchers.find((item) => item.accountId === accountId)
      : null

    if (!lastWatcher) {
      await delay(500)
      continue
    }
    if (lastWatcher.status === 'idle') {
      return lastWatcher
    }
    if (lastWatcher.status === 'error') {
      throw new Error(`Watcher entered error state${lastWatcher.lastError ? `: ${lastWatcher.lastError}` : ''}`)
    }

    await delay(500)
  }

  if (!lastWatcher) {
    throw new Error('Watcher did not appear in /api/watchers')
  }

  throw new Error(`Watcher did not become idle within ${timeoutMs}ms; last status was ${lastWatcher.status}`)
}

const failed = results.filter((result) => !result.ok)
const skipped = results.filter((result) => result.ok && result.skipped)
const passed = results.filter((result) => result.ok && !result.skipped)
console.log(`\n${passed.length} passed, ${skipped.length} skipped, ${failed.length} failed (total ${results.length}).`)

if (failed.length) {
  process.exitCode = 1
}

// 跳过不等于通过：默认把跳过视为未完成验证，避免绿色结果掩盖根本没跑的关键检查。
if (skipped.length && process.env.VERIFY_ALLOW_SKIP !== '1') {
  console.error('Skipped checks must be resolved, or set VERIFY_ALLOW_SKIP=1 to accept them explicitly:')
  for (const item of skipped) {
    console.error(`  - ${item.name}: ${item.reason}`)
  }
  process.exitCode = 1
}
