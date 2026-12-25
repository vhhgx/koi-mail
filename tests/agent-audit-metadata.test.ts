import { expect, it } from 'vitest'
import {
  AGENT_AUDIT_ACTIONS,
  sanitizeAgentAuditMetadata,
  serializeAuditLog,
} from '../apps/api/src/shared/agent-audit-metadata'

const confirmations = ['user', 'admin'].flatMap(role =>
  ['Send', 'Reply', 'Delete', 'Batch', 'AttachmentDownload'].map(type => `${role}.agentOperation.confirm${type}`),
)
const deliveries = ['pending', 'success', 'partial', 'failure'].flatMap(status =>
  ['agent.send', 'agent.reply', 'mcp.send_message', 'mcp.reply_message'].map(action => `${action}.${status}`),
)
const content = Buffer.from('private-attachment')
const attachment = { filename: 'private.txt', size: content.length, content, contentBase64: content.toString('base64') }
const payload = {
  to: 'Private Name <one@example.org>; two@example.org', cc: 'hidden@example.org',
  subject: 'private subject', bodyText: 'private text', bodyHtml: '<p>private</p>',
  attachments: [attachment, attachment],
}
const totals = { attachmentCount: 2, attachmentTotalBytes: 2 * content.length }

it('restricts cleanup to the same exact actions as read and write filtering', () => {
  expect([...AGENT_AUDIT_ACTIONS].sort()).toEqual([...confirmations, ...deliveries].sort())
  for (const action of AGENT_AUDIT_ACTIONS) {
    expect(sanitizeAgentAuditMetadata(action, { agentAppId: 'app', unknown: payload, bodyText: 'private' }))
      .toStrictEqual({ agentAppId: 'app' })
  }
})

it.each(deliveries)('projects legacy %s metadata and its JSON to the same safe fields', action => {
  const ids = { agentAppId: 'app', credentialId: 'key', sourceEmailId: 'email', sourceAccountId: 'account' }
  const sent = { sentMessageId: 'sent', messageId: '<message@example.org>' }
  const raw = {
    ...ids, ...payload, confirmationStatus: 'confirmed', newRecipientDomains: ['example.org'],
    sendResult: { ...sent, warning: 'private', recipients: { rejected: ['hidden@example.org'] } },
  }
  const expected = { ...ids, confirmationStatus: 'confirmed', to: 'one@example.org, two@example.org', ...sent, ...totals }
  expect(sanitizeAgentAuditMetadata(action, raw)).toStrictEqual(expected)
  const row = serializeAuditLog({ id: 'log', action, metadataJson: JSON.stringify(raw) })
  expect(row.metadata).toStrictEqual(expected)
  expect(row.metadataJson).toBe(JSON.stringify(row.metadata))
})

it.each([
  ['delete_message', 'Delete'],
  ['batch_messages', 'Batch'],
  ['download_attachment', 'AttachmentDownload'],
])('keeps only identifiers for %s', (type, event) => {
  for (const role of ['admin', 'user']) {
    const action = `${role}.agentOperation.confirm${event}`
    const ids = { type, agentAppId: 'app' }
    expect(sanitizeAgentAuditMetadata(action, { ...ids, ...payload, payload, ...totals })).toStrictEqual(ids)
  }
})

const action = 'user.agentOperation.confirmSend'
it('derives historical totals from sizes and prefers explicit valid aggregate fields', () => {
  const expected = { to: 'one@example.org, two@example.org', ...totals }
  expect(sanitizeAgentAuditMetadata(action, { payload })).toStrictEqual(expected)
  expect(sanitizeAgentAuditMetadata(action, { payload, attachmentCount: 0, attachmentTotalBytes: 0 }))
    .toStrictEqual({ ...expected, attachmentCount: 0, attachmentTotalBytes: 0 })
})

it('rejects unsafe values even under allowed keys', () => {
  expect(sanitizeAgentAuditMetadata(action, {
    agentAppId: content, credentialId: 'x'.repeat(129), type: 'unknown', confirmationStatus: 'invalid',
    sourceEmailId: { ...payload }, sourceAccountId: 'private text', to: 'a@example.org\nb@example.org',
    sentMessageId: ['sent'], messageId: '<bad id>', attachmentCount: -1, attachmentTotalBytes: 1.5,
    payload: { attachments: [{ size: Number.MAX_SAFE_INTEGER }, { size: 1 }] },
  })).toStrictEqual({})
  for (const size of [null, -1, NaN, '12', 0.5]) {
    expect(sanitizeAgentAuditMetadata(action, { attachments: [attachment, { size }] })).toStrictEqual({})
  }
})

it.each(['{broken', 'null', '[]', '"private"', '42'])('fails closed for %s', metadataJson => {
  expect(serializeAuditLog({ action, metadataJson })).toStrictEqual({ action, metadata: {}, metadataJson: '{}' })
})

it('preserves unrelated actions including near matches and original JSON formatting', () => {
  const other = 'agent.send.success.extra'
  const metadataJson = '{ "custom": true }'
  expect(sanitizeAgentAuditMetadata(other, payload)).toBe(payload)
  expect(serializeAuditLog({ action: other, metadataJson })).toStrictEqual({
    action: other, metadataJson, metadata: { custom: true },
  })
})
