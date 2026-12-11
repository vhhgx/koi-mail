-- 手写迁移：为 MailRule.assignToAgentAccountId 与 NotificationRule.accountId 补外键。
-- 同样不能用 `prisma migrate dev`——自动 diff 会 DROP 应用自建的 FTS5 EmailSearch* 表。

-- 清理指向已删除账户的悬空引用，否则新增外键约束会导致迁移失败。
UPDATE "MailRule" SET "assignToAgentAccountId" = NULL
WHERE "assignToAgentAccountId" IS NOT NULL AND "assignToAgentAccountId" NOT IN (SELECT "id" FROM "Account");
UPDATE "NotificationRule" SET "accountId" = NULL
WHERE "accountId" IS NOT NULL AND "accountId" NOT IN (SELECT "id" FROM "Account");

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_MailRule" (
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
    CONSTRAINT "MailRule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MailRule_assignToAgentAccountId_fkey" FOREIGN KEY ("assignToAgentAccountId") REFERENCES "Account" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_MailRule" ("addLabelsJson", "archive", "assignToAgentAccountId", "createdAt", "flag", "fromContains", "hasAttachment", "id", "markRead", "name", "status", "subjectContains", "toContains", "updatedAt", "userId") SELECT "addLabelsJson", "archive", "assignToAgentAccountId", "createdAt", "flag", "fromContains", "hasAttachment", "id", "markRead", "name", "status", "subjectContains", "toContains", "updatedAt", "userId" FROM "MailRule";
DROP TABLE "MailRule";
ALTER TABLE "new_MailRule" RENAME TO "MailRule";
CREATE INDEX "MailRule_userId_status_idx" ON "MailRule"("userId", "status");
CREATE INDEX "MailRule_assignToAgentAccountId_idx" ON "MailRule"("assignToAgentAccountId");
CREATE TABLE "new_NotificationRule" (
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
    CONSTRAINT "NotificationRule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "NotificationRule_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_NotificationRule" ("accountId", "browserEnabled", "createdAt", "fromContains", "id", "keyword", "name", "status", "subjectContains", "updatedAt", "userId", "webhookUrl") SELECT "accountId", "browserEnabled", "createdAt", "fromContains", "id", "keyword", "name", "status", "subjectContains", "updatedAt", "userId", "webhookUrl" FROM "NotificationRule";
DROP TABLE "NotificationRule";
ALTER TABLE "new_NotificationRule" RENAME TO "NotificationRule";
CREATE INDEX "NotificationRule_userId_status_idx" ON "NotificationRule"("userId", "status");
CREATE INDEX "NotificationRule_accountId_idx" ON "NotificationRule"("accountId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;