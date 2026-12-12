-- Additive migration. Preserve the application-managed EmailSearch FTS tables.
ALTER TABLE "Account" ADD COLUMN "ownerUserId" TEXT;
ALTER TABLE "Account" ADD COLUMN "adminVisible" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "Account_ownerUserId_adminVisible_idx" ON "Account"("ownerUserId", "adminVisible");

-- account.create was also logged for updates. Only trust an initial creation
-- event close to the creation time, backed by the creator's direct grant.
WITH first_event AS (
  SELECT "accountId", "actorId", "createdAt",
         row_number() OVER (PARTITION BY "accountId" ORDER BY "createdAt", "id") AS n
  FROM "AuditLog" WHERE "action" IN ('account.create','account.oauth.connect')
    AND "status" = 'success' AND "accountId" IS NOT NULL
)
UPDATE "Account" AS a SET "ownerUserId" = (
  SELECT e."actorId" FROM first_event e
  JOIN "User" u ON u.id = e."actorId" AND u.role = 'user'
  JOIN "UserMailboxPermission" p ON p."accountId" = a.id AND p."userId" = u.id
  WHERE e."accountId" = a.id AND e.n = 1
    AND e."createdAt" BETWEEN a."createdAt" AND a."createdAt" + 60000
);

ALTER TABLE "Email" ADD COLUMN "uidValidity" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Email" ADD COLUMN "remoteFolder" TEXT;
UPDATE "Email" AS e SET "uidValidity" = coalesce((
  SELECT c."uidValidity" FROM "SyncCursor" c WHERE c."accountId" = e."accountId" AND c.folder = e.folder
), '') WHERE e."assignmentSourceEmailId" IS NULL;
UPDATE "Email" SET "remoteFolder" = folder WHERE "uidValidity" != '';
DROP INDEX "Email_accountId_folder_uid_key";
CREATE UNIQUE INDEX "Email_accountId_remoteFolder_uidValidity_uid_key" ON "Email"("accountId","remoteFolder","uidValidity","uid");

ALTER TABLE "SentMessage" ADD COLUMN "senderUserId" TEXT;
ALTER TABLE "SentMessage" ADD COLUMN "senderAgentAppId" TEXT;
ALTER TABLE "SentMessage" ADD COLUMN "deliveryStartedAt" DATETIME;
ALTER TABLE "SentMessage" ADD COLUMN "inReplyTo" TEXT;
ALTER TABLE "SentMessage" ADD COLUMN "referencesJson" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "SentMessage" ADD COLUMN "followUpDelayMs" REAL;
UPDATE "SentMessage" SET "senderUserId" = "scheduledByUserId" WHERE "scheduledByUserId" IS NOT NULL;
UPDATE "SentMessage" SET status = 'failed', error = '缺少原发件人，请核实后重新提交'
  WHERE status = 'scheduled' AND "scheduledByUserId" IS NULL;
UPDATE "SentMessage" SET "followUpDelayMs" = max(0, "followUpAt" - "sentAt"), "followUpAt" = NULL, "followUpStatus" = NULL
  WHERE status = 'scheduled' AND "followUpStatus" = 'pending' AND "followUpAt" IS NOT NULL;
CREATE INDEX "SentMessage_status_scheduledAt_idx" ON "SentMessage"("status","scheduledAt");
