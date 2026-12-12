import { createHttpError } from '../shared/errors.js'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'

export const execFileAsync = promisify(execFile)

export const TSX_CLI_PATH = 'node_modules/tsx/dist/cli.mjs'

export async function runBridgeWithJsonInput(scriptPath: string, payload: unknown) {
  const child = spawn(process.execPath, [TSX_CLI_PATH, scriptPath], {
    cwd: process.cwd(),
    env: process.env,
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  const maxBytes = 1024 * 1024 * 20
  const chunks: Buffer[] = []
  const errorChunks: Buffer[] = []
  let stdoutBytes = 0
  let stderrBytes = 0

  child.stdout.on('data', (chunk) => {
    const buf = Buffer.from(chunk)
    stdoutBytes += buf.length
    if (stdoutBytes <= maxBytes) chunks.push(buf)
  })
  child.stderr.on('data', (chunk) => {
    const buf = Buffer.from(chunk)
    stderrBytes += buf.length
    if (stderrBytes <= maxBytes) errorChunks.push(buf)
  })
  child.stdin.on('error', () => undefined)
  child.stdin.end(JSON.stringify(payload))

  const timeoutMs = 1000 * 60 * 5
  const exitCode = await new Promise<number | null>((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill('SIGTERM')
      reject(createHttpError(504, '后台任务执行超时', 'BRIDGE_TIMEOUT'))
    }, timeoutMs)
    timer.unref?.()
    child.on('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve(code)
    })
  })

  const stdout = Buffer.concat(chunks).toString('utf8').trim()
  const stderr = Buffer.concat(errorChunks).toString('utf8').trim()

  if (exitCode !== 0) {
    const bridgeError = parseBridgeError(stderr)
    if (bridgeError) {
      throw createHttpError(bridgeError.status, bridgeError.message, bridgeError.code, bridgeError.details)
    }
    throw createHttpError(500, stderr || 'Bridge command failed', 'BRIDGE_FAILED')
  }

  const output = stdout.split('\n').at(-1)
  if (!output) {
    throw createHttpError(500, 'Bridge 没有返回结果', 'BRIDGE_EMPTY_RESULT')
  }

  return JSON.parse(output) as unknown
}

function parseBridgeError(stderr: string) {
  const line = stderr.split('\n').at(-1)
  if (!line) return null

  try {
    const parsed = JSON.parse(line) as {
      koiBridgeError?: boolean
      status?: unknown
      code?: unknown
      message?: unknown
      details?: unknown
    }
    if (parsed.koiBridgeError !== true || typeof parsed.message !== 'string') return null
    return {
      status: typeof parsed.status === 'number' && parsed.status >= 400 && parsed.status < 600 ? parsed.status : 500,
      code: typeof parsed.code === 'string' && parsed.code ? parsed.code : 'BRIDGE_FAILED',
      message: parsed.message,
      details: parsed.details,
    }
  } catch {
    return null
  }
}
