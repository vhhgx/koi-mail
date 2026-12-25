import type { retrySentMessage, sendMail } from '../../../../server/utils/real-mail.js'
import { runBridgeWithJsonInput } from './execution.js'

export async function runSendBridge(payload: unknown) {
  return await runBridgeWithJsonInput('scripts/koa-send-mail-bridge.ts', payload) as Awaited<ReturnType<typeof sendMail>>
}

export async function runRetrySentBridge(id: string, scheduled = false) {
  return await runBridgeWithJsonInput('scripts/koa-retry-sent-bridge.ts', { id, scheduled }) as Awaited<ReturnType<typeof retrySentMessage>>
}
