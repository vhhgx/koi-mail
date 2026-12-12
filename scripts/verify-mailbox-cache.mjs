import { readFileSync } from 'node:fs'

const mailboxSource = readFileSync('apps/web/src/composables/useMailbox.ts', 'utf8')
const mailListSource = readFileSync('apps/web/src/components/mail/MailList.vue', 'utf8')
const mailDetailSource = readFileSync('apps/web/src/components/mail/MailDetail.vue', 'utf8')

assertIncludes(mailboxSource, "MAILBOX_CACHE_KEY = 'koi-mailbox-cache-v1'", 'mailbox cache key')
assertIncludes(mailboxSource, 'readStoredMailboxCache(initialMailboxState)', 'boot cache read')
assertIncludes(mailboxSource, 'default: () => ({ accounts: bootCache?.accounts ?? [] })', 'cached accounts default')
assertIncludes(mailboxSource, 'emails: bootCache?.emails ?? [], hasMore: false, nextOffset: bootCache?.emails?.length ?? 0', 'cached emails default')
assertIncludes(mailboxSource, 'default: () => ({ folders: bootCache?.folders ?? [] })', 'cached folders default')
assertIncludes(mailboxSource, 'emails: snapshot.emails.slice(0, MAILBOX_CACHE_MAX_EMAILS)', 'bounded email cache')
assertIncludes(mailboxSource, 'isRefreshingBootCache', 'boot cache refresh state')
assertIncludes(mailListSource, '&& !hasVisibleContent.value', 'list keeps content during refresh')
assertIncludes(mailListSource, 'isLoadingWithoutContent', 'list uses first-load skeleton only without content')
assertIncludes(mailDetailSource, 'props.detailPending && props.selectedEmail', 'detail keeps selected mail during body refresh')
assertNotIncludes(mailboxSource, 'bodyHtml', 'mailbox cache should not explicitly cache HTML bodies')
assertNotIncludes(mailboxSource, 'bodyText', 'mailbox cache should not explicitly cache text bodies')

console.log('mailbox cache verification ok')

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}

function assertNotIncludes(source, unexpected, label) {
  const cacheSection = source.slice(source.indexOf('function writeStoredMailboxCache'), source.indexOf('export function clearMailboxClientCache'))
  if (cacheSection.includes(unexpected)) {
    throw new Error(`unexpected ${label}: ${unexpected}`)
  }
}
