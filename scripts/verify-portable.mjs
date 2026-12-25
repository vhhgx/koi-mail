#!/usr/bin/env node
/**
 * 绿色免安装包端到端冒烟测试：
 *   1. 解压 zip 到临时目录
 *   2. 双击等价方式启动 Start-KoiMail.bat / Start-KoiMail.command（禁自动开浏览器）
 *   3. 校验 HTTP 服务、首页静态文件、data 目录初始化
 *   4. 用包内自带 node 跑 tsx 桥接脚本 + Prisma 原生引擎查询（验证裁剪依赖完整）
 *   5. 用历史迁移建立旧库，验证升级、旧授权、重复启动和失败回滚
 *
 * 用法：node scripts/verify-portable.mjs <zip路径>
 */
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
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

  await stopLauncher()
  const cookie = initial.headers.get('set-cookie').split(';')[0]
  const migrationDir = path.join(appDir, 'prisma/migrations')
  const versions = fs.readdirSync(migrationDir).filter(name => /^\d+_/.test(name)).sort()
  const orbit = versions.indexOf('20261217000000_orbit_connect')
  assert.ok(orbit > 0 && versions.length > orbit + 1)
  const token = 'koi_connect_' + randomBytes(32).toString('base64url')

  function createOldData(count) {
    const dir = fs.mkdtempSync(path.join(TMP, 'old-'))
    fs.copyFileSync(path.join(dataDir, 'config.json'), path.join(dir, 'config.json'))
    fs.mkdirSync(path.join(dir, 'attachments'))
    fs.writeFileSync(path.join(dir, 'attachments/legacy.txt'), 'hello')
    const db = new DatabaseSync(path.join(dir, 'koi.db'))
    try {
      db.exec('PRAGMA journal_mode=WAL')
      for (const name of versions.slice(0, count)) {
        db.exec(fs.readFileSync(path.join(migrationDir, name, 'migration.sql'), 'utf8'))
      }
      // Reuse the real Prisma ledger format and the session issued by setup.
      db.prepare('ATTACH DATABASE ? AS fresh').run(path.join(dataDir, 'koi.db'))
      db.exec(db.prepare("SELECT sql FROM fresh.sqlite_schema WHERE name='_prisma_migrations'").get().sql)
      db.prepare('INSERT INTO main._prisma_migrations SELECT * FROM fresh._prisma_migrations WHERE migration_name <= ?')
        .run(versions[count - 1])
      db.exec(`
        INSERT INTO main.User SELECT * FROM fresh.User;
        INSERT INTO main.Session SELECT * FROM fresh.Session;
        DETACH DATABASE fresh;
        INSERT INTO Account (id,email,provider,ownerUserId,syncEnabled,idleEnabled,updatedAt)
          SELECT 'box','legacy@example.test','imap',id,0,0,CURRENT_TIMESTAMP FROM User;
        INSERT INTO UserMailboxPermission (id,userId,accountId,canRead,canWrite,updatedAt)
          SELECT 'grant',id,'box',1,0,CURRENT_TIMESTAMP FROM User;
        INSERT INTO Email (id,accountId,messageId,uid,subject,fromAddress,"to",date,hasAttachment,updatedAt)
          VALUES ('mail','box','legacy',1,'升级前邮件','sender@example.test','legacy@example.test',CURRENT_TIMESTAMP,1,CURRENT_TIMESTAMP);
        INSERT INTO MailAttachment (id,accountId,emailId,filename,contentType,size,contentPath,scanStatus)
          VALUES ('file','box','mail','legacy.txt','text/plain',5,'legacy.txt','clean');
        INSERT INTO MailTask (id,userId,title,sourceEmailId,updatedAt)
          SELECT 'task',id,'历史待办','mail',CURRENT_TIMESTAMP FROM User;
      `)
      if (count > orbit) {
        db.exec("INSERT INTO ConnectChange (userId,taskId) SELECT userId,id FROM MailTask")
        db.prepare(`INSERT INTO ConnectKey (id,userId,label,tokenHash,expiresAt)
          SELECT 'key',id,'旧授权',?,? FROM User`)
          .run(createHash('sha256').update(token).digest('hex'), Date.now() + 3600000)
      }
    } finally {
      db.close()
    }
    return dir
  }

  function backups(dir) {
    return fs.readdirSync(dir).filter(name => name.startsWith('koi.db.before-upgrade-') && name.endsWith('.db'))
  }

  async function request(route, options = { headers: { cookie } }) {
    const response = await fetch(baseUrl + route, options)
    assert.ok(response.ok, route + ' 请求失败，状态码 ' + response.status)
    return response.headers.get('content-type')?.includes('application/json') ? response.json() : response.text()
  }

  for (const count of [orbit, versions.length - 1]) {
    const dir = createOldData(count)
    env.KOI_DATA_DIR = dir
    await startLauncher()
    assert.equal((await request('/api/emails/mail')).email.subject, '升级前邮件')
    assert.equal(await request('/api/attachments/file'), 'hello')
    const bearer = count > orbit ? token : (await request('/api/connect/keys', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json', 'x-koi-action': 'true' },
      body: JSON.stringify({ label: '升级后授权' }),
    })).token
    const changes = () => request('/api/connect/v1/changes', {
      headers: { authorization: 'Bearer ' + bearer },
    })
    const sync = await changes()
    assert.deepEqual(sync.permissions, ['todos:read'])
    assert.deepEqual(sync.changes.map(item => [item.data.title, item.data.sourceUrl]), [['历史待办', '/?emailId=mail']])
    await stopLauncher()
    await startLauncher()
    assert.deepEqual((await changes()).changes, sync.changes)
    await stopLauncher()
    assert.equal(backups(dir).length, 1)
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')).mailSecret, cfg.mailSecret)
    const upgraded = new DatabaseSync(path.join(dir, 'koi.db'))
    try {
      assert.equal(upgraded.prepare('SELECT count(*) AS n FROM _prisma_migrations WHERE finished_at IS NOT NULL').get().n, versions.length)
      upgraded.exec('SELECT pendingRecipientsJson FROM SentMessage LIMIT 0; SELECT recipientResultJson FROM SentMessageAttempt LIMIT 0')
      const grant = upgraded.prepare("SELECT canRead,canWrite FROM UserMailboxPermission WHERE id='grant'").get()
      assert.deepEqual([grant.canRead, grant.canWrite], [1, 0])
    } finally {
      upgraded.close()
    }
    console.log('[verify] 旧库升级及重启通过：', versions[count - 1])
  }

  // Make Orbit fail after its first CREATE TABLE. Keep a committed change in the WAL.
  const broken = createOldData(orbit)
  const original = new DatabaseSync(path.join(broken, 'koi.db'))
  try {
    original.exec("CREATE TABLE ConnectKey (id TEXT); UPDATE MailTask SET title='WAL 待办'")
    const failure = spawnSync(runtimeNode, ['launcher.mjs'], {
      cwd: appDir, env: { ...env, KOI_DATA_DIR: broken }, encoding: 'utf8', timeout: 15000,
    })
    assert.equal(failure.status, 1)
    assert.match(failure.stderr, /20261217000000_orbit_connect/)
    const files = backups(broken)
    assert.equal(files.length, 1)
    assert.ok(failure.stderr.includes(files[0]))
    const saved = new DatabaseSync(path.join(broken, files[0]), { readOnly: true })
    try {
      for (const db of [original, saved]) {
        assert.equal(db.prepare('PRAGMA quick_check').get().quick_check, 'ok')
        assert.equal(db.prepare('SELECT title FROM MailTask').get().title, 'WAL 待办')
        assert.equal(db.prepare("SELECT name FROM sqlite_schema WHERE name='ConnectInstance'").get(), undefined)
        assert.equal(db.prepare('SELECT count(*) AS n FROM _prisma_migrations').get().n, orbit)
      }
    } finally {
      saved.close()
    }
  } finally {
    original.close()
  }
  console.log('[verify] 迁移失败已回滚，原库和 WAL 备份完整')

  console.log('[verify] ALL SMOKE CHECKS PASSED ✓')
} finally {
  await stopLauncher().catch(() => {})
  try { fs.rmSync(TMP, { recursive: true, force: true }) } catch {}
}
