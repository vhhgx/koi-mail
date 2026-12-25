export type AccountSummary = {
  adminVisible?: boolean
  id: string
  email: string
  provider: string
  authType?: string
  displayName?: string | null
  alias?: string | null
  color?: string | null
  status?: string
  lastError?: string | null
  host?: string | null
  port?: number | null
  tls?: boolean
  username?: string | null
  smtpHost?: string | null
  smtpPort?: number | null
  smtpTls?: boolean | null
  smtpUsername?: string | null
  syncEnabled?: boolean
  idleEnabled?: boolean
  syncFolders?: string[]
  syncInitialDays?: number
  syncSpecialFolders?: boolean
  syncIntervalMs?: number | null
  syncMaxMessages?: number
  syncMaxBodyChars?: number | null
  lastSyncAt?: string | null
  isAgentDedicated?: boolean
  defaultAgentAppId?: string | null
  unreadCount: number
  totalCount: number
  access?: {
    role: 'admin' | 'shared'
    isShared: boolean
    canRead: boolean
    canWrite: boolean
    canSend: boolean
    canDelete: boolean
    canDownloadAttachments: boolean
    sources: Array<{
      type: 'admin' | 'direct' | 'group'
      label: string
      canRead: boolean
      canWrite: boolean
      canSend: boolean
    }>
  }
  agentAuthorizations?: Array<{
    id: string
    agentAppId: string
    agentName: string
    agentStatus: string
    source: string
    createdAt: string
    lastUsedAt?: string | null
    lastUsedIp?: string | null
    canRead: boolean
    canWrite: boolean
    canSend: boolean
    canDelete: boolean
    canDownloadAttachments: boolean
    isDefaultSender?: boolean
  }>
}

export type EmailListItem = {
  id: string
  accountId: string
  messageId?: string
  subject: string
  fromName?: string | null
  fromAddress: string
  to: string
  cc?: string | null
  date: string
  isRead: boolean
  isNew: boolean
  isFlagged: boolean
  isDeleted: boolean
  hasAttachment: boolean
  snippet?: string | null
  folder: string
  labels: string[]
  agentTicketStatus?: 'open' | 'in_progress' | 'waiting' | 'closed' | null
  agentTicketAssignee?: string | null
  agentTicketNote?: string | null
  agentTicketClosedReason?: string | null
  agentTicketSlaAt?: string | null
  attachments?: Array<{
    id?: string
    filename: string
    contentType: string
    size: number | null
    downloadable?: boolean
    downloadUnavailableReason?: string | null
	    scanStatus?: string | null
	    scanVerdict?: string | null
	    scanDetail?: string | null
	    pdfPageCount?: number | null
	    previewStatus?: string | null
	    previewError?: string | null
	  }>
  remoteImages?: Array<{
    url: string
  }>
  cidImages?: Array<{
    cid: string
    contentType: string
    size: number
  }>
  account: {
    id: string
    email: string
    provider: string
    displayName?: string | null
    alias?: string | null
    color?: string | null
    host?: string | null
    isAgentDedicated?: boolean
  }
}

export type EmailDetail = EmailListItem & {
  bodyText?: string | null
  bodyHtml?: string | null
  assignmentSource?: {
    sourceEmailId: string
    sourceAccountId?: string | null
    accessible: boolean
    reason?: string | null
    email?: EmailListItem
  } | null
  relatedEmails?: EmailListItem[]
  remoteImagesAutoLoaded?: boolean
  translatedSubject?: string | null
  translatedText?: string | null
  translatedLang?: string | null
  translatedAt?: string | null
  autoTranslateLang?: string | null
  snoozedUntil?: string | null
  unsubscribeUrl?: string | null
  unsubscribeMailto?: string | null
  trackerCount?: number
  securityWarnings?: Array<{ level: 'warning' | 'danger'; title: string; detail: string }>
  contactPolicy?: {
    id: string
    preferredLanguage?: string | null
    autoTranslateIncoming: boolean
    autoTranslateReply: boolean
    autoExtractTasks: boolean
    preSendGuard: boolean
  } | null
  defaultTranslateLang?: string
}

export type AccountsResponse = {
  accounts: AccountSummary[]
}

export type AccountConnectionForm = {
  adminVisible?: boolean
  email: string
  displayName: string
  alias: string
  color: string
  provider: string
  host: string
  port: number
  tls: boolean
  username: string
  password: string
  smtpHost: string
  smtpPort: number
  smtpTls: boolean
  smtpUsername: string
}

export type AccountSettingsForm = {
  adminVisible?: boolean
  displayName: string
  alias: string
  color: string
  provider: string
  host: string
  port: number
  tls: boolean
  username: string
  password: string
  smtpHost: string
  smtpPort: number
  smtpTls: boolean
  smtpUsername: string
  syncFolders: string[]
  syncInitialDays: number
  syncSpecialFolders: boolean
  syncIntervalMinutes: number | null
  syncMaxMessages: number
  syncMaxBodyChars: number | null
}

export type EmailsResponse = {
  emails: EmailListItem[]
  hasMore?: boolean
  nextOffset?: number
}

export type EmailDetailResponse = {
  email: EmailDetail
}

export type TicketHistoryItem = {
  id: string
  action: string
  actorType: string
  actorId?: string | null
  actorEmail?: string | null
  status: string
  createdAt: string
  previous?: {
    status?: string | null
    assignee?: string | null
    hasNote?: boolean | null
    hasClosedReason?: boolean | null
    slaAt?: string | null
  } | null
  current?: {
    status?: string | null
    assignee?: string | null
    hasNote?: boolean | null
    hasClosedReason?: boolean | null
    slaAt?: string | null
  } | null
  batch?: boolean
  requestedCount?: number | null
  successCount?: number | null
  failureCount?: number | null
}

export type TicketHistoryResponse = {
  history: TicketHistoryItem[]
}

export type WatcherSummary = {
  accountId: string
  status: string
  skipped?: boolean
  reason?: string
  startedAt: string
  lastEventAt?: string | null
  lastError?: string | null
  reconnectAttempts: number
}

export type WatchersResponse = {
  watchers: WatcherSummary[]
}

export type SyncLogItem = {
  id: string
  status: string
  mode: string
  message?: string | null
  newCount: number
  startedAt: string
  endedAt?: string | null
}

export type SyncLogsResponse = {
  logs: SyncLogItem[]
}

export type SentMessageItem = {
  id: string
  accountId: string
  pendingRecipients?: string[]
  to: string
  cc?: string | null
  bcc?: string | null
  subject: string
  bodyText?: string | null
  bodyHtml?: string | null
  messageId?: string | null
  status: string
  error?: string | null
  sentAt: string
  scheduledAt?: string | null
  attachmentCount?: number
  pdfCount?: number
  retryCount?: number
  nextRetryAt?: string | null
  lastRetryAt?: string | null
  retryJob?: {
    id: string
    type: string
    status: string
    attemptCount: number
    maxAttempts: number
    nextRunAt: string
    lastError?: string | null
  } | null
  attempts?: Array<{
    id: string
    mode: string
    status: string
    error?: string | null
    smtpResponse?: string | null
    recipients?: {
      accepted: string[]
      rejected: string[]
      rejectedErrors: Array<{ recipient: string, responseCode?: number, message: string }>
    } | null
    startedAt: string
    finishedAt?: string | null
    retryJobId?: string | null
  }>
  attachments?: Array<{
    id?: string
    filename: string
    contentType: string
    size: number | null
    downloadable?: boolean
    downloadUnavailableReason?: string | null
	    scanStatus?: string | null
	    scanVerdict?: string | null
	    scanDetail?: string | null
	    pdfPageCount?: number | null
	    previewStatus?: string | null
	    previewError?: string | null
	  }>
}

export type SentMessagesResponse = {
  messages: SentMessageItem[]
}

export type DraftMessageItem = {
  id: string
  accountId: string
  to?: string | null
  cc?: string | null
  bcc?: string | null
  subject?: string | null
  bodyText?: string | null
  bodyHtml?: string | null
  attachments?: Array<{
    id?: string
    filename: string
    contentType: string
    size: number | null
    downloadable?: boolean
    downloadUnavailableReason?: string | null
	    scanStatus?: string | null
	    scanVerdict?: string | null
	    scanDetail?: string | null
	    pdfPageCount?: number | null
	    previewStatus?: string | null
	    previewError?: string | null
	  }>
  createdAt: string
  updatedAt: string
}

export type DraftMessagesResponse = {
  drafts: DraftMessageItem[]
}

export type ComposeState = {
  draftId: string
  to: string
  cc: string
  bcc: string
  subject: string
  bodyText: string
  bodyHtml: string
  scheduledAt?: string
  followUpAt?: string
	  attachments: Array<{
	    clientId?: string
	    id?: string
    filename: string
    contentType: string
    size: number
    contentBase64?: string
    downloadable?: boolean
    downloadUnavailableReason?: string | null
    status?: 'queued' | 'uploading' | 'scanning' | 'saved' | 'error' | 'blocked'
    error?: string
    canRetry?: boolean
    progress?: number
    uploadSpeedText?: string
    uploadEtaText?: string
    uploadedAt?: string
    riskLevel?: 'warning' | 'danger'
    riskReason?: string
	    scanStatus?: string | null
	    scanVerdict?: string | null
	    scanDetail?: string | null
	    pdfPageCount?: number | null
	    previewStatus?: string | null
	    previewError?: string | null
	  }>
  inReplyTo?: string
  references?: string[]
}

export type ContactItem = {
  id: string
  ownerUserId?: string | null
  scope: 'personal' | 'shared'
  email: string
  displayName?: string | null
  company?: string | null
  notes?: string | null
  labels: string[]
  source: string
  lastSeenAt?: string | null
  createdAt: string
  updatedAt: string
}

export type ContactsResponse = {
  contacts: ContactItem[]
}

export type MailSignatureItem = {
  id: string
  userId: string
  accountId?: string | null
  name: string
  contentText: string
  contentHtml?: string | null
  isDefault: boolean
  createdAt: string
  updatedAt: string
}

export type MailTemplateItem = {
  id: string
  userId: string
  name: string
  category?: string | null
  subject?: string | null
  bodyText: string
  bodyHtml?: string | null
  createdAt: string
  updatedAt: string
}

export type SignaturesResponse = {
  signatures: MailSignatureItem[]
}

export type TemplatesResponse = {
  templates: MailTemplateItem[]
}

export type MailRuleItem = {
  id: string
  userId: string
  name: string
  status: 'active' | 'disabled'
  fromContains?: string | null
  toContains?: string | null
  subjectContains?: string | null
  hasAttachment?: boolean | null
  addLabels: string[]
  archive: boolean
  markRead: boolean
  flag: boolean
  assignToAgentAccountId?: string | null
  executionCount?: number
  createdAt: string
  updatedAt: string
}

export type MailRuleExecutionItem = {
  id: string
  ruleId: string
  ruleName?: string
  emailId: string
  emailSubject?: string
  emailFromAddress?: string
  accountId: string
  actions: string[]
  matchedAt: string
}

export type MailRulesResponse = {
  rules: MailRuleItem[]
}

export type MailRuleExecutionsResponse = {
  executions: MailRuleExecutionItem[]
}

export type NotificationRuleItem = {
  id: string
  userId: string
  name: string
  status: 'active' | 'disabled'
  accountId?: string | null
  fromContains?: string | null
  subjectContains?: string | null
  keyword?: string | null
  browserEnabled: boolean
  webhookUrl?: string | null
  createdAt: string
  updatedAt: string
}

export type NotificationLogItem = {
  id: string
  ruleId: string
  ruleName?: string
  userId: string
  emailId: string
  emailSubject?: string
  emailFromAddress?: string
  accountId: string
  channel: string
  status: string
  errorSummary?: string | null
  createdAt: string
}

export type NotificationRulesResponse = {
  rules: NotificationRuleItem[]
}

export type NotificationLogsResponse = {
  logs: NotificationLogItem[]
}

export type FolderItem = {
  path: string
  name: string
  delimiter?: string | null
  flags: string[]
  specialUse?: string | null
  role?: string
  source?: string
}

export type FoldersResponse = {
  folders: FolderItem[]
}

export type AccountDiagnosticsResponse = {
  accountId: string
  status: string
  authType: string
  provider: string
  imapConfigured: boolean
  smtpConfigured: boolean
  authConfigured: boolean
  canSync: boolean
  canSend: boolean
  syncEnabled: boolean
  idleEnabled: boolean
  lastSyncAt?: string | null
  activeSync?: {
    accountId: string
    folder: string
    mode: string
    startedAt: string
    skippedOverlaps: number
  } | null
  lastError?: string | null
  lastLog?: SyncLogItem | null
  syncCursors: Array<{
    folder: string
    uidValidity?: string | null
    lastUid: number
    lastSyncedAt?: string | null
  }>
  runtime: {
    schedulerDisabled: boolean
    idleWatchersDisabled: boolean
    syncIntervalMs: number
    scheduler?: {
      enabled: boolean
      intervalMs: number
      startedAt?: string | null
      lastRunStartedAt?: string | null
      lastRunEndedAt?: string | null
      nextRunAt?: string | null
      running: boolean
      lastStatus?: string | null
      lastError?: string | null
      lastResultCount?: number | null
      skippedOverlaps: number
    }
    mailSecretConfigured: boolean
    canRunIdleWatcher: boolean
  }
  oauth: {
    provider?: string | null
    gmailConfigured: boolean
    outlookConfigured: boolean
    requiredConfigured: boolean
    needsReconnect: boolean
    reconnectUrl?: string | null
    accessTokenExpiresAt?: string | null
    accessTokenExpired: boolean
    savedRedirectUri?: string | null
    currentRedirectUri?: string | null
    redirectUriMismatch: boolean
    gmailRedirectUri: string
    outlookRedirectUri: string
  }
  issues: string[]
}
