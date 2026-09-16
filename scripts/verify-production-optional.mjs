import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function assertIncludes(source, expected, label = expected) {
  assert(source.includes(expected), `missing ${label}: ${expected}`)
}

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const readme = readFileSync('README.md', 'utf8')
const deployment = readFileSync('docs/BACKUP_AND_DEPLOYMENT.md', 'utf8')
const readiness = readFileSync('docs/0707-运行态部署与AgentCLI发布收敛清单.md', 'utf8')
const realMailVerifier = readFileSync('scripts/verify-real-mail.mjs', 'utf8')

assert(pkg.scripts['verify:production-optional'] === 'node scripts/verify-production-optional.mjs', 'root verify:production-optional script is missing')
assert(pkg.scripts['verify:real-mail'] === 'node scripts/verify-real-mail.mjs', 'root verify:real-mail script is missing')
assertIncludes(realMailVerifier, 'LOGIN_EMAIL', 'verify-real-mail login email support')
assertIncludes(realMailVerifier, 'LOGIN_PASSWORD', 'verify-real-mail login password support')
assertIncludes(realMailVerifier, 'LUMINA_SESSION_COOKIE', 'verify-real-mail session cookie support')
assertIncludes(realMailVerifier, 'x-lumina-action', 'verify-real-mail mutating action header')

for (const source of [readme, deployment, readiness]) {
  assertIncludes(source, 'verify:production-optional', 'production optional verification docs')
  assertIncludes(source, 'verify:real-mail', 'real mail verification docs')
}

const shouldRun = process.env.RUN_PRODUCTION_OPTIONAL === '1'
const baseUrl = (process.env.VERIFY_PRODUCTION_URL || process.env.BASE_URL || process.env.APP_BASE_URL || '').replace(/\/$/, '')

if (!shouldRun) {
  console.log('production optional verification skipped. Set RUN_PRODUCTION_OPTIONAL=1 and VERIFY_PRODUCTION_URL/BASE_URL/APP_BASE_URL to run against a deployed service.')
  process.exit(0)
}

assert(baseUrl, 'RUN_PRODUCTION_OPTIONAL=1 requires VERIFY_PRODUCTION_URL, BASE_URL, or APP_BASE_URL')
if (!process.env.VERIFY_ALLOW_LOCAL && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/.test(baseUrl)) {
  throw new Error('Refusing to treat a local URL as production. Set VERIFY_ALLOW_LOCAL=1 for local dry-runs.')
}

const health = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(5000) })
assert(health.ok, `production health check failed: HTTP ${health.status}`)
const healthPayload = await health.json().catch(() => null)
assert(healthPayload?.ok === true && healthPayload?.service === 'lumina-mail-api', `unexpected health payload: ${JSON.stringify(healthPayload)}`)
console.log(`ok - production health: ${baseUrl}`)

if (process.env.RUN_REAL_MAIL === '1') {
  const result = spawnSync('npm', ['run', 'verify:real-mail'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      BASE_URL: baseUrl,
    },
    stdio: 'inherit',
  })
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
} else {
  console.log('real mail verification skipped. Set RUN_REAL_MAIL=1 plus LOGIN_EMAIL/LOGIN_PASSWORD or LUMINA_SESSION_COOKIE to run verify:real-mail.')
}

console.log('production optional verification ok')
