import { deserializeStringArray } from '../../shared/request.js'

export function serializeContact(contact: {
  id: string
  ownerUserId: string | null
  scope: string
  email: string
  displayName: string | null
  alias?: string | null
  avatar?: string | null
  company: string | null
  notes: string | null
  labelsJson: string
  aliasesJson?: string
  isBlocked?: boolean
  preferredLanguage?: string | null
  autoTranslateIncoming?: boolean
  autoTranslateReply?: boolean
  autoExtractTasks?: boolean
  preSendGuard?: boolean
  source: string
  lastSeenAt: Date | null
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: contact.id,
    ownerUserId: contact.ownerUserId,
    scope: contact.scope,
    email: contact.email,
    displayName: contact.displayName,
    alias: contact.alias ?? null,
    avatar: contact.avatar ?? null,
    company: contact.company,
    notes: contact.notes,
    labels: deserializeStringArray(contact.labelsJson),
    aliases: deserializeStringArray(contact.aliasesJson ?? '[]'),
    isBlocked: Boolean(contact.isBlocked),
    preferredLanguage: contact.preferredLanguage ?? null,
    autoTranslateIncoming: Boolean(contact.autoTranslateIncoming),
    autoTranslateReply: Boolean(contact.autoTranslateReply),
    autoExtractTasks: Boolean(contact.autoExtractTasks),
    preSendGuard: Boolean(contact.preSendGuard),
    source: contact.source,
    lastSeenAt: contact.lastSeenAt,
    createdAt: contact.createdAt,
    updatedAt: contact.updatedAt,
  }
}
