import { runBridgeWithJsonInput } from './execution.js'

export async function runSendBridge(payload: unknown) {
  return await runBridgeWithJsonInput('scripts/koa-send-mail-bridge.ts', payload)
}

export async function runRetrySentBridge(id: string, scheduled = false) {
  return await runBridgeWithJsonInput('scripts/koa-retry-sent-bridge.ts', { id, scheduled })
}
