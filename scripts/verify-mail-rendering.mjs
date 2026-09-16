import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()
const baseUrl = (process.env.BASE_URL || process.env.APP_BASE_URL || 'http://localhost:3000').replace(/\/$/, '')
const loginEmail = process.env.LOGIN_EMAIL || 'admin@example.com'
const loginPassword = process.env.LOGIN_PASSWORD || 'password123'
const runPreferenceCheck = process.env.RUN_PREFERENCE_CHECK !== '0'
const runProxyNetworkCheck = process.env.RUN_PROXY_NETWORK_CHECK === '1'
const results = []

async function main() {
  const cookie = await login()
  const fixture = await createFixtures()

  try {
    await check('plain text mail fallback', async () => {
      const detail = await request(`/api/emails/${fixture.plainTextEmailId}`, { cookie })
      if (!detail.email.bodyText?.includes('Plain text fixture')) {
        throw new Error('Plain text body is missing')
      }
    })

    await check('normal html mail sanitized', async () => {
      const detail = await request(`/api/emails/${fixture.htmlEmailId}`, { cookie })
      if (!detail.email.bodyHtml?.includes('<strong>HTML fixture</strong>')) {
        throw new Error('Expected safe HTML content')
      }
      if (detail.email.bodyHtml?.includes('<script')) {
        throw new Error('Script tag was not removed')
      }
    })

    await check('remote images blocked by default', async () => {
      const detail = await request(`/api/emails/${fixture.remoteImageEmailId}`, { cookie })
      if (!detail.email.remoteImages?.length) {
        throw new Error('Remote image metadata is missing')
      }
      if (!detail.email.bodyHtml?.includes('data-lumina-blocked-image="true"')) {
        throw new Error('Remote image was not blocked by default')
      }
      if (detail.email.bodyHtml?.includes('/api/images/proxy')) {
        throw new Error('Remote image proxy was loaded without opt-in')
      }
    })

    await check('remote images use proxy when requested', async () => {
      const detail = await request(`/api/emails/${fixture.remoteImageEmailId}?loadImages=true`, { cookie })
      if (!detail.email.bodyHtml?.includes('/api/images/proxy')) {
        throw new Error('Remote image was not rewritten to proxy URL')
      }
    })

    await check('cid image renders as data url when requested', async () => {
      const detail = await request(`/api/emails/${fixture.cidImageEmailId}?loadImages=true`, { cookie })
      if (!detail.email.cidImages?.length) {
        throw new Error('CID image metadata is missing')
      }
      if (!detail.email.bodyHtml?.includes('data:image/png;base64,')) {
        throw new Error('CID image was not rendered as data URL')
      }
    })

    await check('complex table and long link survive sanitizing', async () => {
      const detail = await request(`/api/emails/${fixture.tableEmailId}`, { cookie })
      if (!detail.email.bodyHtml?.includes('<table')) {
        throw new Error('Table was removed')
      }
      if (!detail.email.bodyHtml?.includes('very-long-token')) {
        throw new Error('Long text token is missing')
      }
      if (!detail.email.bodyHtml?.includes('style="width: 1200px"')) {
        throw new Error('Safe table width was not preserved')
      }
    })

    await check('hidden preheader and alternate logos stay hidden', async () => {
      const detail = await request(`/api/emails/${fixture.microsoftEmailId}?loadImages=true`, { cookie })
      const html = detail.email.bodyHtml ?? ''
      const preheaderStyle = html.match(/<td[^>]*style="([^"]*)"[^>]*>Hidden preview text<\/td>/)?.[1] ?? ''
      const expectedPreheaderStyles = ['display: none', 'max-height: 0', 'overflow: hidden', 'opacity: 0']
      if (!expectedPreheaderStyles.every((declaration) => preheaderStyle.includes(declaration))) {
        throw new Error('Hidden preheader styles were not preserved')
      }
      if (!html.includes('style="display: block"')) {
        throw new Error('Visible logo display style was not preserved')
      }
      if ((html.match(/<img[^>]+style="display: none"/g) ?? []).length !== 2) {
        throw new Error('Alternate logos were not kept hidden')
      }
      if ((html.match(/\/api\/images\/proxy/g) ?? []).length !== 3) {
        throw new Error('Microsoft-style logo URLs were not rewritten to the image proxy')
      }
      if (html.includes('background-image') || html.includes('position:')) {
        throw new Error('Dangerous or layout-breaking styles survived sanitizing')
      }
    })

    if (runPreferenceCheck) {
      await check('sender remote image preference auto-loads future detail', async () => {
        await request('/api/remote-images/preferences', {
          method: 'POST',
          cookie,
          body: JSON.stringify({
            emailId: fixture.remoteImageEmailId,
            scope: 'sender',
          }),
        })
        const detail = await request(`/api/emails/${fixture.remoteImageEmailId}`, { cookie })
        if (!detail.email.remoteImagesAutoLoaded) {
          throw new Error('Preference did not mark images as auto-loaded')
        }
        if (!detail.email.bodyHtml?.includes('/api/images/proxy')) {
          throw new Error('Preference did not rewrite image to proxy URL')
        }
      })
    }

    if (runProxyNetworkCheck) {
      await check('image proxy rejects localhost url', async () => {
        const url = encodeURIComponent('http://127.0.0.1/private.png')
        await expectFailure(`/api/images/proxy?emailId=${fixture.localhostImageEmailId}&url=${url}`, cookie, '403')
      })
    }
  } finally {
    await cleanupFixtures(fixture.accountId)
    await prisma.$disconnect()
  }

  const failed = results.filter((result) => !result.ok)
  if (failed.length) {
    console.error(`\n${failed.length} rendering verification check(s) failed.`)
    process.exit(1)
  }

  console.log('\nAll rendering verification checks passed.')
}

async function login() {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: loginEmail, password: loginPassword }),
  })
  const text = await response.text()
  if (!response.ok) {
    throw new Error(`Login failed: ${response.status} ${text}`)
  }

  const cookie = response.headers.get('set-cookie')?.split(';')[0]
  if (!cookie) {
    throw new Error('Login response did not include a session cookie')
  }

  return cookie
}

async function request(path, options = {}) {
  const method = options.method || 'GET'
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(options.cookie ? { cookie: options.cookie } : {}),
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase()) ? { 'x-lumina-action': 'true' } : {}),
    },
    body: options.body,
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

async function expectFailure(path, cookie, expectedStatus) {
  try {
    await request(path, { cookie })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (message.startsWith(expectedStatus)) {
      return
    }
    throw error
  }

  throw new Error(`Expected ${expectedStatus}, request succeeded`)
}

async function check(name, operation) {
  try {
    await operation()
    results.push({ name, ok: true })
    console.log(`ok - ${name}`)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    results.push({ name, ok: false, error: message })
    console.error(`fail - ${name}: ${message}`)
  }
}

async function createFixtures() {
  const marker = `render-fixture-${Date.now()}`
  const account = await prisma.account.create({
    data: {
      email: `${marker}@example.test`,
      displayName: 'Rendering Fixture',
      provider: 'custom',
      authType: 'password',
      status: 'demo',
      host: 'imap.example.test',
      port: 993,
      tls: true,
      username: `${marker}@example.test`,
      password: 'encrypted-demo-token',
      smtpHost: 'smtp.example.test',
      smtpPort: 465,
      smtpTls: true,
      smtpUsername: `${marker}@example.test`,
    },
  })

  const common = {
    accountId: account.id,
    folder: 'INBOX',
    to: account.email,
    cc: '',
    date: new Date(),
    isRead: false,
    isNew: true,
    isDeleted: false,
    labelsJson: '["INBOX"]',
  }
  const remoteUrl = 'https://images.example.test/banner.png'
  const localhostUrl = 'http://127.0.0.1/private.png'
  const microsoftLogoUrl = 'https://images.example.test/microsoft-logo.png'
  const microsoftDarkLogoUrl = 'https://images.example.test/microsoft-logo-dark.png'
  const microsoftLightLogoUrl = 'https://images.example.test/microsoft-logo-light.png'
  const cidDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lwW1WQAAAABJRU5ErkJggg=='

  const plain = await prisma.email.create({
    data: {
      ...common,
      uid: 1,
      messageId: `<${marker}-plain@example.test>`,
      subject: 'Plain text fixture',
      fromName: 'Plain Sender',
      fromAddress: 'plain@example.test',
      snippet: 'Plain text fixture',
      bodyText: 'Plain text fixture body',
      bodyHtml: null,
    },
  })
  const html = await prisma.email.create({
    data: {
      ...common,
      uid: 2,
      messageId: `<${marker}-html@example.test>`,
      subject: 'HTML fixture',
      fromName: 'HTML Sender',
      fromAddress: 'html@example.test',
      snippet: 'HTML fixture',
      bodyText: 'HTML fixture',
      bodyHtml: '<p><strong>HTML fixture</strong></p><script>alert(1)</script>',
    },
  })
  const remote = await prisma.email.create({
    data: {
      ...common,
      uid: 3,
      messageId: `<${marker}-remote@example.test>`,
      subject: 'Remote image fixture',
      fromName: 'Remote Sender',
      fromAddress: 'remote-sender@example.test',
      snippet: 'Remote image fixture',
      bodyText: 'Remote image fixture',
      bodyHtml: `<p>Remote image</p><img src="${remoteUrl}" alt="remote">`,
      remoteImagesJson: JSON.stringify([{ url: remoteUrl }]),
    },
  })
  const cid = await prisma.email.create({
    data: {
      ...common,
      uid: 4,
      messageId: `<${marker}-cid@example.test>`,
      subject: 'CID image fixture',
      fromName: 'CID Sender',
      fromAddress: 'cid@example.test',
      snippet: 'CID image fixture',
      bodyText: 'CID image fixture',
      bodyHtml: '<p>CID image</p><img src="cid:fixture-image" alt="cid">',
      cidImagesJson: JSON.stringify([{ cid: 'fixture-image', contentType: 'image/png', size: 68, dataUrl: cidDataUrl }]),
    },
  })
  const table = await prisma.email.create({
    data: {
      ...common,
      uid: 5,
      messageId: `<${marker}-table@example.test>`,
      subject: 'Complex table fixture',
      fromName: 'Table Sender',
      fromAddress: 'table@example.test',
      snippet: 'Complex table fixture',
      bodyText: 'Complex table fixture',
      bodyHtml: '<table style="width:1200px"><tr><td>very-long-token-abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz</td></tr></table>',
    },
  })
  const localhost = await prisma.email.create({
    data: {
      ...common,
      uid: 6,
      messageId: `<${marker}-localhost@example.test>`,
      subject: 'Localhost image fixture',
      fromName: 'Localhost Sender',
      fromAddress: 'localhost@example.test',
      snippet: 'Localhost image fixture',
      bodyText: 'Localhost image fixture',
      bodyHtml: `<p>Localhost image</p><img src="${localhostUrl}" alt="local">`,
      remoteImagesJson: JSON.stringify([{ url: localhostUrl }]),
    },
  })
  const microsoft = await prisma.email.create({
    data: {
      ...common,
      uid: 7,
      messageId: `<${marker}-microsoft@example.test>`,
      subject: 'Microsoft-style rendering fixture',
      fromName: 'Microsoft',
      fromAddress: 'msa@communication.microsoft.com',
      snippet: 'Hidden preview text',
      bodyText: 'Microsoft-style rendering fixture',
      bodyHtml: [
        '<table><tr><td style="font-size:0;line-height:0;max-height:0;opacity:0;overflow:hidden;mso-hide:all;display:none;background-image:url(https://tracking.example.test/pixel);position:fixed">Hidden preview text</td></tr></table>',
        `<img src="${microsoftLogoUrl}" alt="Microsoft" width="113" height="24" style="display:block;border-width:0;border:0">`,
        `<img src="${microsoftDarkLogoUrl}" alt="Microsoft dark" width="113" height="24" style="display:none;background-image:url(https://tracking.example.test/pixel)">`,
        `<img src="${microsoftLightLogoUrl}" alt="Microsoft light" width="113" height="24" style="display: none;position:fixed">`,
      ].join(''),
      remoteImagesJson: JSON.stringify([
        { url: microsoftLogoUrl },
        { url: microsoftDarkLogoUrl },
        { url: microsoftLightLogoUrl },
      ]),
    },
  })

  return {
    accountId: account.id,
    plainTextEmailId: plain.id,
    htmlEmailId: html.id,
    remoteImageEmailId: remote.id,
    cidImageEmailId: cid.id,
    tableEmailId: table.id,
    localhostImageEmailId: localhost.id,
    microsoftEmailId: microsoft.id,
  }
}

async function cleanupFixtures(accountId) {
  await prisma.remoteImagePreference.deleteMany({
    where: {
      OR: [
        { accountId },
        { senderEmail: { in: ['remote-sender@example.test'] } },
      ],
    },
  }).catch(() => undefined)
  await prisma.account.delete({ where: { id: accountId } }).catch(() => undefined)
}

await main()
