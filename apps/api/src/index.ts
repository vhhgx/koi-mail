import { initializeDatabase } from '../../../server/utils/prisma.js'
import { refreshSystemSettingsCache } from '../../../server/utils/system-settings.js'
import { assertMailSecretConsistency } from '../../../server/utils/mail-secret-check.js'
import { assertRuntimeConfiguration, host, port } from './config.js'
import { createApp } from './app.js'
import { startBackgroundJobs } from './jobs/lifecycle.js'
import { backfillSetupCompletion, preparePortableSetup } from './modules/auth/setup.js'

assertRuntimeConfiguration()
await initializeDatabase()
await backfillSetupCompletion()
await refreshSystemSettingsCache()
await assertMailSecretConsistency()
if (process.env.KOI_PORTABLE === '1') await preparePortableSetup()
const app = createApp()
const stopJobs = startBackgroundJobs()

process.on('unhandledRejection', (reason) => {
  console.error('[koi-mail-api] Unhandled promise rejection:', reason)
  // 生产环境继续运行在未知状态下比退出更危险，交给进程管理器（compose restart）拉起。
  // 开发态只记录，否则 tsx watch 会话会被一次偶发拒绝打断。
  if (process.env.NODE_ENV === 'production') {
    process.exit(1)
  }
})

const httpServer = app.listen(port, host, () => {
  console.log(`Koi Mail Koa API listening on http://${host}:${port}`)
})

let shuttingDown = false
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    if (shuttingDown) return
    shuttingDown = true
    // 兜底强杀：残留的 IMAP 长连接或 keep-alive 请求会让 close() 永远不返回。
    const forceExit = setTimeout(() => process.exit(1), 10_000)
    forceExit.unref?.()
    stopJobs()
      .catch(() => undefined)
      .finally(() => {
        httpServer.close(() => process.exit(0))
      })
  })
}
