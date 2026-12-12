import { TSX_CLI_PATH, execFileAsync } from './execution.js'
import { createHttpError } from '../shared/errors.js'

export async function runRulesBridge(userId: string) {
  const { stdout } = await execFileAsync(
    process.execPath,
    [TSX_CLI_PATH, 'scripts/koa-run-rules-bridge.ts', userId],
    {
      cwd: process.cwd(),
      env: process.env,
      maxBuffer: 1024 * 1024 * 20,
      timeout: 1000 * 60 * 10,
    },
  )

  const output = stdout.trim().split('\n').at(-1)
  if (!output) {
    throw createHttpError(500, '规则运行没有返回结果', 'RULE_RUN_EMPTY_RESULT')
  }

  return JSON.parse(output) as unknown
}
