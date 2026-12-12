import { readFileSync } from 'node:fs'

function assertIncludes(source, needle, label) {
  if (!source.includes(needle)) {
    throw new Error(`Missing ${label}: ${needle}`)
  }
}

const types = readFileSync('apps/web/src/types/mail.ts', 'utf8')
const compose = readFileSync('apps/web/src/composables/useCompose.ts', 'utf8')
  + readFileSync('apps/web/src/composables/compose-utils.ts', 'utf8')
const form = readFileSync('apps/web/src/components/compose/ComposeForm.vue', 'utf8')
const pkg = readFileSync('package.json', 'utf8')

assertIncludes(pkg, '"verify:attachment-retry-replace": "node scripts/verify-attachment-retry-replace.mjs"', 'retry replace script')
assertIncludes(types, 'clientId?: string', 'compose attachment client id type')
assertIncludes(compose, 'let attachmentClientIdSequence = 0', 'client id sequence')
assertIncludes(compose, 'function createAttachmentClientId()', 'client id helper')
assertIncludes(compose, 'clientId: createAttachmentClientId()', 'new local attachments get client ids')
assertIncludes(compose, 'if (attachment.clientId) return attachment.clientId', 'retry key prefers client id')
assertIncludes(compose, "clientId: typeof attachment.clientId === 'string' ? attachment.clientId : createAttachmentClientId()", 'recovered attachments get client ids')
assertIncludes(form, ':key="attachment.clientId ||', 'compose list keyed by client id')

console.log('attachment retry replace verification ok')
