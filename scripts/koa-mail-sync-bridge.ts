import { getAuthorizedAccountIds } from '../server/utils/auth'
import { prisma } from '../server/utils/prisma'
import { refreshSystemSettingsCache } from '../server/utils/system-settings'
import { syncAccount, syncAllAccounts, syncConfiguredAccount } from '../server/utils/real-mail'

const [, , command, accountId, folder] = process.argv

try {
  await refreshSystemSettingsCache()
  if (command === 'all') {
    const actor = accountId ? await prisma.user.findUniqueOrThrow({ where: { id: accountId } }) : null
    const allowed = actor ? await getAuthorizedAccountIds(actor, 'canWrite') : undefined
    console.log(JSON.stringify(await syncAllAccounts('manual', allowed)))
  } else if (command === 'account' && accountId) {
    console.log(JSON.stringify(folder
      ? await syncAccount(accountId, 'manual', { folder })
      : await syncConfiguredAccount(accountId, 'manual')))
  } else {
    console.error('Usage: koa-mail-sync-bridge.ts all | account <accountId> [folder]')
    process.exit(2)
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
