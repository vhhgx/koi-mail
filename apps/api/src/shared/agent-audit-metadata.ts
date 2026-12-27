import { parseJsonObject } from './request.js'

const roles = ['admin', 'user']
const otherConfirmations = roles.flatMap(role =>
  ['confirmDelete', 'confirmBatch', 'confirmAttachmentDownload'].map(event => `${role}.agentOperation.${event}`),
)

// Use the same exact action list when selecting historical rows for cleanup.
export const AGENT_AUDIT_ACTIONS = [
  ...otherConfirmations,
  ...roles.flatMap(role => [`${role}.agentOperation.confirmSend`, `${role}.agentOperation.confirmReply`]),
  ...['agent.send', 'agent.reply', 'mcp.send_message', 'mcp.reply_message'].flatMap(action =>
    ['pending', 'success', 'partial', 'failure'].map(status => `${action}.${status}`),
  ),
]

const operationTypes = ['send_message', 'reply_message', 'delete_message', 'batch_messages', 'download_attachment']
const confirmationStatuses = ['pending', 'confirmed', 'not_required']

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null ? value as Record<string, unknown> : {}
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_.:-]{1,128}$/.test(value)
}

function isMessageId(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 998) return false
  const id = value.startsWith('<') && value.endsWith('>') ? value.slice(1, -1) : value
  return isId(id) || /^[^\s<>@\u0000-\u001f\u007f]+@[^\s<>@\u0000-\u001f\u007f]+$/.test(id)
}

function recipientAddresses(value: unknown) {
  if (typeof value !== 'string' || value.length > 1024 || /[\u0000-\u001f\u007f]/.test(value)) return
  const addresses = value.split(/[,;]/).map(part => {
    const address = part.trim()
    return (address.match(/<([^<>]+)>$/)?.[1] ?? address).trim()
  })
  if (addresses.every(address => address.length <= 254 && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(address))) {
    const normalized = addresses.join(', ')
    if (normalized.length <= 1024) return normalized
  }
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function attachmentTotals(metadata: Record<string, unknown>, payload: Record<string, unknown>) {
  const { attachmentCount, attachmentTotalBytes } = metadata
  if (isCount(attachmentCount) && isCount(attachmentTotalBytes)) return { attachmentCount, attachmentTotalBytes }

  // Historical confirmations contain normalized sizes alongside the encoded and binary data.
  const attachments = payload.attachments ?? metadata.attachments
  if (!Array.isArray(attachments)) return {}
  let total = 0
  for (const attachment of attachments) {
    const { size } = record(attachment)
    if (!isCount(size) || !Number.isSafeInteger(total + size)) return {}
    total += size
  }
  return { attachmentCount: attachments.length, attachmentTotalBytes: total }
}

export function sanitizeAgentAuditMetadata(action: string, metadata: unknown) {
  if (!AGENT_AUDIT_ACTIONS.includes(action)) return metadata
  return pickAgentAuditMetadata(action, metadata)
}

// Older SMTP diagnostics can contain individual rejected addresses (including Bcc).
// Match complete event names and emit fixed summaries, regardless of the diagnostic text.
export function sanitizeAgentAuditError(action: string, summary?: string | null) {
  if (!AGENT_AUDIT_ACTIONS.includes(action) || !summary) return summary ?? null
  if (action.endsWith('.partial')) return '邮件发送部分成功'
  if (action.endsWith('.failure')) return summary === '邮件发送后处理失败' ? summary : '邮件发送失败'
  return '代理操作异常'
}

export function serializeAuditLog<T extends { action: string, metadataJson: string, errorSummary?: string | null }>(log: T) {
  const { metadataJson, ...fields } = log
  const parsed = parseJsonObject(metadataJson)
  if (!AGENT_AUDIT_ACTIONS.includes(log.action)) return { ...fields, metadataJson, metadata: parsed }

  // Historical rows may still contain the full payload. Rebuild both fields from the same projection.
  const metadata = pickAgentAuditMetadata(log.action, parsed)
  const summary = 'errorSummary' in log ? { errorSummary: sanitizeAgentAuditError(log.action, log.errorSummary) } : {}
  return { ...fields, ...summary, metadataJson: JSON.stringify(metadata), metadata }
}

function pickAgentAuditMetadata(action: string, metadata: unknown) {
  const input = record(metadata)
  const safe: Record<string, string | number> = {}
  const { agentAppId, credentialId, type } = input
  if (isId(agentAppId)) safe.agentAppId = agentAppId
  if (isId(credentialId)) safe.credentialId = credentialId
  if (typeof type === 'string' && operationTypes.includes(type)) safe.type = type
  if (otherConfirmations.includes(action)) return safe

  const payload = record(input.payload)
  const result = record(input.sendResult)
  const { confirmationStatus, sourceEmailId, sourceAccountId } = input
  if (typeof confirmationStatus === 'string' && confirmationStatuses.includes(confirmationStatus)) {
    safe.confirmationStatus = confirmationStatus
  }
  if (isId(sourceEmailId)) safe.sourceEmailId = sourceEmailId
  if (isId(sourceAccountId)) safe.sourceAccountId = sourceAccountId
  const to = recipientAddresses(input.to ?? payload.to)
  if (to) safe.to = to
  const sentMessageId = input.sentMessageId ?? result.sentMessageId
  if (isId(sentMessageId)) safe.sentMessageId = sentMessageId
  const messageId = input.messageId ?? result.messageId
  if (isMessageId(messageId)) safe.messageId = messageId
  return { ...safe, ...attachmentTotals(input, payload) }
}
