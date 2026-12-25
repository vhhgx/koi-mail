#!/usr/bin/env node
/**
 * 绿色免安装包端到端冒烟测试：
 *   1. 解压 zip 到临时目录
 *   2. 双击等价方式启动 Start-KoiMail.bat / Start-KoiMail.command（禁自动开浏览器）
 *   3. 校验 HTTP 服务、首页静态文件、data 目录初始化
 *   4. 用包内自带 node 跑 tsx 桥接脚本 + Prisma 原生引擎查询（验证裁剪依赖完整）
 *
 * 用法：node scripts/verify-portable.mjs <zip路径>
 */
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import { spawn, spawnSync } from 'node:child_process'

const zipPath = path.resolve(process.argv[2] || '')
if (!zipPath || !fs.existsSync(zipPath)) {
  console.error('请传入存在的 zip 文件路径，例如 node scripts/verify-portable.mjs release-out/KoiMail-Linux-x64.zip')
  process.exit(1)
}

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'koi-verify-'))

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', ...opts })
  if (r.status !== 0) {
    throw new Error(`命令失败：${cmd} ${args.join(' ')}\nstdout: ${r.stdout}\nstderr: ${r.stderr}`)
  }
  return r
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.once('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address()
      srv.close(() => resolve(port))
    })
  })
}

let child = null
async function stopLauncher() {
  if (!child?.pid || child.exitCode !== null || child.signalCode) return
  const exited = once(child, 'exit')
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    try { process.kill(-child.pid, 'SIGKILL') } catch { child.kill('SIGKILL') }
  }
  const timer = AbortSignal.timeout(10000)
  await Promise.race([exited, once(timer, 'abort').then(() => { throw new Error('便携版进程未退出') })])
  child = null
}

try {
  console.log(`[verify] 解压 ${zipPath}`)
  if (process.platform === 'win32') {
    run('powershell.exe', [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${TMP.replace(/'/g, "''")}' -Force`,
    ])
  } else {
    run('unzip', ['-q', zipPath, '-d', TMP])
  }

  const root = path.join(TMP, 'KoiMail')
  const appDir = path.join(root, 'app')
  const dataDir = path.join(root, 'data')
  if (!fs.existsSync(appDir)) throw new Error('压缩包内缺少 KoiMail/app 目录（注意顶层目录层级）')

  const port = await getFreePort()
  const baseUrl = `http://127.0.0.1:${port}`
  const setupToken = randomBytes(32).toString('base64url')
  const env = {
    ...process.env,
    KOI_SETUP_TOKEN: setupToken,
    PORT: String(port),
    KOI_NO_OPEN: '1',
    KOI_DATA_DIR: dataDir,
    KOI_LAN_IP: '127.0.0.1',
    NO_PROXY: '*',
    no_proxy: '*',
  }

  async function startLauncher() {
    console.log(`[verify] 启动服务，端口 ${port}`)
    if (process.platform === 'win32') {
      const batPath = path.join(root, 'Start-KoiMail.bat')
      child = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `""${batPath}""`], {
        cwd: root,
        env,
        windowsVerbatimArguments: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } else {
      const launcher = path.join(root, 'Start-KoiMail.command')
      fs.chmodSync(launcher, 0o755)
      child = spawn('/bin/bash', [launcher], { cwd: root, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
    }

    let outBuf = ''
    let errBuf = ''
    child.stdout.on('data', (d) => { outBuf += d.toString() })
    child.stderr.on('data', (d) => { errBuf += d.toString() })

    const deadline = Date.now() + 90000
    let ready = false
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode) throw new Error('便携版启动失败')
      try {
        const res = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1500) })
        if (res.status < 500) {
          ready = true
          break
        }
      } catch {
        // retry
      }
      await new Promise((r) => setTimeout(r, 1000))
    }
    if (outBuf.includes(setupToken) || errBuf.includes(setupToken)) throw new Error('凭证出现在启动日志中')
    if (!ready) throw new Error('服务 90 秒内未就绪')
  }

  async function setupRequired() {
    const response = await fetch(`${baseUrl}/api/auth/me`)
    if (!response.ok) throw new Error('无法读取初始化状态')
    return (await response.json()).setupRequired
  }

  async function initialize(email) {
    return fetch(`${baseUrl}/api/setup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-koi-action': 'true' },
      body: JSON.stringify({ setupToken, email, password: randomBytes(24).toString('hex') + 'Z!7a' }),
    })
  }

  await startLauncher()
  if (await setupRequired() !== true) throw new Error('全新数据目录应要求初始化')
  const initial = await initialize('first@example.test')
  if (!initial.ok || !initial.headers.has('set-cookie')) throw new Error(`首次初始化失败：${initial.status}`)
  await stopLauncher()
  await startLauncher()
  if (await setupRequired() !== false) throw new Error('重启后初始化状态丢失')
  const replay = await initialize('second@example.test')
  if (replay.status !== 403 || replay.headers.has('set-cookie') ||
      (await replay.json()).error?.code !== 'SETUP_ALREADY_COMPLETE') throw new Error('重启后未拒绝重复初始化')
  if (fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8').includes(setupToken)) {
    throw new Error('初始化凭证被保存到配置文件')
  }
  console.log('[verify] 首次初始化成功，重启后不可重复初始化')

  const home = await fetch(`${baseUrl}/`)
  const html = await home.text()
  if (home.status !== 200 || !/<div[^>]+id=["']app["']/.test(html)) {
    throw new Error(`首页返回异常：status=${home.status}, head=${html.slice(0, 200)}`)
  }
  if (!fs.existsSync(path.join(dataDir, 'koi.db')) || !fs.existsSync(path.join(dataDir, 'config.json'))) {
    throw new Error('data/koi.db 或 data/config.json 未生成')
  }
  const cfg = JSON.parse(fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8'))
  if (!cfg.mailSecret || cfg.mailSecret.length < 32) throw new Error('config.json 中 mailSecret 异常')
  console.log('[verify] HTTP 服务与数据库初始化通过')

  const runtimeNode = path.join(root, 'runtime', process.platform === 'win32' ? 'node.exe' : 'node')
  const dbUrl = 'file:' + path.join(dataDir, 'koi.db').replace(/\\/g, '/')

  // 1) Prisma native engine query
  const pq = spawnSync(
    runtimeNode,
    [
      '--input-type=module',
      '-e',
      `import { PrismaClient } from '@prisma/client'; const p = new PrismaClient(); const r = await p.$queryRawUnsafe('SELECT CAST(count(*) AS INTEGER) AS c FROM _prisma_migrations'); console.log('MIGRATIONS=' + r[0].c); await p.$disconnect();`,
    ],
    { cwd: appDir, env: { ...env, DATABASE_URL: dbUrl, MAIL_SECRET: cfg.mailSecret, NODE_ENV: 'production' }, encoding: 'utf8' },
  )
  if (pq.status !== 0 || !/MIGRATIONS=\d+/.test(pq.stdout)) {
    throw new Error(`包内 Prisma 引擎查询失败：\n${pq.stdout}\n${pq.stderr}`)
  }
  console.log('[verify] 包内 Prisma 原生引擎查询通过：', pq.stdout.trim())

  // 2) tsx + esbuild bridge compilation (expected exit code 2 from missing CLI args)
  const br = spawnSync(
    runtimeNode,
    ['node_modules/tsx/dist/cli.mjs', 'scripts/koa-account-ops-bridge.ts'],
    { cwd: appDir, env: { ...env, DATABASE_URL: dbUrl, MAIL_SECRET: cfg.mailSecret, NODE_ENV: 'production' }, encoding: 'utf8' },
  )
  if (br.status !== 2 || !String(br.stderr).includes('Operation and account id are required')) {
    throw new Error(`桥接脚本 tsx/esbuild 执行异常（期望退出码 2，实际 ${br.status}）：\n${br.stdout}\n${br.stderr}`)
  }
  console.log('[verify] 包内 tsx + esbuild 桥接脚本编译执行通过')

  console.log('[verify] ALL SMOKE CHECKS PASSED ✓')
} finally {
  await stopLauncher().catch(() => {})
  try { fs.rmSync(TMP, { recursive: true, force: true }) } catch {}
}
