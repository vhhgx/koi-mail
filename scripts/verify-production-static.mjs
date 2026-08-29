import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { once } from 'node:events'
import { createServer } from 'node:net'

const port = process.env.VERIFY_PORT ? Number(process.env.VERIFY_PORT) : await findAvailablePort()
const baseUrl = process.env.VERIFY_BASE_URL ?? `http://127.0.0.1:${port}`
const serverEntry = 'dist/api/apps/api/src/index.js'
const webIndex = 'apps/web/dist/index.html'
const shouldStartServer = process.env.VERIFY_START_SERVER !== '0' && !process.env.VERIFY_BASE_URL

let server = null

try {
  if (!existsSync(serverEntry)) {
    throw new Error(`missing ${serverEntry}; run npm run build first`)
  }
  if (!existsSync(webIndex)) {
    throw new Error(`missing ${webIndex}; run npm run build first`)
  }

  if (shouldStartServer) {
    if (await isHttpReady(`${baseUrl}/api/health`)) {
      throw new Error(`verification port is already in use: ${port}; use VERIFY_BASE_URL to verify an existing service`)
    }
    server = startProductionServer()
  }

  await waitForHttp(`${baseUrl}/api/health`, 'api health')
  await assertJsonHealth()
  await assertSpaFallback('/')
  await assertSpaFallback('/login')
  await assertSpaFallback('/compose')
  await assertSpaFallback('/settings')

  console.log(`production static smoke ok: ${baseUrl}`)
} finally {
  if (server) {
    await stopProcess(server)
  }
}

async function findAvailablePort() {
  const probe = createServer()
  probe.listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const address = probe.address()
  const availablePort = typeof address === 'object' && address ? address.port : 0
  probe.close()
  await once(probe, 'close')
  if (!availablePort) throw new Error('could not allocate a verification port')
  return availablePort
}

function startProductionServer() {
  const child = spawn('node', [serverEntry], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      WEB_DIST_DIR: 'apps/web/dist',
      DISABLE_MAIL_SCHEDULER: 'true',
      DISABLE_MAIL_IDLE_WATCHERS: 'true',
    },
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
      console.error(`production server exited with code ${code}`)
      console.error(logs.join(''))
    } else if (signal && signal !== 'SIGINT' && signal !== 'SIGTERM') {
      console.error(`production server exited with signal ${signal}`)
      console.error(logs.join(''))
    }
  })
  child.recentLogs = logs
  return child
}

async function assertJsonHealth() {
  const response = await fetch(`${baseUrl}/api/health`)
  const payload = await response.json()
  if (!payload?.ok || payload.service !== 'lumina-mail-api') {
    throw new Error(`unexpected health payload: ${JSON.stringify(payload)}`)
  }
}

async function assertSpaFallback(path) {
  const response = await fetch(`${baseUrl}${path}`)
  const text = await response.text()
  if (!response.ok) {
    throw new Error(`${path} returned ${response.status}`)
  }
  if (!text.includes('<title>Lumina Mail</title>') || !text.includes('<div id="app">')) {
    throw new Error(`${path} did not return the Vue SPA index.html`)
  }
}

async function waitForHttp(url, label) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < 30_000) {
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
