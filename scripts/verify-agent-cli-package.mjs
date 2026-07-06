import { existsSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

const rootPkg = JSON.parse(readFileSync('package.json', 'utf8'))
const pkg = JSON.parse(readFileSync('packages/agent-cli/package.json', 'utf8'))
const indexSource = readFileSync('packages/agent-cli/src/index.ts', 'utf8')
const configSource = readFileSync('packages/agent-cli/src/config.ts', 'utf8')
const mcpSource = readFileSync('packages/agent-cli/src/mcp-stdio.ts', 'utf8')

assert(rootPkg.scripts['build:agent-cli'] === 'tsc -p packages/agent-cli/tsconfig.json', 'root build:agent-cli script is missing')
assert(rootPkg.scripts['verify:agent-cli-package'] === 'node scripts/verify-agent-cli-package.mjs', 'root verify:agent-cli-package script is missing')
assert(pkg.name === '@lumina-mail/agent', 'agent CLI package name is wrong')
assert(pkg.type === 'module', 'agent CLI package must be ESM')
assert(pkg.bin?.['lumina-agent'] === 'dist/index.js', 'lumina-agent bin must point to dist/index.js')
assert(Array.isArray(pkg.files) && pkg.files.includes('dist'), 'agent CLI package must publish dist')
assert(!JSON.stringify(pkg).includes('tsx'), 'agent CLI package must not depend on tsx at runtime')
assert(indexSource.startsWith('#!/usr/bin/env node'), 'CLI source must use node shebang')
assert(indexSource.includes("await import('./mcp-stdio.js')"), 'CLI mcp command must import compiled MCP entry')
assert(configSource.includes('writeFileSync(path,'), 'CLI config writer is missing')
assert(configSource.includes('mode: 0o600'), 'CLI config file must be written with 0600 permissions')
assert(configSource.includes('secret-tool'), 'Linux keychain adapter is missing')
assert(configSource.includes('security'), 'macOS keychain adapter is missing')
assert(mcpSource.includes("const endpoint = `${baseUrl}/api/mcp`"), 'MCP stdio endpoint is missing')
assert(mcpSource.includes('authorization: `Bearer ${token}`'), 'MCP stdio bearer auth is missing')

execFileSync('npm', ['run', 'build:agent-cli'], { stdio: 'inherit' })
assert(existsSync('packages/agent-cli/dist/index.js'), 'dist/index.js was not emitted')
assert(existsSync('packages/agent-cli/dist/config.js'), 'dist/config.js was not emitted')
assert(existsSync('packages/agent-cli/dist/mcp-stdio.js'), 'dist/mcp-stdio.js was not emitted')
const builtIndex = readFileSync('packages/agent-cli/dist/index.js', 'utf8')
assert(builtIndex.startsWith('#!/usr/bin/env node'), 'compiled CLI must preserve node shebang')

const packOutput = execFileSync('npm', ['pack', '--dry-run', '--json'], {
  cwd: 'packages/agent-cli',
  encoding: 'utf8',
})
const packed = JSON.parse(packOutput)[0]
const files = packed.files.map((file) => file.path)
assert(files.includes('dist/index.js'), 'npm pack must include dist/index.js')
assert(files.includes('dist/config.js'), 'npm pack must include dist/config.js')
assert(files.includes('dist/mcp-stdio.js'), 'npm pack must include dist/mcp-stdio.js')
assert(files.includes('package.json'), 'npm pack must include package.json')
assert(!files.some((file) => file.startsWith('src/')), 'npm pack must not include src files')

console.log('agent cli package verification ok')
