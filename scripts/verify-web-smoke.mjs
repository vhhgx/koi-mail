import { spawn, spawnSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { once } from 'node:events'

const rootUrl = process.env.VERIFY_BASE_URL ?? 'http://127.0.0.1:5173'
const apiUrl = process.env.VERIFY_API_URL ?? 'http://127.0.0.1:4000'
const shouldStartServer = process.env.VERIFY_START_SERVER !== '0' && !process.env.VERIFY_BASE_URL
const chromeBin = findChrome()
const runtimeErrorPatterns = [
  'TypeError',
  'ReferenceError',
  'SyntaxError',
  'Internal server error',
  '[vite] Internal Server Error',
]

let server = null

try {
  if (shouldStartServer && !(await isHttpReady(`${rootUrl}/login`))) {
    server = startDevServer()
  }

  await waitForHttp(`${rootUrl}/login`, 'web')
  await waitForApiHealth()

  await assertPage('/login', ['登录 Lumina Mail'])
  await assertPage('/', ['登录 Lumina Mail', '创建初始管理员', 'Lumina Mail'])
  await assertPage('/setup', ['创建初始管理员', '登录 Lumina Mail'])
  await assertPage('/agent/authorize', ['Lumina Mail Agent 授权'])

  console.log(`web smoke ok: ${rootUrl}`)
} finally {
  if (server) {
    await stopProcess(server)
  }
}

function startDevServer() {
  const child = spawn('npm', ['run', 'dev'], {
    cwd: process.cwd(),
    env: process.env,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const logs = []
  const collect = (chunk) => {
    logs.push(chunk.toString())
    if (logs.length > 80) logs.shift()
  }
  child.stdout.on('data', collect)
  child.stderr.on('data', collect)
  child.on('exit', (code, signal) => {
    if (code !== null && code !== 0) {
      console.error(`dev server exited with code ${code}`)
      console.error(logs.join(''))
    } else if (signal && signal !== 'SIGINT' && signal !== 'SIGTERM') {
      console.error(`dev server exited with signal ${signal}`)
      console.error(logs.join(''))
    }
  })
  child.recentLogs = logs
  return child
}

async function waitForApiHealth() {
  await waitForHttp(`${apiUrl}/api/health`, 'api')
  const response = await fetch(`${apiUrl}/api/health`)
  const payload = await response.json()
  if (!payload?.ok) {
    throw new Error(`api health did not return ok: ${JSON.stringify(payload)}`)
  }
}

async function assertPage(path, expectedTexts) {
  const dom = dumpDom(`${rootUrl}${path}`)
  const matched = expectedTexts.some((text) => dom.includes(text))
  if (!matched) {
    throw new Error(`page ${path} did not contain any expected text: ${expectedTexts.join(' | ')}`)
  }
  const runtimeError = runtimeErrorPatterns.find((pattern) => dom.includes(pattern))
  if (runtimeError) {
    throw new Error(`page ${path} contains runtime error marker: ${runtimeError}`)
  }
}

function dumpDom(url) {
  const result = spawnSync(chromeBin, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--virtual-time-budget=5000',
    '--dump-dom',
    url,
  ], {
    cwd: process.cwd(),
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  })

  if (result.status !== 0) {
    throw new Error(`chrome failed for ${url}\n${result.stderr || result.stdout}`)
  }

  return result.stdout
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

async function waitForHttp(url, label) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < 45_000) {
    if (await isHttpReady(url)) return
    await delay(500)
  }
  if (server?.recentLogs?.length) {
    console.error(server.recentLogs.join(''))
  }
  throw new Error(`timed out waiting for ${label}: ${url}`)
}

async function isHttpReady(url) {
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 1500)
    const response = await fetch(url, { signal: controller.signal })
    clearTimeout(timeout)
    return response.status < 500
  } catch {
    return false
  }
}

async function stopProcess(child) {
  if (child.exitCode !== null) return
  killProcessGroup(child, 'SIGINT')
  await waitForExit(child, 5000)
  if (child.exitCode === null) {
    killProcessGroup(child, 'SIGTERM')
    await waitForExit(child, 2000)
  }
}

function killProcessGroup(child, signal) {
  try {
    process.kill(-child.pid, signal)
  } catch {
    child.kill(signal)
  }
}

async function waitForExit(child, timeoutMs) {
  if (child.exitCode !== null) return
  await Promise.race([
    once(child, 'exit').catch(() => undefined),
    delay(timeoutMs),
  ])
}
