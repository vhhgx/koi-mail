#!/usr/bin/env node
/**
 * 跨平台绿色免安装包打包脚本（需在目标平台的机器/CI Runner 上原生执行）。
 *
 * 用法：
 *   node scripts/package-portable.mjs
 *
 * 可选环境变量：
 *   PORTABLE_OUT_DIR   输出目录（默认 <repo>/release-out）
 *   PORTABLE_VERSION   版本号（默认取 package.json version）
 *
 * 产出：
 *   KoiMail-<Windows|macOS|Linux>-<arch>.zip（内含顶层 KoiMail/ 目录）
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TARGET_PLATFORM = process.platform // 'win32' | 'darwin' | 'linux'
const TARGET_ARCH = process.arch // 'x64' | 'arm64'
const pkgJson = JSON.parse(fs.readFileSync(path.join(SRC, 'package.json'), 'utf8'))
const VERSION = process.env.PORTABLE_VERSION || pkgJson.version || '0.1.0'
const OUT_DIR = path.resolve(process.env.PORTABLE_OUT_DIR || path.join(SRC, 'release-out'))

const platformLabel = TARGET_PLATFORM === 'win32' ? 'Windows' : TARGET_PLATFORM === 'darwin' ? 'macOS' : 'Linux'
const slug = `${platformLabel}-${TARGET_ARCH}`
const zipName = `KoiMail-${slug}.zip`
// The packaging process also supplies the runtime shipped to users.
if (typeof process.getBuiltinModule?.('node:sqlite')?.backup !== 'function') {
  throw new Error('便携版数据库备份需要内置 node:sqlite.backup，请使用 Node 22.16+ 或 Node 24+ 打包')
}
const BUILD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), `koi-portable-${slug}-`))
const STAGE = path.join(BUILD_DIR, 'KoiMail')
const APP = path.join(STAGE, 'app')

function log(msg) {
  console.log(`[package-portable] ${msg}`)
}

for (const required of [
  'dist/api/apps/api/src/index.js',
  'apps/web/dist/index.html',
  'node_modules/.prisma/client/index.js',
  'node_modules/tsx/dist/cli.mjs',
]) {
  if (!fs.existsSync(path.join(SRC, required))) {
    throw new Error(`缺少 ${required}，请先运行 npm run db:generate && npm run build`)
  }
}

fs.mkdirSync(OUT_DIR, { recursive: true })
fs.rmSync(path.join(OUT_DIR, zipName), { force: true })

// ---------- 1. Dependency closure from package-lock.json ----------
const lock = JSON.parse(fs.readFileSync(path.join(SRC, 'package-lock.json'), 'utf8')).packages

const FRONT_ONLY = new Set([
  'vue', 'vue-router', 'reka-ui', '@radix-icons/vue',
  '@tiptap/extension-link', '@tiptap/extension-text-align', '@tiptap/extension-text-style',
  '@tiptap/extension-underline', '@tiptap/starter-kit', '@tiptap/vue-3',
  '@vueuse/core', 'class-variance-authority', 'tailwindcss-animate', 'dompurify',
])
const rootDeps = Object.fromEntries(Object.entries(pkgJson.dependencies || {}).filter(([k]) => !FRONT_ONLY.has(k)))
// Bridge TS scripts run through tsx at runtime, which transpiles via esbuild.
rootDeps.tsx = pkgJson.devDependencies?.tsx || '*'
rootDeps.esbuild = lock['node_modules/esbuild']?.version || pkgJson.devDependencies?.esbuild || '*'

function resolvePkg(fromPkg, name) {
  let cur = fromPkg
  while (true) {
    const cand = (cur + '/node_modules/' + name).replace(/^\/+/, '')
    if (lock[cand]) return cand
    const idx = cur.lastIndexOf('/node_modules/')
    if (idx === -1) break
    cur = cur.slice(0, idx)
  }
  const rootCand = 'node_modules/' + name
  return lock[rootCand] ? rootCand : null
}

const seen = new Set()
const stack = Object.keys(rootDeps).map((k) => 'node_modules/' + k)
while (stack.length) {
  const p = stack.pop()
  if (seen.has(p) || !lock[p]) continue
  seen.add(p)
  const info = lock[p]
  for (const dep of Object.keys({ ...(info.dependencies || {}), ...(info.optionalDependencies || {}) })) {
    const r = resolvePkg(p, dep)
    if (r) stack.push(r)
  }
}

function pkgSupportedOnTarget(pkgDir) {
  const pj = path.join(pkgDir, 'package.json')
  if (!fs.existsSync(pj)) return false
  let meta
  try {
    meta = JSON.parse(fs.readFileSync(pj, 'utf8'))
  } catch {
    return true
  }
  if (meta.os && !meta.os.includes(TARGET_PLATFORM)) return false
  if (meta.cpu && !meta.cpu.includes(TARGET_ARCH)) return false
  return true
}

function shouldSkipFile(pkgRel, fname) {
  if (fname === '.DS_Store') return true
  if (fname.endsWith('.map') || fname.endsWith('.d.ts') || fname.endsWith('.d.mts') || fname.endsWith('.tsbuildinfo') || fname.endsWith('.wasm')) {
    return true
  }
  if (pkgRel === 'node_modules/@prisma/client') {
    const low = fname.toLowerCase()
    if (['wasm', 'postgresql', 'mysql', 'sqlserver', 'cockroachdb', 'compiler'].some((x) => low.includes(x))) return true
  }
  return false
}

function copyPkgFiltered(srcDir, dstDir, pkgRel) {
  fs.mkdirSync(dstDir, { recursive: true })
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === 'node_modules') continue
    const s = path.join(srcDir, entry.name)
    const d = path.join(dstDir, entry.name)
    if (entry.isDirectory()) copyPkgFiltered(s, d, pkgRel)
    else if (entry.isFile() && !shouldSkipFile(pkgRel, entry.name)) {
      fs.mkdirSync(path.dirname(d), { recursive: true })
      fs.copyFileSync(s, d)
      if (process.platform !== 'win32') {
        const mode = fs.statSync(s).mode
        if (mode & 0o111) fs.chmodSync(d, 0o755)
      }
    }
  }
}

let copied = 0
for (const rel of [...seen].sort()) {
  const srcDir = path.join(SRC, rel)
  if (!fs.existsSync(srcDir) || !fs.statSync(srcDir).isDirectory()) continue
  if (!pkgSupportedOnTarget(srcDir)) continue
  copyPkgFiltered(srcDir, path.join(APP, rel), rel)
  copied++
}
log(`copied ${copied} dependency packages for ${TARGET_PLATFORM}-${TARGET_ARCH}`)

// Copy generated native Prisma client including its native query engine binary.
const prismaClientSrc = path.join(SRC, 'node_modules/.prisma/client')
const prismaClientDst = path.join(APP, 'node_modules/.prisma/client')
fs.mkdirSync(prismaClientDst, { recursive: true })
for (const name of fs.readdirSync(prismaClientSrc)) {
  if (name.endsWith('.map') || name.endsWith('.d.ts') || name.endsWith('.wasm')) continue
  if (name === 'edge.js' || name === 'index-browser.js') continue
  const s = path.join(prismaClientSrc, name)
  if (fs.statSync(s).isFile()) fs.copyFileSync(s, path.join(prismaClientDst, name))
}
const hasEngine = fs.readdirSync(prismaClientDst).some((n) => n.includes('query_engine') && n.endsWith('.node'))
if (!hasEngine) throw new Error('未在 .prisma/client 中找到当前平台的原生 query_engine .node 文件')

// ---------- 2. App code, frontend dist, bridge TS sources ----------
for (const dir of ['dist', 'server']) {
  fs.cpSync(path.join(SRC, dir), path.join(APP, dir), { recursive: true })
}
fs.cpSync(path.join(SRC, 'apps/web/dist'), path.join(APP, 'apps/web/dist'), { recursive: true })
fs.mkdirSync(path.join(APP, 'scripts'), { recursive: true })
for (const f of fs.readdirSync(path.join(SRC, 'scripts'))) {
  if (/^koa-.*\.ts$/.test(f)) {
    fs.copyFileSync(path.join(SRC, 'scripts', f), path.join(APP, 'scripts', f))
  }
}
fs.mkdirSync(path.join(APP, 'prisma'), { recursive: true })
fs.copyFileSync(path.join(SRC, 'prisma/schema.prisma'), path.join(APP, 'prisma/schema.prisma'))
fs.cpSync(path.join(SRC, 'prisma/migrations'), path.join(APP, 'prisma/migrations'), { recursive: true })

fs.writeFileSync(
  path.join(APP, 'package.json'),
  JSON.stringify({ name: 'koi-mail-portable', version: VERSION, private: true, type: 'module' }, null, 2),
  'utf8',
)

// ---------- 3. Pre-migrated SQLite template database ----------
const tmpDbName = `.portable-tmp-${process.pid}.db`
const tmpDbAbs = path.join(SRC, 'prisma', tmpDbName)
const templateDbDst = path.join(APP, 'prisma-template/koi.db')
fs.mkdirSync(path.dirname(templateDbDst), { recursive: true })
try {
  const res = spawnSync(
    process.execPath,
    [path.join(SRC, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy', '--schema', 'prisma/schema.prisma'],
    {
      cwd: SRC,
      encoding: 'utf8',
      env: { ...process.env, DATABASE_URL: 'file:' + tmpDbAbs.replace(/\\/g, '/'), RUST_BACKTRACE: '1' },
    },
  )
  if (res.status !== 0) {
    throw new Error(`prisma migrate deploy 失败：\n${res.stdout}\n${res.stderr}`)
  }
  if (!fs.existsSync(tmpDbAbs)) throw new Error('migrate deploy 后未找到生成的模板数据库文件')
  fs.copyFileSync(tmpDbAbs, templateDbDst)
  log(`template db prepared (${Math.round(fs.statSync(templateDbDst).size / 1024)} KB)`)
} finally {
  for (const suffix of ['', '-journal', '-wal', '-shm']) {
    fs.rmSync(tmpDbAbs + suffix, { force: true })
  }
}

// ---------- 4. Embedded Node runtime ----------
const runtimeDir = path.join(STAGE, 'runtime')
fs.mkdirSync(runtimeDir, { recursive: true })
const nodeBinaryName = TARGET_PLATFORM === 'win32' ? 'node.exe' : 'node'
const nodeBinaryDst = path.join(runtimeDir, nodeBinaryName)
fs.copyFileSync(fs.realpathSync(process.execPath), nodeBinaryDst)
if (TARGET_PLATFORM !== 'win32') fs.chmodSync(nodeBinaryDst, 0o755)

// ---------- 5. Launcher & startup scripts ----------
// Embedded verbatim in launcher.mjs. Only built-ins and the packaged Prisma files are available there.
async function upgradePortableDatabase(appDir, dbPath) {
  const { DatabaseSync, backup } = await import('node:sqlite')
  const { createHash, randomUUID } = await import('node:crypto')
  const template = new DatabaseSync(path.join(appDir, 'prisma-template/koi.db'), { readOnly: true })
  const db = new DatabaseSync(dbPath)
  let backupPath
  let phase = '检查迁移记录'

  async function snapshot() {
    // The writer lock excludes concurrent changes. A separate reader includes committed WAL pages.
    const destination = dbPath + '.before-upgrade-' + randomUUID() + '.db'
    const partial = destination + '.partial'
    const reader = new DatabaseSync(dbPath, { readOnly: true })
    try {
      fs.writeFileSync(partial, '', { flag: 'wx', mode: 0o600 })
      try {
        await backup(reader, partial)
        fs.renameSync(partial, destination)
      } catch (error) {
        fs.rmSync(partial, { force: true })
        throw error
      }
      backupPath = destination
      console.log('[upgrade] 升级前数据库备份：' + backupPath)
    } finally {
      reader.close()
    }
  }

  function checkSchema() {
    const objects = "SELECT type, name, sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT GLOB 'sqlite_*'"
    const actual = new Map(db.prepare(objects).all().map(row => [row.name, row.sql.replaceAll('\r\n', '\n')]))
    for (const row of template.prepare(objects).all()) {
      if (actual.get(row.name) !== row.sql.replaceAll('\r\n', '\n')) {
        throw new Error('数据库结构与模板不一致：' + row.type + ' ' + row.name)
      }
    }
  }

  try {
    // Table rebuilds require foreign_keys=OFF before BEGIN. Validate all references before COMMIT.
    db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE')
    const history = 'SELECT migration_name, checksum, finished_at FROM _prisma_migrations WHERE rolled_back_at IS NULL ORDER BY migration_name'
    const target = template.prepare(history).all()
    const applied = db.prepare(history).all()
    if (!target.length || !applied.length) throw new Error('缺少有效的 Prisma 迁移记录')
    if (applied.length > target.length) throw new Error('数据库版本高于便携包，请使用更新的版本')
    const pending = []
    for (const [index, migration] of target.entries()) {
      const name = migration.migration_name
      const sql = fs.readFileSync(path.join(appDir, 'prisma/migrations', name, 'migration.sql'), 'utf8')
      const lf = sql.replaceAll('\r\n', '\n')
      const hashes = [lf, lf.replaceAll('\n', '\r\n')].map(text => createHash('sha256').update(text).digest('hex'))
      if (!migration.finished_at || !hashes.includes(migration.checksum)) throw new Error('迁移文件校验失败：' + name)
      if (index >= applied.length) {
        pending.push({ name, sql, checksum: migration.checksum })
        continue
      }
      const row = applied[index]
      if (!row.finished_at || row.migration_name !== name || !hashes.includes(row.checksum)) {
        throw new Error('迁移记录缺失、未完成或已修改：' + name)
      }
    }

    if (pending.length) {
      phase = '备份数据库'
      await snapshot()
      const record = db.prepare(`INSERT INTO _prisma_migrations
        (id, checksum, migration_name, started_at, finished_at, applied_steps_count)
        VALUES (?, ?, ?, ?, ?, 1)`)
      for (const { name, sql, checksum } of pending) {
        phase = name
        const started = Date.now()
        db.exec(sql)
        record.run(randomUUID(), checksum, name, started, Date.now())
      }
      phase = '校验升级结果'
      if (db.prepare('PRAGMA foreign_key_check').get()) throw new Error('外键校验失败')
      if (db.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new Error('SQLite 完整性校验失败')
    }
    checkSchema()
    db.exec('COMMIT')
    if (pending.length) console.log('[upgrade] 已完成 ' + pending.length + ' 项数据库迁移')
  } catch (error) {
    if (db.isTransaction) {
      if (!backupPath && phase === '检查迁移记录') {
        await snapshot().catch(err => console.error('[upgrade] 无法备份：' + err.message))
      }
      db.exec('ROLLBACK')
    }
    throw new Error(phase + '失败：' + error.message + (backupPath ? '。可恢复备份：' + backupPath : '。未完成备份，请保留原库'))
  } finally {
    db.close()
    template.close()
  }
}

const launcherMjs = `import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const APP_DIR = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(APP_DIR, '..')
process.chdir(APP_DIR)

const DATA_DIR = process.env.KOI_DATA_DIR ? path.resolve(process.env.KOI_DATA_DIR) : path.join(ROOT_DIR, 'data')
fs.mkdirSync(DATA_DIR, { recursive: true })

const CONFIG_PATH = path.join(DATA_DIR, 'config.json')
let saved = {}
try {
  saved = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
} catch {
  saved = {}
}

const secret = process.env.MAIL_SECRET || saved.mailSecret || randomBytes(32).toString('hex')

function isPortFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer()
    srv.once('error', () => resolve(false))
    srv.listen(port, '0.0.0.0', () => {
      srv.close(() => resolve(true))
    })
  })
}

async function pickPort() {
  if (process.env.PORT) {
    const p = Number(process.env.PORT)
    if (await isPortFree(p)) return p
    throw new Error(\`指定端口 \${p} 已被占用\`)
  }
  const preferred = Number(saved.port) || 3000
  for (let p = preferred; p < preferred + 30; p++) {
    if (await isPortFree(p)) return p
  }
  throw new Error('3000~3029 端口均被占用，请关闭其他占用端口的程序后重试')
}

function collectLanIps() {
  const list = []
  const nets = os.networkInterfaces()
  for (const [name, addrs] of Object.entries(nets)) {
    for (const a of addrs || []) {
      const fam = a.family
      if ((fam !== 4 && fam !== 'IPv4') || a.internal || !a.address) continue
      if (a.address.startsWith('169.254.')) continue
      let score = 0
      if (a.address.startsWith('192.168.')) score += 30
      else if (a.address.startsWith('10.')) score += 20
      else if (/^172\\.(1[6-9]|2\\d|3[01])\\./.test(a.address)) score += 10
      if (/vethernet|hyper-v|wsl|vmware|virtualbox|docker|vpn|tun|tap|tailscale|zerotier|loopback/i.test(name)) {
        score -= 50
      }
      list.push({ ip: a.address, score, name })
    }
  }
  list.sort((a, b) => b.score - a.score)
  return list
}

const port = await pickPort()
const candidates = collectLanIps()
const overrideIp = process.env.KOI_LAN_IP || saved.lanIp || ''
const lanIp = overrideIp || candidates[0]?.ip || '127.0.0.1'
const LOCAL_URL = \`http://127.0.0.1:\${port}\`
const LAN_URL = \`http://\${lanIp}:\${port}\`

const dbPath = path.join(DATA_DIR, 'koi.db')
${upgradePortableDatabase.toString()}
try {
  if (!fs.existsSync(dbPath)) {
    fs.copyFileSync(path.join(APP_DIR, 'prisma-template', 'koi.db'), dbPath, fs.constants.COPYFILE_EXCL)
    console.log('[init] 已初始化数据库文件')
  }
  await upgradePortableDatabase(APP_DIR, dbPath)
} catch (error) {
  console.error('[upgrade] 数据库检查或升级失败，未启动服务：' + error.message)
  console.error('[upgrade] 请停止其他实例，保留整个数据目录并检查磁盘空间和版本。恢复步骤见 README-使用说明.txt。')
  process.exit(1)
}

const attachmentsDir = path.join(DATA_DIR, 'attachments')
fs.mkdirSync(attachmentsDir, { recursive: true })

fs.writeFileSync(
  CONFIG_PATH,
  JSON.stringify({ mailSecret: secret, port, ...(saved.lanIp ? { lanIp: saved.lanIp } : {}) }, null, 2),
  { mode: 0o600 },
)

process.env.NODE_ENV = 'production'
process.env.KOI_PORTABLE = '1'
process.env.HOST = '0.0.0.0'
process.env.PORT = String(port)
process.env.DATABASE_URL = 'file:' + dbPath.replace(/\\\\/g, '/')
process.env.ATTACHMENT_STORAGE_DIR = attachmentsDir
process.env.WEB_DIST_DIR = path.join(APP_DIR, 'apps', 'web', 'dist')
process.env.MAIL_SECRET = secret
process.env.APP_BASE_URL = LAN_URL
process.env.CORS_ALLOWED_ORIGINS = [
  \`http://localhost:\${port}\`,
  LOCAL_URL,
  LAN_URL,
].join(',')

console.log('')
console.log('======================================================')
console.log('  Koi Mail 已启动（绿色免安装版）')
console.log('======================================================')
console.log(\`  电脑本机访问：  \${LOCAL_URL}（请在本机完成首次初始化）\`)
console.log(\`  局域网访问地址：\${LAN_URL}   <-- 手机/其他电脑用这个\`)
console.log('  提示：手机和电脑需连接同一个 Wi-Fi')
if (process.platform === 'win32') {
  console.log('  首次启动若弹出 Windows 防火墙提示，请勾选「专用网络」并允许！')
} else if (process.platform === 'darwin') {
  console.log('  若 macOS 弹出「是否允许接受传入网络连接」，请点允许（手机才能访问）。')
}
if (candidates.length > 1) {
  console.log('  可选本机网卡 IP：' + candidates.map((c) => c.ip).join(', '))
  console.log('  （若上方地址打不开，可在 data/config.json 里加 "lanIp": "192.168.x.x" 指定）')
}
console.log('  关闭本窗口即可停止服务（数据保存在 data 文件夹内）。')
console.log('======================================================')
console.log('')

async function waitForReadyAndOpenBrowser() {
  const deadline = Date.now() + 45000
  while (Date.now() < deadline) {
    try {
      const res = await fetch(LOCAL_URL + '/')
      if (res.status < 500) {
        if (process.env.KOI_NO_OPEN === '1') return
        try {
          const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'KOI_SETUP_TOKEN'))
          const options = { detached: true, stdio: 'ignore', env }
          if (process.platform === 'win32') {
            spawn('cmd.exe', ['/c', 'start', '""', LOCAL_URL], options).unref()
          } else if (process.platform === 'darwin') {
            spawn('open', [LOCAL_URL], options).unref()
          } else {
            spawn('xdg-open', [LOCAL_URL], options).unref()
          }
        } catch {
          // manual URL open is enough
        }
        return
      }
    } catch {
      // server not ready yet
    }
    await new Promise((r) => setTimeout(r, 800))
  }
  console.warn('[warn] 等待服务就绪超时，如浏览器未自动打开请手动访问上方地址')
}

void waitForReadyAndOpenBrowser()
await import('./dist/api/apps/api/src/index.js')
`
fs.writeFileSync(path.join(APP, 'launcher.mjs'), launcherMjs, 'utf8')

if (TARGET_PLATFORM === 'win32') {
  const bat = '@echo off\r\nchcp 65001 >nul\r\ncd /d "%~dp0app"\r\ntitle Koi Mail Server (Close window to stop)\r\n"%~dp0runtime\\node.exe" launcher.mjs\r\necho.\r\necho Koi Mail stopped.\r\npause\r\n'
  fs.writeFileSync(path.join(STAGE, 'Start-KoiMail.bat'), bat, 'ascii')
} else {
  // Works on macOS (.command) and Linux (.command); set exec bit.
  const cmd = [
    '#!/bin/bash',
    'cd "$(dirname "$0")" || exit 1',
    'ROOT_DIR="$(pwd)"',
    'chmod +x "$ROOT_DIR/runtime/node" 2>/dev/null || true',
    'if [ "$(uname)" = "Darwin" ]; then',
    '  xattr -dr com.apple.quarantine "$ROOT_DIR" 2>/dev/null || true',
    'fi',
    '"$ROOT_DIR/runtime/node" "$ROOT_DIR/app/launcher.mjs"',
    'EXIT_CODE=$?',
    'echo ""',
    'echo "Koi Mail 已退出（退出码 $EXIT_CODE），按回车关闭此窗口。"',
    'read -r _',
    '',
  ].join('\n')
  const launcherName = TARGET_PLATFORM === 'darwin' ? 'Start-KoiMail.command' : 'Start-KoiMail.command'
  fs.writeFileSync(path.join(STAGE, launcherName), cmd, { encoding: 'utf8', mode: 0o755 })
  fs.chmodSync(path.join(STAGE, launcherName), 0o755)
}

const readme = `Koi Mail 绿色免安装版（${platformLabel} ${TARGET_ARCH}）使用说明
=====================================================

快速开始
--------
1. 解压整个 KoiMail 文件夹到普通位置（Windows 建议桌面或 D 盘，不要放 C:\\Program Files；macOS 建议桌面或「文稿」，首次解压后如提示权限可把整个文件夹拷到「应用程序」外的普通目录）。
2. 启动方式：
${
  TARGET_PLATFORM === 'win32'
    ? '   双击 Start-KoiMail.bat。\n   首次若弹出 Windows 防火墙提示，请勾选「专用网络」再点「允许访问」（否则手机连不上）。'
    : TARGET_PLATFORM === 'darwin'
      ? '   双击 Start-KoiMail.command。\n   首次若提示「无法验证开发者」，请在访达中右键该文件 → 选择「打开」，再在弹窗里点「打开」。\n   若系统仍阻止运行，可打开「终端」，输入 cd 后把 KoiMail 文件夹拖进终端窗口，回车后执行：xattr -dr com.apple.quarantine .'
      : '   在终端进入 KoiMail 目录执行 ./Start-KoiMail.command。'
}
3. 稍等几秒会自动打开本机地址（如 http://127.0.0.1:3000）。若没有自动打开，请在本机浏览器输入窗口里显示的「电脑本机访问」地址。
4. 首次使用时，在这台电脑的 /setup 页面填写管理员邮箱、登录密码和初始化凭证。请使用「电脑本机访问」地址，勿通过局域网明文 HTTP 提交。
5. 创建管理员后，在「设置 → 邮箱账号」添加邮箱（QQ/163 等需要填「授权码」，不是登录密码）。

初始化凭证的获取与清理
----------------------
- 本机交互终端会在未配置外部凭证且尚未初始化时生成 32 字节随机凭证，显示在启动窗口。若丢失或泄露，关闭服务再启动即可换新。成功后临时凭证失效，请清除终端历史输出和剪贴板。
- 通过 SSH 或非交互方式启动时，需先用密码管理器生成独立的 32 字节随机数（64 位十六进制），通过启动环境变量 KOI_SETUP_TOKEN 注入。设置后从密码管理器取值，窗口不会显示凭证。无可用凭证时无法初始化。
- 外部凭证在初始化前需轮换时，停服后替换环境变量并重新启动。成功后移除该变量，重启服务，删除临时记录并清空剪贴板。勿复用登录密码或 MAIL_SECRET，勿将凭证写入网址、启动脚本、日志或 data/config.json。
- 已有管理员的旧库直接登录，启动时自动补写完成标记。每个数据库只能初始化一次，并发提交仅一个能成功。重启、换凭证或删除管理员都不能重新初始化。

手机 / 平板访问
--------------
手机连上和电脑同一个 Wi-Fi，浏览器输入启动窗口里显示的「局域网访问地址」（如 http://192.168.1.50:3000）。
浏览器菜单选择「添加到主屏幕」，之后可像 App 一样打开。

数据、备份与卸载
----------------
- 所有数据（数据库、附件、加密密钥配置）都在解压目录的 data 文件夹里。
- 备份：停止服务后复制整个 data 文件夹即可。
- 升级：先停止旧版并备份整个 data，再将该目录复制到新版目录。启动器会在迁移前保存含已提交 WAL 数据的 koi.db.before-upgrade-*.db，需预留足够磁盘空间。
- 升级失败时服务不会启动。请先保留整个目录，排查窗口中的错误。若需恢复，停止所有实例，在 data 副本中移走 koi.db 及其 -wal、-shm、-journal 文件，将窗口提示的成功备份复制为 koi.db，保留对应的 config.json 和 attachments，再用原版本启动。
- 卸载：关闭运行窗口后删除整个解压文件夹即可，不会在系统目录留下服务。
- 注意：MAIL_SECRET 保存在 data/config.json，丢失后已加密的邮箱密码无法恢复，请随 data 一起备份。

端口与局域网 IP
---------------
- 默认从 3000 开始自动挑选空闲端口（3000~3029），以窗口实际显示的端口号为准。
- 如果电脑有多个网卡 IP 导致默认地址手机打不开，编辑 data/config.json，加上一行 "lanIp": "正确的IP"，保存后重新双击启动器。
`

fs.writeFileSync(path.join(STAGE, 'README-使用说明.txt'), '﻿' + readme, 'utf8')

// ---------- 6. Verify portable upgrades ----------
// Exercise the staged runtime and launcher before publishing the archive. All
// fixtures live beside KoiMail/ so they cannot end up in the portable package.
async function verifyPortableUpgrade(tmp, appDir, runtimeNode) {
  const { DatabaseSync } = await import('node:sqlite')
  const dataDir = path.join(tmp, 'fresh')
  const setupToken = randomBytes(32).toString('base64url')
  const listener = createServer()
  listener.listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const { port } = listener.address()
  await new Promise(resolve => listener.close(resolve))
  const baseUrl = 'http://127.0.0.1:' + port
  const env = {
    ...process.env, PORT: String(port), KOI_NO_OPEN: '1', KOI_LAN_IP: '127.0.0.1',
    KOI_SETUP_TOKEN: setupToken, MAIL_SECRET: '', NO_PROXY: '*', no_proxy: '*',
  }

  async function withLauncher(dir, check) {
    const child = spawn(runtimeNode, ['launcher.mjs'], {
      cwd: appDir, env: { ...env, KOI_DATA_DIR: dir }, stdio: ['ignore', 'ignore', 'inherit'],
    })
    await once(child, 'spawn')
    try {
      const deadline = Date.now() + 90000
      while (Date.now() < deadline) {
        if (child.exitCode !== null || child.signalCode) throw new Error('升级验证启动器提前退出')
        const health = await fetch(baseUrl + '/api/health', { signal: AbortSignal.timeout(1500) }).catch(() => null)
        if (health && health.status < 500) return await check()
        await new Promise(resolve => setTimeout(resolve, 250))
      }
      throw new Error('升级验证服务未在 90 秒内就绪')
    } finally {
      if (child.exitCode === null && !child.signalCode) {
        const exited = once(child, 'exit')
        child.kill('SIGKILL')
        await exited
      }
    }
  }

  const cookie = await withLauncher(dataDir, async () => {
    const initial = await fetch(baseUrl + '/api/setup', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-koi-action': 'true' },
      body: JSON.stringify({ setupToken, email: 'first@example.test', password: randomBytes(24).toString('hex') + 'Z!7a' }),
    })
    assert.ok(initial.ok && initial.headers.has('set-cookie'), '升级验证未能创建初始会话')
    return initial.headers.get('set-cookie').split(';')[0]
  })
  const cfg = JSON.parse(fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8'))
  const migrationDir = path.join(appDir, 'prisma/migrations')
  const versions = fs.readdirSync(migrationDir).filter(name => /^\d+_/.test(name)).sort()
  const orbit = versions.indexOf('20261217000000_orbit_connect')
  assert.ok(orbit > 0 && versions.length > orbit + 1)
  const token = 'koi_connect_' + randomBytes(32).toString('base64url')

  function createOldData(count) {
    const dir = fs.mkdtempSync(path.join(tmp, 'old-'))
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
    let bearer = token
    const changes = () => request('/api/connect/v1/changes', {
      headers: { authorization: 'Bearer ' + bearer },
    })
    const sync = await withLauncher(dir, async () => {
      assert.equal((await request('/api/emails/mail')).email.subject, '升级前邮件')
      assert.equal(await request('/api/attachments/file'), 'hello')
      if (count === orbit) {
        const key = await request('/api/connect/keys', {
          method: 'POST',
          headers: { cookie, 'content-type': 'application/json', 'x-koi-action': 'true' },
          body: JSON.stringify({ label: '升级后授权' }),
        })
        bearer = key.token
      }
      return changes()
    })
    assert.deepEqual(sync.permissions, ['todos:read'])
    assert.deepEqual(sync.changes.map(item => [item.data.title, item.data.sourceUrl]), [['历史待办', '/?emailId=mail']])
    assert.deepEqual((await withLauncher(dir, changes)).changes, sync.changes)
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
}

const upgradeFixtures = fs.mkdtempSync(path.join(BUILD_DIR, 'upgrade-'))
try {
  await verifyPortableUpgrade(upgradeFixtures, APP, nodeBinaryDst)
} finally {
  fs.rmSync(upgradeFixtures, { recursive: true, force: true })
}

// ---------- 7. Create zip ----------
const zipPath = path.join(OUT_DIR, zipName)
if (TARGET_PLATFORM === 'darwin') {
  const r = spawnSync('ditto', ['-c', '-k', '--keepParent', STAGE, zipPath], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error('ditto 压缩失败：' + r.stderr)
} else if (TARGET_PLATFORM === 'win32') {
  const ps = `Compress-Archive -LiteralPath '${STAGE.replace(/'/g, "''")}' -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force`
  const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error('Compress-Archive 压缩失败：' + r.stderr + r.stdout)
} else {
  const r = spawnSync('zip', ['-r', '-q', '-y', zipPath, 'KoiMail'], { cwd: BUILD_DIR, encoding: 'utf8' })
  if (r.status !== 0) throw new Error('zip 压缩失败：' + r.stderr)
}

const sizeMB = (fs.statSync(zipPath).size / 1024 / 1024).toFixed(1)
log(`created ${zipPath} (${sizeMB} MB)`)
fs.rmSync(BUILD_DIR, { recursive: true, force: true })

// GitHub Actions output
if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(
    process.env.GITHUB_OUTPUT,
    `zip=${zipPath}\nslug=${slug}\n`,
    'utf8',
  )
}
console.log(`ZIP_PATH=${zipPath}`)
