import { hasDueRetryJobs } from '../../../../server/utils/retry-queue.js'
import { runRetryBridge } from '../bridges/retry.js'

export async function retryDueJobs() {
  if (await hasDueRetryJobs()) {
    await runRetryBridge('run-due', { limit: 10 })
  }
}
