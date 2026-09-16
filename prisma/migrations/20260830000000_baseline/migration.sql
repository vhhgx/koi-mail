-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "displayName" TEXT,
    "email" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "authType" TEXT NOT NULL DEFAULT 'password',
    "status" TEXT NOT NULL DEFAULT 'demo',
    "lastError" TEXT,
    "host" TEXT,
    "port" INTEGER,
    "tls" BOOLEAN NOT NULL DEFAULT true,
    "username" TEXT,
    "password" TEXT,
    "smtpHost" TEXT,
    "smtpPort" INTEGER,
    "smtpTls" BOOLEAN DEFAULT true,
    "smtpUsername" TEXT,
    "oauthProvider" TEXT,
    "oauthAccessToken" TEXT,
    "oauthRefreshToken" TEXT,
    "oauthExpiresAt" DATETIME,
    "oauthScopes" TEXT,
    "oauthRedirectUri" TEXT,
    "syncEnabled" BOOLEAN NOT NULL DEFAULT true,
    "idleEnabled" BOOLEAN NOT NULL DEFAULT true,
    "lastSyncAt" DATETIME,
    "syncFoldersJson" TEXT NOT NULL DEFAULT '["INBOX"]',
    "syncInitialDays" INTEGER NOT NULL DEFAULT 30,
    "syncSpecialFolders" BOOLEAN NOT NULL DEFAULT false,
    "syncIntervalMs" INTEGER,
    "syncMaxMessages" INTEGER NOT NULL DEFAULT 500,
    "syncMaxBodyChars" INTEGER,
    "isAgentDedicated" BOOLEAN NOT NULL DEFAULT false,
    "defaultAgentAppId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "displayName" TEXT,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'user',
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "actorType" TEXT NOT NULL DEFAULT 'user',
    "actorId" TEXT,
    "actorEmail" TEXT,
    "action" TEXT NOT NULL,
    "targetType" TEXT,
    "targetId" TEXT,
    "accountId" TEXT,
    "requestId" TEXT,
    "ip" TEXT,
    "userAgent" TEXT,
    "status" TEXT NOT NULL DEFAULT 'success',
    "errorSummary" TEXT,
    "metadataJson" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "AgentApp" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdByUserId" TEXT,
    "callbackUrl" TEXT,
    "requireWriteConfirmation" BOOLEAN NOT NULL DEFAULT true,
    "allowWriteWithoutConfirmation" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AgentApp_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AgentCredential" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "agentAppId" TEXT NOT NULL,
    "name" TEXT,
    "tokenHash" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'api_key',
    "deviceName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "expiresAt" DATETIME,
    "lastUsedAt" DATETIME,
    "lastUsedIp" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" DATETIME,
    CONSTRAINT "AgentCredential_agentAppId_fkey" FOREIGN KEY ("agentAppId") REFERENCES "AgentApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AgentDeviceAuthorization" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "deviceCodeHash" TEXT NOT NULL,
    "userCodeHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "requestedMode" TEXT NOT NULL DEFAULT 'login',
    "requestedAgentName" TEXT NOT NULL,
    "requestedDeviceName" TEXT,
    "previousCredentialId" TEXT,
    "requestedByIp" TEXT,
    "requestedUserAgent" TEXT,
    "confirmedByUserId" TEXT,
    "agentAppId" TEXT,
    "credentialId" TEXT,
    "permissionsJson" TEXT NOT NULL DEFAULT '[]',
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" DATETIME,
    "deniedAt" DATETIME,
    CONSTRAINT "AgentDeviceAuthorization_agentAppId_fkey" FOREIGN KEY ("agentAppId") REFERENCES "AgentApp" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AgentMailboxPermission" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "agentAppId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "canRead" BOOLEAN NOT NULL DEFAULT true,
    "canWrite" BOOLEAN NOT NULL DEFAULT false,
    "canSend" BOOLEAN NOT NULL DEFAULT false,
    "canDelete" BOOLEAN NOT NULL DEFAULT false,
    "canDownloadAttachments" BOOLEAN NOT NULL DEFAULT false,
    "isDefaultSender" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AgentMailboxPermission_agentAppId_fkey" FOREIGN KEY ("agentAppId") REFERENCES "AgentApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AgentMailboxPermission_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AgentOperation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "agentAppId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "accountId" TEXT,
    "targetType" TEXT,
    "targetId" TEXT,
    "payloadJson" TEXT NOT NULL DEFAULT '{}',
    "summaryJson" TEXT NOT NULL DEFAULT '{}',
    "riskLevel" TEXT NOT NULL DEFAULT 'medium',
    "requestedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME,
    "confirmedByUserId" TEXT,
    "confirmedAt" DATETIME,
    "executedAt" DATETIME,
    "errorSummary" TEXT,
    CONSTRAINT "AgentOperation_agentAppId_fkey" FOREIGN KEY ("agentAppId") REFERENCES "AgentApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "IdempotencyRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "actorScopeHash" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'processing',
    "responseStatus" INTEGER,
    "responseJson" TEXT,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "RemoteImageCache" (
    "urlHash" TEXT NOT NULL PRIMARY KEY,
    "url" TEXT NOT NULL,
    "content" BLOB,
    "contentType" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ready',
    "errorSummary" TEXT,
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "fetchedAt" DATETIME,
    "expiresAt" DATETIME,
    "nextRetryAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "RetryJob" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "dedupeKey" TEXT,
    "accountId" TEXT,
    "targetType" TEXT,
    "targetId" TEXT,
    "payloadJson" TEXT NOT NULL DEFAULT '{}',
    "summaryJson" TEXT NOT NULL DEFAULT '{}',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "nextRunAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "lockedAt" DATETIME,
    "startedAt" DATETIME,
    "finishedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "SystemSetting" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "lastSeenAt" DATETIME,
    "revokedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "LoginAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT,
    "emailHash" TEXT,
    "ip" TEXT,
    "ipHash" TEXT,
    "status" TEXT NOT NULL,
    "failureReason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "UserMailboxPermission" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "canRead" BOOLEAN NOT NULL DEFAULT true,
    "canWrite" BOOLEAN NOT NULL DEFAULT true,
    "canSend" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UserMailboxPermission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "UserMailboxPermission_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "UserGroup" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "roleTemplate" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "UserGroupMember" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "groupId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UserGroupMember_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "UserGroup" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "UserGroupMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "UserGroupMailboxPermission" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "groupId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "canRead" BOOLEAN NOT NULL DEFAULT true,
    "canWrite" BOOLEAN NOT NULL DEFAULT false,
    "canSend" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UserGroupMailboxPermission_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "UserGroup" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "UserGroupMailboxPermission_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RemoteImagePreference" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "accountId" TEXT,
    "senderEmail" TEXT,
    "scope" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RemoteImagePreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Contact" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ownerUserId" TEXT,
    "scope" TEXT NOT NULL DEFAULT 'personal',
    "email" TEXT NOT NULL,
    "displayName" TEXT,
    "company" TEXT,
    "notes" TEXT,
    "labelsJson" TEXT NOT NULL DEFAULT '[]',
    "source" TEXT NOT NULL DEFAULT 'manual',
    "lastSeenAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Contact_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MailSignature" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "accountId" TEXT,
    "name" TEXT NOT NULL,
    "contentText" TEXT NOT NULL,
    "contentHtml" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MailSignature_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MailSignature_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MailTemplate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT,
    "subject" TEXT,
    "bodyText" TEXT NOT NULL,
    "bodyHtml" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MailTemplate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MailRule" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "fromContains" TEXT,
    "toContains" TEXT,
    "subjectContains" TEXT,
    "hasAttachment" BOOLEAN,
    "addLabelsJson" TEXT NOT NULL DEFAULT '[]',
    "archive" BOOLEAN NOT NULL DEFAULT false,
    "markRead" BOOLEAN NOT NULL DEFAULT false,
    "flag" BOOLEAN NOT NULL DEFAULT false,
    "assignToAgentAccountId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MailRule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MailRuleExecution" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ruleId" TEXT NOT NULL,
    "emailId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "actionsJson" TEXT NOT NULL DEFAULT '[]',
    "matchedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MailRuleExecution_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "MailRule" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MailRuleExecution_emailId_fkey" FOREIGN KEY ("emailId") REFERENCES "Email" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "NotificationRule" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "accountId" TEXT,
    "fromContains" TEXT,
    "subjectContains" TEXT,
    "keyword" TEXT,
    "browserEnabled" BOOLEAN NOT NULL DEFAULT true,
    "webhookUrl" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "NotificationRule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "NotificationLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ruleId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emailId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "errorSummary" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NotificationLog_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "NotificationRule" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "NotificationLog_emailId_fkey" FOREIGN KEY ("emailId") REFERENCES "Email" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Email" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "inReplyTo" TEXT,
    "referencesJson" TEXT NOT NULL DEFAULT '[]',
    "uid" INTEGER NOT NULL,
    "folder" TEXT NOT NULL DEFAULT 'inbox',
    "subject" TEXT NOT NULL,
    "fromName" TEXT,
    "fromAddress" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "cc" TEXT,
    "date" DATETIME NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "isNew" BOOLEAN NOT NULL DEFAULT true,
    "isFlagged" BOOLEAN NOT NULL DEFAULT false,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "labelsJson" TEXT NOT NULL DEFAULT '[]',
    "hasAttachment" BOOLEAN NOT NULL DEFAULT false,
    "attachmentsJson" TEXT NOT NULL DEFAULT '[]',
    "remoteImagesJson" TEXT NOT NULL DEFAULT '[]',
    "cidImagesJson" TEXT NOT NULL DEFAULT '[]',
    "snippet" TEXT,
    "bodyText" TEXT,
    "bodyHtml" TEXT,
    "agentTicketStatus" TEXT,
    "agentTicketAssignee" TEXT,
    "agentTicketNote" TEXT,
    "agentTicketClosedReason" TEXT,
    "agentTicketSlaAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Email_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SyncLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "message" TEXT,
    "newCount" INTEGER NOT NULL DEFAULT 0,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" DATETIME,
    CONSTRAINT "SyncLog_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SyncCursor" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "folder" TEXT NOT NULL,
    "uidValidity" TEXT,
    "lastUid" INTEGER NOT NULL DEFAULT 0,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SyncCursor_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SentMessage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "cc" TEXT,
    "bcc" TEXT,
    "subject" TEXT NOT NULL,
    "bodyText" TEXT,
    "bodyHtml" TEXT,
    "messageId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'sent',
    "error" TEXT,
    "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SentMessage_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SentMessageAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sentMessageId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "smtpResponse" TEXT,
    "startedAt" DATETIME NOT NULL,
    "finishedAt" DATETIME,
    "retryJobId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SentMessageAttempt_sentMessageId_fkey" FOREIGN KEY ("sentMessageId") REFERENCES "SentMessage" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DraftMessage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "to" TEXT,
    "cc" TEXT,
    "bcc" TEXT,
    "subject" TEXT,
    "bodyText" TEXT,
    "bodyHtml" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DraftMessage_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MailAttachment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "emailId" TEXT,
    "sentMessageId" TEXT,
    "draftMessageId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'incoming',
    "filename" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "content" BLOB,
    "contentHash" TEXT,
    "scanStatus" TEXT NOT NULL DEFAULT 'pending',
    "scanVerdict" TEXT,
    "scanDetail" TEXT,
    "scannedAt" DATETIME,
    "pdfPageCount" INTEGER,
    "previewStatus" TEXT,
    "previewError" TEXT,
    "contentId" TEXT,
    "disposition" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MailAttachment_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MailAttachment_emailId_fkey" FOREIGN KEY ("emailId") REFERENCES "Email" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MailAttachment_sentMessageId_fkey" FOREIGN KEY ("sentMessageId") REFERENCES "SentMessage" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MailAttachment_draftMessageId_fkey" FOREIGN KEY ("draftMessageId") REFERENCES "DraftMessage" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Account_email_key" ON "Account"("email");

-- CreateIndex
CREATE INDEX "Account_isAgentDedicated_idx" ON "Account"("isAgentDedicated");

-- CreateIndex
CREATE INDEX "Account_defaultAgentAppId_idx" ON "Account"("defaultAgentAppId");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_role_idx" ON "User"("role");

-- CreateIndex
CREATE INDEX "User_status_idx" ON "User"("status");

-- CreateIndex
CREATE INDEX "AuditLog_actorType_actorId_createdAt_idx" ON "AuditLog"("actorType", "actorId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "AuditLog_action_createdAt_idx" ON "AuditLog"("action", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "AuditLog_targetType_targetId_idx" ON "AuditLog"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "AuditLog_accountId_createdAt_idx" ON "AuditLog"("accountId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt" DESC);

-- CreateIndex
CREATE INDEX "AgentApp_status_idx" ON "AgentApp"("status");

-- CreateIndex
CREATE INDEX "AgentApp_createdByUserId_idx" ON "AgentApp"("createdByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "AgentCredential_tokenHash_key" ON "AgentCredential"("tokenHash");

-- CreateIndex
CREATE INDEX "AgentCredential_agentAppId_status_idx" ON "AgentCredential"("agentAppId", "status");

-- CreateIndex
CREATE INDEX "AgentCredential_type_idx" ON "AgentCredential"("type");

-- CreateIndex
CREATE INDEX "AgentCredential_expiresAt_idx" ON "AgentCredential"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "AgentDeviceAuthorization_deviceCodeHash_key" ON "AgentDeviceAuthorization"("deviceCodeHash");

-- CreateIndex
CREATE UNIQUE INDEX "AgentDeviceAuthorization_userCodeHash_key" ON "AgentDeviceAuthorization"("userCodeHash");

-- CreateIndex
CREATE INDEX "AgentDeviceAuthorization_status_expiresAt_idx" ON "AgentDeviceAuthorization"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "AgentDeviceAuthorization_confirmedByUserId_idx" ON "AgentDeviceAuthorization"("confirmedByUserId");

-- CreateIndex
CREATE INDEX "AgentDeviceAuthorization_agentAppId_idx" ON "AgentDeviceAuthorization"("agentAppId");

-- CreateIndex
CREATE INDEX "AgentDeviceAuthorization_credentialId_idx" ON "AgentDeviceAuthorization"("credentialId");

-- CreateIndex
CREATE INDEX "AgentDeviceAuthorization_previousCredentialId_idx" ON "AgentDeviceAuthorization"("previousCredentialId");

-- CreateIndex
CREATE INDEX "AgentMailboxPermission_accountId_idx" ON "AgentMailboxPermission"("accountId");

-- CreateIndex
CREATE INDEX "AgentMailboxPermission_agentAppId_isDefaultSender_idx" ON "AgentMailboxPermission"("agentAppId", "isDefaultSender");

-- CreateIndex
CREATE UNIQUE INDEX "AgentMailboxPermission_agentAppId_accountId_key" ON "AgentMailboxPermission"("agentAppId", "accountId");

-- CreateIndex
CREATE INDEX "AgentOperation_agentAppId_status_requestedAt_idx" ON "AgentOperation"("agentAppId", "status", "requestedAt" DESC);

-- CreateIndex
CREATE INDEX "AgentOperation_accountId_requestedAt_idx" ON "AgentOperation"("accountId", "requestedAt" DESC);

-- CreateIndex
CREATE INDEX "IdempotencyRecord_expiresAt_idx" ON "IdempotencyRecord"("expiresAt");

-- CreateIndex
CREATE INDEX "IdempotencyRecord_actorScopeHash_createdAt_idx" ON "IdempotencyRecord"("actorScopeHash", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "RemoteImageCache_expiresAt_idx" ON "RemoteImageCache"("expiresAt");

-- CreateIndex
CREATE INDEX "RemoteImageCache_status_nextRetryAt_idx" ON "RemoteImageCache"("status", "nextRetryAt");

-- CreateIndex
CREATE UNIQUE INDEX "RetryJob_dedupeKey_key" ON "RetryJob"("dedupeKey");

-- CreateIndex
CREATE INDEX "RetryJob_status_nextRunAt_idx" ON "RetryJob"("status", "nextRunAt");

-- CreateIndex
CREATE INDEX "RetryJob_type_createdAt_idx" ON "RetryJob"("type", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "RetryJob_accountId_createdAt_idx" ON "RetryJob"("accountId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "RetryJob_targetType_targetId_idx" ON "RetryJob"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "SystemSetting_updatedAt_idx" ON "SystemSetting"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_userId_expiresAt_idx" ON "Session"("userId", "expiresAt");

-- CreateIndex
CREATE INDEX "Session_revokedAt_idx" ON "Session"("revokedAt");

-- CreateIndex
CREATE INDEX "LoginAttempt_emailHash_createdAt_idx" ON "LoginAttempt"("emailHash", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "LoginAttempt_ipHash_createdAt_idx" ON "LoginAttempt"("ipHash", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "LoginAttempt_status_createdAt_idx" ON "LoginAttempt"("status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "UserMailboxPermission_accountId_idx" ON "UserMailboxPermission"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "UserMailboxPermission_userId_accountId_key" ON "UserMailboxPermission"("userId", "accountId");

-- CreateIndex
CREATE UNIQUE INDEX "UserGroup_name_key" ON "UserGroup"("name");

-- CreateIndex
CREATE INDEX "UserGroup_status_idx" ON "UserGroup"("status");

-- CreateIndex
CREATE INDEX "UserGroupMember_userId_idx" ON "UserGroupMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "UserGroupMember_groupId_userId_key" ON "UserGroupMember"("groupId", "userId");

-- CreateIndex
CREATE INDEX "UserGroupMailboxPermission_accountId_idx" ON "UserGroupMailboxPermission"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "UserGroupMailboxPermission_groupId_accountId_key" ON "UserGroupMailboxPermission"("groupId", "accountId");

-- CreateIndex
CREATE INDEX "RemoteImagePreference_userId_idx" ON "RemoteImagePreference"("userId");

-- CreateIndex
CREATE INDEX "RemoteImagePreference_accountId_idx" ON "RemoteImagePreference"("accountId");

-- CreateIndex
CREATE INDEX "RemoteImagePreference_senderEmail_idx" ON "RemoteImagePreference"("senderEmail");

-- CreateIndex
CREATE UNIQUE INDEX "RemoteImagePreference_userId_key_key" ON "RemoteImagePreference"("userId", "key");

-- CreateIndex
CREATE INDEX "Contact_scope_email_idx" ON "Contact"("scope", "email");

-- CreateIndex
CREATE INDEX "Contact_ownerUserId_updatedAt_idx" ON "Contact"("ownerUserId", "updatedAt" DESC);

-- CreateIndex
CREATE INDEX "Contact_lastSeenAt_idx" ON "Contact"("lastSeenAt");

-- CreateIndex
CREATE UNIQUE INDEX "Contact_ownerUserId_email_scope_key" ON "Contact"("ownerUserId", "email", "scope");

-- CreateIndex
CREATE INDEX "MailSignature_userId_accountId_idx" ON "MailSignature"("userId", "accountId");

-- CreateIndex
CREATE INDEX "MailSignature_userId_isDefault_idx" ON "MailSignature"("userId", "isDefault");

-- CreateIndex
CREATE INDEX "MailTemplate_userId_updatedAt_idx" ON "MailTemplate"("userId", "updatedAt" DESC);

-- CreateIndex
CREATE INDEX "MailTemplate_userId_category_idx" ON "MailTemplate"("userId", "category");

-- CreateIndex
CREATE INDEX "MailRule_userId_status_idx" ON "MailRule"("userId", "status");

-- CreateIndex
CREATE INDEX "MailRule_assignToAgentAccountId_idx" ON "MailRule"("assignToAgentAccountId");

-- CreateIndex
CREATE INDEX "MailRuleExecution_accountId_matchedAt_idx" ON "MailRuleExecution"("accountId", "matchedAt" DESC);

-- CreateIndex
CREATE INDEX "MailRuleExecution_emailId_idx" ON "MailRuleExecution"("emailId");

-- CreateIndex
CREATE UNIQUE INDEX "MailRuleExecution_ruleId_emailId_key" ON "MailRuleExecution"("ruleId", "emailId");

-- CreateIndex
CREATE INDEX "NotificationRule_userId_status_idx" ON "NotificationRule"("userId", "status");

-- CreateIndex
CREATE INDEX "NotificationRule_accountId_idx" ON "NotificationRule"("accountId");

-- CreateIndex
CREATE INDEX "NotificationLog_userId_createdAt_idx" ON "NotificationLog"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "NotificationLog_accountId_createdAt_idx" ON "NotificationLog"("accountId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "NotificationLog_emailId_idx" ON "NotificationLog"("emailId");

-- CreateIndex
CREATE INDEX "Email_accountId_date_idx" ON "Email"("accountId", "date" DESC);

-- CreateIndex
CREATE INDEX "Email_isNew_date_idx" ON "Email"("isNew", "date" DESC);

-- CreateIndex
CREATE INDEX "Email_accountId_isDeleted_isRead_date_idx" ON "Email"("accountId", "isDeleted", "isRead", "date" DESC);

-- CreateIndex
CREATE INDEX "Email_accountId_agentTicketStatus_idx" ON "Email"("accountId", "agentTicketStatus");

-- CreateIndex
CREATE INDEX "Email_agentTicketSlaAt_idx" ON "Email"("agentTicketSlaAt");

-- CreateIndex
CREATE INDEX "Email_messageId_idx" ON "Email"("messageId");

-- CreateIndex
CREATE INDEX "Email_inReplyTo_idx" ON "Email"("inReplyTo");

-- CreateIndex
CREATE UNIQUE INDEX "Email_accountId_folder_uid_key" ON "Email"("accountId", "folder", "uid");

-- CreateIndex
CREATE INDEX "SyncLog_accountId_startedAt_idx" ON "SyncLog"("accountId", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "SyncCursor_accountId_updatedAt_idx" ON "SyncCursor"("accountId", "updatedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "SyncCursor_accountId_folder_key" ON "SyncCursor"("accountId", "folder");

-- CreateIndex
CREATE INDEX "SentMessage_accountId_sentAt_idx" ON "SentMessage"("accountId", "sentAt" DESC);

-- CreateIndex
CREATE INDEX "SentMessageAttempt_sentMessageId_startedAt_idx" ON "SentMessageAttempt"("sentMessageId", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "SentMessageAttempt_accountId_startedAt_idx" ON "SentMessageAttempt"("accountId", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "SentMessageAttempt_status_startedAt_idx" ON "SentMessageAttempt"("status", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "SentMessageAttempt_retryJobId_idx" ON "SentMessageAttempt"("retryJobId");

-- CreateIndex
CREATE INDEX "DraftMessage_accountId_updatedAt_idx" ON "DraftMessage"("accountId", "updatedAt" DESC);

-- CreateIndex
CREATE INDEX "MailAttachment_accountId_idx" ON "MailAttachment"("accountId");

-- CreateIndex
CREATE INDEX "MailAttachment_emailId_idx" ON "MailAttachment"("emailId");

-- CreateIndex
CREATE INDEX "MailAttachment_sentMessageId_idx" ON "MailAttachment"("sentMessageId");

-- CreateIndex
CREATE INDEX "MailAttachment_draftMessageId_idx" ON "MailAttachment"("draftMessageId");

-- CreateIndex
CREATE INDEX "MailAttachment_accountId_source_contentHash_idx" ON "MailAttachment"("accountId", "source", "contentHash");

-- CreateIndex
CREATE INDEX "MailAttachment_scanStatus_idx" ON "MailAttachment"("scanStatus");
