import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

const dir = mkdtempSync(join(tmpdir(), 'lumina-agent-mcp-'))
const configPath = join(dir, 'config.json')

try {
  execFileSync('npm', ['run', 'build:agent-cli'], { stdio: 'inherit' })
  writeFileSync(configPath, JSON.stringify({
    baseUrl: 'https://mail.example.test',
    mcpServer: {
      command: 'lumina-agent',
      args: ['mcp'],
    },
  }, null, 2))

  const output = execFileSync('node', [
    'packages/agent-cli/dist/index.js',
    'mcp-config',
    '--format',
    'codex',
    '--server-name',
    'lumina-mail-test',
  ], {
    env: {
      ...process.env,
      LUMINA_AGENT_CONFIG: configPath,
      LUMINA_AGENT_TOKEN: '',
      AGENT_API_KEY: '',
      MCP_AGENT_TOKEN: '',
    },
    encoding: 'utf8',
  })

  const parsed = JSON.parse(output)
  const server = parsed.mcp_servers?.['lumina-mail-test']
  assert(server, 'codex mcp server entry is missing')
  assert(server.command === 'lumina-agent', 'mcp command should be lumina-agent')
  assert(Array.isArray(server.args) && server.args[0] === 'mcp', 'mcp args should start with mcp')
  assert(server.env.LUMINA_AGENT_CONFIG === configPath, 'mcp config path env is wrong')
  assert(server.env.LUMINA_MAIL_URL === 'https://mail.example.test', 'mcp base url env is wrong')
  console.log('agent cli mcp config verification ok')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
