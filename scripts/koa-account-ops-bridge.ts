import { getSyncLogs, listFolders, testAccountConnection, testSmtpConnection } from '../server/utils/real-mail'

const [, , operation, accountId] = process.argv

try {
  if (!operation || !accountId) {
    console.error('Operation and account id are required')
    process.exit(2)
  }

  if (operation === 'test') {
    console.log(JSON.stringify(await testAccountConnection(accountId)))
  } else if (operation === 'smtp-test') {
    console.log(JSON.stringify(await testSmtpConnection(accountId)))
  } else if (operation === 'folders') {
    console.log(JSON.stringify(await listFolders(accountId)))
  } else if (operation === 'logs') {
    console.log(JSON.stringify(await getSyncLogs(accountId)))
  } else {
    console.error(`Unsupported operation: ${operation}`)
    process.exit(2)
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
