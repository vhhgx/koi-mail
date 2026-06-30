import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { stdin, stdout, stderr, env, cwd, exit } from 'node:process'
import { readLuminaAgentConfig, resolveAgentToken, resolveBaseUrl } from './lumina-agent-config'

type JsonRpcRequest = {
  jsonrpc?: string
  id?: string | number | null
  method?: string
  params?: Record<string, unknown>
}

loadDotenv()

const config = readLuminaAgentConfig()
const token = resolveAgentToken(config)
if (!token) {
  stderr.write('[mcp-stdio] 缺少 Agent token，请先执行 lumina-agent login，或设置 LUMINA_AGENT_TOKEN、AGENT_API_KEY、MCP_AGENT_TOKEN。\n')
  exit(1)
}

const baseUrl = resolveBaseUrl(config)
const endpoint = `${baseUrl}/api/mcp`

stderr.write(`[mcp-stdio] Lumina Mail MCP stdio server started. HTTP endpoint: ${endpoint}\n`)

let buffer = ''
let pending = Promise.resolve()
stdin.setEncoding('utf8')
stdin.resume()

stdin.on('data', (chunk) => {
  buffer += chunk
  const lines = buffer.split(/\r?\n/)
  buffer = lines.pop() ?? ''

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    pending = pending.then(() => handleLine(trimmed))
  }
})

stdin.on('end', async () => {
  if (buffer.trim()) {
    pending = pending.then(() => handleLine(buffer.trim()))
  }
  await pending
  await shutdown(0)
})

process.on('SIGINT', () => {
  void shutdown(0)
})

process.on('SIGTERM', () => {
  void shutdown(0)
})

async function handleLine(line: string) {
  let request: JsonRpcRequest | null = null
  try {
    request = JSON.parse(line) as JsonRpcRequest
    const response = await forwardJsonRpc(request)
    stdout.write(`${JSON.stringify(response)}\n`)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON-RPC request'
    stdout.write(`${JSON.stringify({
      jsonrpc: '2.0',
      id: request?.id ?? null,
      error: { code: -32700, message },
    })}\n`)
  }
}

async function forwardJsonRpc(request: JsonRpcRequest) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(request),
  })
  const text = await response.text()
  const parsed = text ? JSON.parse(text) : null

  if (!response.ok) {
    return {
      jsonrpc: '2.0',
      id: request.id ?? null,
      error: {
        code: -32000,
        message: parsed?.statusMessage || parsed?.message || `HTTP ${response.status}`,
        data: {
          ...(parsed?.data && typeof parsed.data === 'object' ? parsed.data : {}),
          statusCode: response.status,
        },
      },
    }
  }

  return parsed
}

async function shutdown(code: number) {
  exit(code)
}

function loadDotenv() {
  const envPath = resolve(cwd(), '.env')
  if (!existsSync(envPath)) return

  const content = readFileSync(envPath, 'utf8')
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const equalsIndex = line.indexOf('=')
    if (equalsIndex <= 0) continue

    const key = line.slice(0, equalsIndex).trim()
    const rawValue = line.slice(equalsIndex + 1).trim()
    if (env[key]) continue
    env[key] = unquoteEnvValue(rawValue)
  }
}

function unquoteEnvValue(value: string) {
  if (
    (value.startsWith('"') && value.endsWith('"'))
    || (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1)
  }
  return value
}
