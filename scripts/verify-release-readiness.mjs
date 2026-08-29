import { spawnSync } from 'node:child_process'

const steps = [
  ['build', ['run', 'build']],
  ['typecheck', ['run', 'typecheck']],
  ['dependency security audit', ['audit']],
  ['route code splitting', ['run', 'verify:route-code-splitting']],
  ['production static', ['run', 'verify:production-static']],
  ['browser operational flow', ['run', 'verify:browser-operational']],
  ['sync policy and production runtime', ['run', 'verify:sync-policy-runtime']],
  ['agent safety runtime', ['run', 'verify:agent-mcp-mail-runtime']],
  ['agent final acceptance', ['run', 'verify:phase5-agent-final']],
  ['attachment admin acceptance', ['run', 'verify:phase6-attachment-admin']],
  ['operational readiness', ['run', 'verify:operational-readiness']],
  ['completion audit', ['run', 'verify:completion-audit']],
  ['project audit', ['run', 'verify:project-audit']],
  ['agent cli package', ['run', 'verify:agent-cli-package']],
]

for (const [label, args] of steps) {
  console.log(`\n==> ${label}`)
  const result = spawnSync('npm', args, {
    cwd: process.cwd(),
    env: process.env,
    stdio: 'inherit',
  })
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

console.log('\nrelease readiness verification ok')
