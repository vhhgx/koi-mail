import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { PrismaClient } from '@prisma/client'

const serverEntry = 'dist/api/apps/api/src/index.js'
const webIndex = 'apps/web/dist/index.html'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function hashAgentUserCode(userCode) {
  return createHash('sha256').update(`user:${userCode.replace(/-/g, '').toUpperCase()}`).digest('hex')
}

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    'google-chrome',
    'chromium',
    'chromium-browser',
  ].filter(Boolean)

  for (const candidate of candidates) {
    const result = spawnSync(candidate, ['--version'], { encoding: 'utf8' })
    if (result.status === 0) return candidate
  }

  throw new Error('No headless Chrome binary found. Set CHROME_BIN to google-chrome/chromium.')
}

async function waitForHttp(url, timeoutMs = 30000) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1000) })
      if (response.status < 500) return
    } catch {
      await delay(250)
    }
  }
  throw new Error(`Timed out waiting for ${url}`)
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...(options.headers || {}),
    },
  })
  const text = await response.text()
  const body = text ? JSON.parse(text) : {}
  if (!response.ok) {
    throw new Error(body?.error?.message || body?.message || `HTTP ${response.status}`)
  }
  return body
}

class CdpPage {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl)
    this.nextId = 1
    this.pending = new Map()
    this.events = new Map()
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true })
      this.ws.addEventListener('error', reject, { once: true })
    })
    this.ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id)
        this.pending.delete(message.id)
        if (message.error) reject(new Error(message.error.message || JSON.stringify(message.error)))
        else resolve(message.result)
        return
      }
      if (message.method && this.events.has(message.method)) {
        for (const listener of this.events.get(message.method)) listener(message.params)
      }
    })
  }

  async send(method, params = {}) {
    await this.ready
    const id = this.nextId++
    const promise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`CDP command timed out: ${method}`))
      }, 5000)
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer)
          resolve(value)
        },
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        },
      })
    })
    this.ws.send(JSON.stringify({ id, method, params }))
    return await promise
  }

  on(method, listener) {
    const listeners = this.events.get(method) ?? []
    listeners.push(listener)
    this.events.set(method, listeners)
  }

  waitForEvent(method, timeoutMs) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Timed out waiting for CDP event: ${method}`))
      }, timeoutMs)
      const listener = (params) => {
        clearTimeout(timer)
        const listeners = this.events.get(method) ?? []
        this.events.set(method, listeners.filter((item) => item !== listener))
        resolve(params)
      }
      this.on(method, listener)
    })
  }

  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.text || 'Browser evaluation failed')
    }
    return result.result?.value
  }

  async navigate(url) {
    const loaded = this.waitForEvent('Page.loadEventFired', 20000)
    await this.send('Page.navigate', { url })
    await loaded
    await this.waitForExpression(`location.href === ${JSON.stringify(url)}`, 5000, `navigation to ${url}`)
    await delay(250)
  }

  async waitFor(predicate, timeoutMs, label) {
    const source = `(${predicate.toString()})()`
    await this.waitForExpression(source, timeoutMs, label)
  }

  async waitForExpression(source, timeoutMs, label) {
    const startedAt = Date.now()
    let lastError = null
    while (Date.now() - startedAt < timeoutMs) {
      const ok = await this.evaluate(source).catch((error) => {
        lastError = error
        return false
      })
      if (ok) return
      await delay(200)
    }
    const text = await this.text().catch(() => '')
    const href = await this.evaluate('location.href').catch(() => '')
    throw new Error(`Timed out waiting for ${label}\nURL: ${href}\nLast CDP error: ${lastError instanceof Error ? lastError.message : lastError || '-'}\nPage text:\n${text.slice(0, 4000)}`)
  }

  async waitForText(text, timeoutMs = 15000) {
    await this.waitForExpression(`document.body?.innerText.includes(${JSON.stringify(text)})`, timeoutMs, `text "${text}"`)
  }

  async text() {
    return await this.evaluate('document.body ? document.body.innerText : ""')
  }

  async fillByPlaceholder(placeholder, value) {
    const ok = await this.evaluate(`(() => {
      const input = Array.from(document.querySelectorAll('input, textarea')).find((item) => (item.getAttribute('placeholder') || '').includes(${JSON.stringify(placeholder)}))
      if (!input) return false
      const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set
      setter.call(input, ${JSON.stringify(value)})
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    })()`)
    assert(ok, `Input placeholder not found: ${placeholder}`)
  }

  async clickText(text) {
    const ok = await this.evaluate(`(() => {
      const candidates = Array.from(document.querySelectorAll('button, a, label, [role="button"]'))
        .filter((item) => {
          const style = window.getComputedStyle(item)
          return style.display !== 'none' && style.visibility !== 'hidden' && item.getBoundingClientRect().width > 0 && item.getBoundingClientRect().height > 0
        })
      const item = candidates.find((node) => (node.innerText || node.textContent || '').includes(${JSON.stringify(text)}))
      if (!item) return false
      item.scrollIntoView({ block: 'center' })
      item.click()
      return true
    })()`)
    assert(ok, `Clickable text not found: ${text}`)
  }

  async submitFirstForm() {
    const ok = await this.evaluate(`(() => {
      const form = document.querySelector('form')
      if (!form) return false
      form.requestSubmit()
      return true
    })()`)
    assert(ok, 'No form found to submit')
  }

  close() {
    this.ws.close()
  }
}

async function createPage(chromePort, url = 'about:blank') {
  const response = await fetch(`http://127.0.0.1:${chromePort}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })
  const target = await response.json()
  const page = new CdpPage(target.webSocketDebuggerUrl)
  await page.send('Page.enable')
  await page.send('Runtime.enable')
  await page.send('Network.enable')
  return page
}

function startServer(env) {
  const child = spawn(process.execPath, [serverEntry], {
    cwd: process.cwd(),
    env,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const logs = []
  const collect = (chunk) => {
    logs.push(chunk.toString())
    if (logs.length > 100) logs.shift()
  }
  child.stdout.on('data', collect)
  child.stderr.on('data', collect)
  child.recentLogs = logs
  return child
}

function startChrome(chromeBin, chromePort, userDataDir, downloadDir) {
  return spawn(chromeBin, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--window-size=1440,1000',
    `--remote-debugging-port=${chromePort}`,
    `--user-data-dir=${userDataDir}`,
    `--disable-features=DownloadBubble`,
    'about:blank',
  ], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      XDG_DOWNLOAD_DIR: downloadDir,
    },
  })
}

async function stopProcess(child) {
  if (!child || child.exitCode !== null) return
  try {
    process.kill(-child.pid, 'SIGINT')
  } catch {
    child.kill('SIGINT')
  }
  await Promise.race([once(child, 'exit').catch(() => undefined), delay(3000)])
  if (child.exitCode === null) {
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {
      child.kill('SIGTERM')
    }
    await Promise.race([once(child, 'exit').catch(() => undefined), delay(2000)])
  }
}

function waitForDownloadedJson(downloadDir, timeoutMs = 10000) {
  const startedAt = Date.now()
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      const files = readdirSync(downloadDir)
      const found = files.find((file) => file.endsWith('.json') && !file.endsWith('.crdownload'))
      if (found) {
        clearInterval(timer)
        resolve(found)
        return
      }
      if (Date.now() - startedAt > timeoutMs) {
        clearInterval(timer)
        reject(new Error(`Timed out waiting for cleanup report download in ${downloadDir}`))
      }
    }, 250)
  })
}

async function seedData(prisma) {
  const account = await prisma.account.create({
    data: {
      email: 'browser-ops@example.com',
      displayName: 'Browser Ops Mailbox',
      provider: 'custom',
      authType: 'password',
      status: 'demo',
    },
  })
  const email = await prisma.email.create({
    data: {
      accountId: account.id,
      messageId: '<browser-ops@example.com>',
      uid: 101,
      folder: 'inbox',
      subject: 'Browser operational verifier',
      fromAddress: 'sender@example.com',
      fromName: 'Sender',
      to: account.email,
      date: new Date(),
      hasAttachment: true,
      snippet: 'Attachment admin browser verification',
      bodyText: 'Attachment admin browser verification',
    },
  })

  await prisma.mailAttachment.createMany({
    data: [
      {
        accountId: account.id,
        emailId: email.id,
        source: 'incoming',
        filename: 'clean.txt',
        contentType: 'text/plain',
        size: 12,
        content: Buffer.from('clean content'),
        scanStatus: 'clean',
        scanVerdict: 'local_policy_clean',
        scannedAt: new Date(),
      },
      {
        accountId: account.id,
        emailId: email.id,
        source: 'incoming',
        filename: 'pending.txt',
        contentType: 'text/plain',
        size: 13,
        content: Buffer.from('pending state'),
        scanStatus: 'pending',
      },
      {
        accountId: account.id,
        emailId: email.id,
        source: 'incoming',
        filename: 'scan-failed.txt',
        contentType: 'text/plain',
        size: 11,
        content: Buffer.from('scan failed'),
        scanStatus: 'skipped',
        scanVerdict: 'external_scan_failed',
        scanDetail: 'ClamAV unavailable',
        scannedAt: new Date(),
      },
      {
        accountId: account.id,
        emailId: email.id,
        source: 'incoming',
        filename: 'unavailable.bin',
        contentType: 'application/octet-stream',
        size: 2048,
        scanStatus: 'skipped',
        scanVerdict: 'content_unavailable',
        scanDetail: 'content unavailable',
        scannedAt: new Date(),
      },
    ],
  })

  return { account, email }
}

assert(existsSync(serverEntry), `missing ${serverEntry}; run npm run build first`)
assert(existsSync(webIndex), `missing ${webIndex}; run npm run build first`)

const dir = mkdtempSync(join(tmpdir(), 'koi-browser-operational-'))
const downloadDir = join(dir, 'downloads')
const userDataDir = join(dir, 'chrome-profile')
const dbPath = join(dir, 'browser.db')
const databaseUrl = `file:${dbPath}`
const port = 4700 + Math.floor(Math.random() * 1000)
const chromePort = 9700 + Math.floor(Math.random() * 1000)
const baseUrl = `http://127.0.0.1:${port}`
const setupToken = randomBytes(32).toString('base64url')
const env = {
  ...process.env,
  KOI_SETUP_TOKEN: setupToken,
  DATABASE_URL: databaseUrl,
  HOST: '127.0.0.1',
  PORT: String(port),
  APP_BASE_URL: baseUrl,
  WEB_DIST_DIR: 'apps/web/dist',
  MAIL_SECRET: 'browser-operational-secret-that-is-long-enough-for-tests',
}

let prisma = null
let server = null
let chrome = null
let page = null

try {
  mkdirSync(downloadDir, { recursive: true })
  mkdirSync(userDataDir, { recursive: true })
  writeFileSync(dbPath, '', { flag: 'a' })
  execFileSync('npx', ['prisma', 'db', 'push', '--skip-generate'], { env })

  process.env.DATABASE_URL = databaseUrl
  prisma = new PrismaClient()
  const seeded = await seedData(prisma)
  await prisma.$disconnect()
  prisma = null

  server = startServer(env)
  await waitForHttp(`${baseUrl}/api/health`)

  await requestJson(`${baseUrl}/api/setup`, {
    method: 'POST',
    headers: { 'x-koi-action': 'true' },
    body: JSON.stringify({
      setupToken,
      email: 'browseradmin',
      displayName: 'Browser Verifier Admin',
      password: 'Correct-Horse-Battery-Staple-2026!',
    }),
  })

  chrome = startChrome(findChrome(), chromePort, userDataDir, downloadDir)
  await waitForHttp(`http://127.0.0.1:${chromePort}/json/version`)
  page = await createPage(chromePort)
  await page.send('Browser.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: downloadDir,
  }).catch(async () => {
    await page.send('Page.setDownloadBehavior', {
      behavior: 'allow',
      downloadPath: downloadDir,
    })
  })

  await page.navigate(`${baseUrl}/login`)
  await page.waitForText('登录 Koi Mail')
  await page.fillByPlaceholder('用户名', 'browseradmin')
  await page.fillByPlaceholder('密码', 'Correct-Horse-Battery-Staple-2026!')
  await page.submitFirstForm()
  await page.waitForExpression("location.pathname !== '/login'", 20000, 'login redirect')

  await page.send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  })
  await page.navigate(`${baseUrl}/?view=all`)
  await page.waitForText('Browser operational verifier')
  const mobileListLayout = await page.evaluate(`(() => ({
    viewportWidth: document.documentElement.clientWidth,
    pageWidth: document.documentElement.scrollWidth,
    menuVisible: Boolean(document.querySelector('[aria-label="打开邮箱导航"]')?.getBoundingClientRect().width),
    detailVisible: Boolean(document.querySelector('[aria-label="返回邮件列表"]')?.getBoundingClientRect().width),
  }))()`)
  assert(mobileListLayout.pageWidth <= mobileListLayout.viewportWidth, `Mobile mailbox overflows horizontally: ${JSON.stringify(mobileListLayout)}`)
  assert(mobileListLayout.menuVisible, 'Mobile mailbox navigation button is not visible')
  assert(!mobileListLayout.detailVisible, 'Mail detail should not occupy the initial mobile list view')

  await page.evaluate(`document.querySelector('[aria-label="打开邮箱导航"]')?.click()`)
  await page.waitForExpression(
    `document.querySelector('aside [aria-label="关闭导航"]')?.getBoundingClientRect().left > 0 &&
      document.querySelector('aside')?.innerText.includes('browser-ops@example.com')`,
    5000,
    'visible mailbox drawer and test account',
  )
  await page.evaluate(`document.querySelector('aside [aria-label="关闭导航"]').click()`)
  await page.waitForExpression(`document.querySelector('aside').getBoundingClientRect().right <= 0`, 5000, 'closed mailbox drawer')
  await page.clickText('Browser operational verifier')
  await page.waitForExpression(
    `document.querySelector('.email-body')?.shadowRoot?.textContent?.includes('Attachment admin browser verification')`,
    20000,
    'mail body content in shadow root',
  )
  const mobileDetailLayout = await page.evaluate(`(() => ({
    viewportWidth: document.documentElement.clientWidth,
    pageWidth: document.documentElement.scrollWidth,
    backVisible: Boolean(document.querySelector('[aria-label="返回邮件列表"]')?.getBoundingClientRect().width),
  }))()`)
  assert(mobileDetailLayout.pageWidth <= mobileDetailLayout.viewportWidth, `Mobile detail overflows horizontally: ${JSON.stringify(mobileDetailLayout)}`)
  assert(mobileDetailLayout.backVisible, 'Mobile detail back button is not visible')
  await page.evaluate(`document.querySelector('[aria-label="返回邮件列表"]')?.click()`)
  await page.waitForText('Browser operational verifier')

  await page.send('Emulation.clearDeviceMetricsOverride')
  await page.navigate(`${baseUrl}/?view=all`)

  const attachmentAdmin = await page.evaluate(`(async () => {
    const summaryResponse = await fetch('/api/admin/attachments/summary', { credentials: 'include' })
    const summary = await summaryResponse.json()
    const reportResponse = await fetch('/api/admin/attachments/cleanup-report', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'content-type': 'application/json',
        'x-koi-action': 'true',
      },
      body: JSON.stringify({ dryRun: true }),
    })
    const reportText = await reportResponse.text()
    return {
      summaryOk: summaryResponse.ok,
      reportOk: reportResponse.ok,
      disposition: reportResponse.headers.get('content-disposition') || '',
      summary,
      report: JSON.parse(reportText),
    }
  })()`)
  assert(attachmentAdmin.summaryOk, 'Browser attachment summary request failed')
  assert(attachmentAdmin.reportOk, 'Browser cleanup report request failed')
  assert(attachmentAdmin.disposition.includes('attachment-cleanup-preview-'), 'Cleanup report response did not include download filename')
  assert(attachmentAdmin.summary.summary.total >= 4, 'Attachment summary did not include seeded attachments')
  assert(attachmentAdmin.summary.summary.pending >= 1, 'Attachment summary did not include pending count')
  assert(attachmentAdmin.summary.summary.failed >= 1, 'Attachment summary did not include external scan failure count')
  assert(attachmentAdmin.summary.summary.contentUnavailable >= 1, 'Attachment summary did not include content unavailable count')
  assert(Array.isArray(attachmentAdmin.summary.byScanStatus) && attachmentAdmin.summary.byScanStatus.length > 0, 'Attachment summary missing byScanStatus')
  assert(Array.isArray(attachmentAdmin.summary.byScanVerdict) && attachmentAdmin.summary.byScanVerdict.length > 0, 'Attachment summary missing byScanVerdict')
  assert(attachmentAdmin.report.filename.startsWith('attachment-cleanup-preview-'), 'Cleanup report payload filename is wrong')
  assert(attachmentAdmin.report.dryRun === true, 'Cleanup report should default to dry-run')

  const started = await requestJson(`${baseUrl}/api/agent-auth/device/start`, {
    method: 'POST',
    body: JSON.stringify({
      agentName: 'Browser Operational Agent',
      deviceName: 'Headless Chrome',
    }),
  })
  assert(started.userCode, 'Device authorization did not return userCode')

  page.close()
  page = await createPage(chromePort)
  await page.navigate(`${baseUrl}/agent/authorize?userCode=${encodeURIComponent(started.userCode)}`)
  for (const text of [
    'Koi Mail · Agent 授权',
    'Headless Chrome',
    seeded.account.email,
    '读邮件',
    '下载附件',
    '发信 / 回复',
    '确认授权',
  ]) {
    await page.waitForText(text)
  }
  // Never rely on granting every mailbox by default. Select the seeded account only.
  const selected = await page.evaluate(`(() => {
    const rows = Array.from(document.querySelectorAll('div[role="checkbox"]'))
    const row = rows.find(item => item.innerText.includes(${JSON.stringify(seeded.account.email)}))
    if (!row || rows.some(item => item.getAttribute('aria-checked') !== 'false')) return false
    row.click()
    return true
  })()`)
  assert(selected, 'Test account missing or a mailbox was preselected')
  await page.waitForExpression(
    `Array.from(document.querySelectorAll('button[role="checkbox"]')).some(item =>
      item.innerText.includes('读邮件') && !item.disabled && item.getAttribute('aria-checked') === 'true')`,
    5000,
    'read permission for the selected mailbox',
  )
  await page.clickText('确认授权')
  await page.waitForText('授权已完成', 15000)

  prisma = new PrismaClient()
  const authorization = await prisma.agentDeviceAuthorization.findUnique({
    where: { userCodeHash: hashAgentUserCode(started.userCode) },
  })
  assert(authorization?.status === 'approved', 'Browser authorization did not approve the device request')
  const permission = await prisma.agentMailboxPermission.findFirst({
    where: {
      accountId: seeded.account.id,
      canRead: true,
    },
  })
  assert(permission, 'Browser authorization did not create mailbox permission')
  await prisma.$disconnect()
  prisma = null

  console.log('browser operational verification ok')
} finally {
  if (page) page.close()
  if (prisma) await prisma.$disconnect().catch(() => undefined)
  await stopProcess(chrome)
  await stopProcess(server)
  rmSync(dir, { recursive: true, force: true })
}
