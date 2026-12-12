import { readApiSource } from './api-source.mjs'
import { readFileSync } from 'node:fs'

const api = readApiSource()
const form = readFileSync('apps/web/src/components/compose/ComposeForm.vue', 'utf8')
const compose = readFileSync('apps/web/src/composables/useCompose.ts', 'utf8')

assertIncludes(api, 'function normalizeAddressList(value: unknown, field: string, required: boolean)', 'backend address list normalizer')
assertIncludes(api, 'const parts = value.split(/[;,]/).map((part) => part.trim()).filter(Boolean)', 'backend recipient splitting')
assertIncludes(api, 'const invalid = parts.find((part) => !isValidMailbox(part))', 'backend invalid recipient detection')
assertIncludes(api, 'function isValidMailbox(value: string)', 'backend mailbox validator')

assertIncludes(form, "type RecipientField = 'to' | 'cc' | 'bcc'", 'recipient field type')
assertIncludes(form, 'const recipientDrafts = reactive<Record<RecipientField, string>>', 'recipient draft state')
assertIncludes(form, 'const recipientFieldDefs', 'recipient field definitions')
assertIncludes(form, 'function getRecipientChips(field: RecipientField)', 'recipient chip parser')
assertIncludes(form, 'function isValidRecipient(value: string)', 'frontend recipient validator')
assertIncludes(form, 'function addRecipientValues(field: RecipientField, values: string[])', 'recipient add helper')
assertIncludes(form, 'function removeRecipientChip(field: RecipientField, index: number)', 'recipient remove helper')
assertIncludes(form, 'function commitRecipientDraft(field: RecipientField)', 'recipient draft commit')
assertIncludes(form, 'function commitAllRecipientDrafts()', 'send-time recipient commit')
assertIncludes(form, 'function onRecipientKeydown(field: RecipientField, event: KeyboardEvent)', 'keyboard separator handling')
assertIncludes(form, "event.key === 'Enter' || event.key === 'Tab' || event.key === ',' || event.key === ';'", 'recipient separator keys')
assertIncludes(form, 'function onRecipientPaste(field: RecipientField, event: ClipboardEvent)', 'paste split handling')
assertIncludes(form, 'text.split(/[\\n\\r,;]+/)', 'paste splits multiple recipients')
assertIncludes(form, 'function addContactRecipient(field: RecipientField, contact: ContactItem)', 'contact suggestion chip add')
assertIncludes(form, 'commitAllRecipientDrafts()', 'send button commits recipient drafts')
assertIncludes(form, '&& !hasInvalidRecipients.value', 'send disabled by invalid recipients')
assertIncludes(form, '&& hasValidToRecipient.value', 'send requires valid to recipient')
assertIncludes(form, 'v-for="field in visibleRecipientFields"', 'recipient fields render from definitions')
assertIncludes(form, 'v-for="(recipient, index) in getRecipientChips(field.id)"', 'recipient chip rendering')
assertIncludes(form, 'aria-label="移除收件人"', 'recipient chip remove button')
assertIncludes(form, '邮箱地址无效', 'invalid recipient tooltip')
assertIncludes(form, '{{ field.label }}包含无效邮箱地址', 'invalid recipient field message')
assertIncludes(form, '@paste="event => onRecipientPaste(field.id, event)"', 'paste handler binding')
assertIncludes(form, '@keydown="event => onRecipientKeydown(field.id, event)"', 'keyboard handler binding')
assertIncludes(form, '@mousedown.prevent="addContactRecipient(field.id, contact)"', 'contact suggestion binding')

assertIncludes(compose, "function addRecipient(field: 'to' | 'cc' | 'bcc', contact: ContactItem)", 'legacy contact add action preserved')

console.log('recipient chips verification ok')

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}
