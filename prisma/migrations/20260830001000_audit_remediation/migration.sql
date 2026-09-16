-- AlterTable
ALTER TABLE "Email" ADD COLUMN "assignmentSourceEmailId" TEXT;

-- AlterTable
ALTER TABLE "MailAttachment" ADD COLUMN "contentPath" TEXT;

-- CreateTable
CREATE TABLE "SyncLease" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "ownerId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "folder" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE INDEX "SyncLease_accountId_expiresAt_idx" ON "SyncLease"("accountId", "expiresAt");

-- CreateIndex
CREATE INDEX "SyncLease_expiresAt_idx" ON "SyncLease"("expiresAt");

-- CreateIndex
CREATE INDEX "LoginAttempt_createdAt_idx" ON "LoginAttempt"("createdAt");

-- CreateIndex
CREATE INDEX "Email_accountId_folder_isDeleted_date_idx" ON "Email"("accountId", "folder", "isDeleted", "date" DESC);

-- CreateIndex
CREATE INDEX "Email_assignmentSourceEmailId_idx" ON "Email"("assignmentSourceEmailId");

-- CreateIndex
CREATE INDEX "SentMessage_messageId_idx" ON "SentMessage"("messageId");

-- Backfill the explicit assignment source from legacy JSON labels.
UPDATE "Email"
SET "assignmentSourceEmailId" = (
    SELECT substr(value, length('assigned-source:') + 1)
    FROM json_each("Email"."labelsJson")
    WHERE value LIKE 'assigned-source:%'
    LIMIT 1
)
WHERE "assignmentSourceEmailId" IS NULL
  AND json_valid("labelsJson")
  AND EXISTS (
      SELECT 1
      FROM json_each("Email"."labelsJson")
      WHERE value LIKE 'assigned-source:%'
  );

-- FTS5 keeps list search off the main Email table and its large body columns.
CREATE VIRTUAL TABLE "EmailSearch" USING fts5(
    "emailId" UNINDEXED,
    "subject",
    "fromName",
    "fromAddress",
    "recipients",
    "snippet",
    "bodyText",
    tokenize = 'unicode61 remove_diacritics 2'
);

INSERT INTO "EmailSearch" ("emailId", "subject", "fromName", "fromAddress", "recipients", "snippet", "bodyText")
SELECT "id", "subject", coalesce("fromName", ''), "fromAddress", "to" || ' ' || coalesce("cc", ''), coalesce("snippet", ''), coalesce("bodyText", '')
FROM "Email";

CREATE TRIGGER "EmailSearch_after_insert" AFTER INSERT ON "Email" BEGIN
    INSERT INTO "EmailSearch" ("emailId", "subject", "fromName", "fromAddress", "recipients", "snippet", "bodyText")
    VALUES (new."id", new."subject", coalesce(new."fromName", ''), new."fromAddress", new."to" || ' ' || coalesce(new."cc", ''), coalesce(new."snippet", ''), coalesce(new."bodyText", ''));
END;

CREATE TRIGGER "EmailSearch_after_delete" AFTER DELETE ON "Email" BEGIN
    DELETE FROM "EmailSearch" WHERE "emailId" = old."id";
END;

CREATE TRIGGER "EmailSearch_after_update" AFTER UPDATE OF "subject", "fromName", "fromAddress", "to", "cc", "snippet", "bodyText" ON "Email" BEGIN
    DELETE FROM "EmailSearch" WHERE "emailId" = old."id";
    INSERT INTO "EmailSearch" ("emailId", "subject", "fromName", "fromAddress", "recipients", "snippet", "bodyText")
    VALUES (new."id", new."subject", coalesce(new."fromName", ''), new."fromAddress", new."to" || ' ' || coalesce(new."cc", ''), coalesce(new."snippet", ''), coalesce(new."bodyText", ''));
END;
