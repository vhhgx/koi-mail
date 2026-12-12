import { startDatabaseMaintenance, stopDatabaseMaintenance } from '../../../../server/utils/database-maintenance.js'
import { startMailScheduler, stopMailScheduler } from '../../../../server/utils/mail-scheduler.js'
import { startAllIdleWatchers, stopAllIdleWatchers } from '../../../../server/utils/idle-watchers.js'
import { sendDueMessages } from './scheduled-send.js'
import { retryDueJobs } from './retry.js'

function schedule(name: string, interval: number, task: () => Promise<void>) {
  let running = false
  return setInterval(async () => {
    if (running) return
    running = true
    try {
      await task()
    } catch (error) {
      console.error(`[${name}] scheduled run failed`, error)
    } finally {
      running = false
    }
  }, interval)
}

let stopJobs: (() => Promise<void>) | undefined

export function startBackgroundJobs() {
  if (stopJobs) return stopJobs
  startDatabaseMaintenance()
  startMailScheduler()
  if (process.env.DISABLE_MAIL_IDLE_WATCHERS !== 'true') {
    startAllIdleWatchers().catch((error) => {
      console.error('[mail-sync] idle watcher startup failed', error)
    })
  }
  const sendTimer = schedule('scheduled-send', 30_000, sendDueMessages)
  const retryTimer = schedule('retry', 60_000, retryDueJobs)
  retryTimer.unref?.()

  stopJobs = async () => {
    clearInterval(sendTimer)
    clearInterval(retryTimer)
    stopMailScheduler()
    stopDatabaseMaintenance()
    await stopAllIdleWatchers()
  }
  return stopJobs
}
