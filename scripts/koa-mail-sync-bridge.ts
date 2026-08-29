import { syncAccount, syncAllAccounts, syncConfiguredAccount } from '../server/utils/real-mail'

const [, , command, accountId, folder] = process.argv

try {
  if (command === 'all') {
    console.log(JSON.stringify(await syncAllAccounts('manual')))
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
