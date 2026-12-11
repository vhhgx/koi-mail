-- 手写迁移：为 SentMessage 增加 scheduledByUserId，用于定时发信时重验发件权限。
-- 不能用 `prisma migrate dev`——自动 diff 会 DROP 应用自建的 FTS5 EmailSearch* 表。

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_SentMessage" (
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
    "scheduledAt" DATETIME,
    "scheduledByUserId" TEXT,
    "followUpAt" DATETIME,
    "followUpStatus" TEXT,
    CONSTRAINT "SentMessage_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SentMessage_scheduledByUserId_fkey" FOREIGN KEY ("scheduledByUserId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_SentMessage" ("accountId", "bcc", "bodyHtml", "bodyText", "cc", "error", "followUpAt", "followUpStatus", "id", "messageId", "scheduledAt", "sentAt", "status", "subject", "to") SELECT "accountId", "bcc", "bodyHtml", "bodyText", "cc", "error", "followUpAt", "followUpStatus", "id", "messageId", "scheduledAt", "sentAt", "status", "subject", "to" FROM "SentMessage";
DROP TABLE "SentMessage";
ALTER TABLE "new_SentMessage" RENAME TO "SentMessage";
CREATE INDEX "SentMessage_accountId_sentAt_idx" ON "SentMessage"("accountId", "sentAt" DESC);
CREATE INDEX "SentMessage_messageId_idx" ON "SentMessage"("messageId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;