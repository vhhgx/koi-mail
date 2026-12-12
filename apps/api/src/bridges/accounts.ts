import { TSX_CLI_PATH, execFileAsync } from './execution.js'
import { createHttpError } from '../shared/errors.js'

export async function runAccountOpsBridge(operation: string, accountId: string) {
  const { stdout } = await execFileAsync(
    process.execPath,
    [TSX_CLI_PATH, 'scripts/koa-account-ops-bridge.ts', operation, accountId],
    {
      cwd: process.cwd(),
      env: process.env,
      maxBuffer: 1024 * 1024 * 20,
      timeout: 1000 * 60 * 5,
    },
  )

  const output = stdout.trim().split('\n').at(-1)
  if (!output) {
    throw createHttpError(500, '账号操作没有返回结果', 'ACCOUNT_OP_EMPTY_RESULT')
  }

  return JSON.parse(output) as unknown
}
