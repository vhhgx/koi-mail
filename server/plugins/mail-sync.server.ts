import { startAllIdleWatchers } from '../utils/idle-watchers'
import { startMailScheduler } from '../utils/mail-scheduler'

export default defineNitroPlugin(() => {
  if (process.env.DISABLE_MAIL_IDLE_WATCHERS !== 'true') {
    startAllIdleWatchers().catch((error) => {
      console.error('[mail-sync] idle watcher startup failed', error)
    })
  }

  startMailScheduler()
})
