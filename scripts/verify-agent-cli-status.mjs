import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}

const dir = mkdtempSync(join(tmpdir(), 'koi-agent-status-'))
const configPath = join(dir, 'config.json')

try {
  execFileSync('npm', ['run', 'build:agent-cli'], { stdio: 'inherit' })
  const output = execFileSync('node', ['packages/agent-cli/dist/index.js', 'status'], {
    env: {
      ...process.env,
      KOI_AGENT_CONFIG: configPath,
      KOI_MAIL_URL: 'http://127.0.0.1:3999',
      KOI_AGENT_TOKEN: '',
      AGENT_API_KEY: '',
      MCP_AGENT_TOKEN: '',
    },
    encoding: 'utf8',
  })

  assertIncludes(output, `配置文件：${configPath}`, 'config path output')
  assertIncludes(output, 'Koi URL：http://127.0.0.1:3999', 'base url output')
  assertIncludes(output, 'Token：未配置', 'missing token status')
  assertIncludes(output, 'koi-agent login --url <Koi Mail 地址>', 'login next step')
  console.log('agent cli status verification ok')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
