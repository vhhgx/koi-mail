import { TSX_CLI_PATH, execFileAsync } from './execution.js'
import { createHttpError } from '../shared/errors.js'

export async function runSyncBridge(args: string[]) {
  const { stdout } = await execFileAsync(
    process.execPath,
    [TSX_CLI_PATH, 'scripts/koa-mail-sync-bridge.ts', ...args],
    {
      cwd: process.cwd(),
      env: process.env,
      maxBuffer: 1024 * 1024 * 20,
      timeout: 1000 * 60 * 15,
    },
  )

  const output = stdout.trim().split('\n').at(-1)
  if (!output) {
    throw createHttpError(500, '同步没有返回结果', 'SYNC_EMPTY_RESULT')
  }

  return JSON.parse(output) as unknown
}
