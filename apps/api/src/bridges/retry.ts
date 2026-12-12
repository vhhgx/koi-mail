import { runBridgeWithJsonInput } from './execution.js'

export async function runRetryBridge(operation: string, payload: unknown) {
  return await runBridgeWithJsonInput('scripts/koa-retry-jobs-bridge.ts', { operation, payload })
}
