-- 手写迁移：只处理 MailTask / MailEvent 的外键补齐。
-- 不能用 `prisma migrate dev` 自动生成——schema 未声明应用自建的 FTS5 EmailSearch*
-- 表，自动 diff 会把它们连同索引数据一起 DROP。

-- 先清理悬空引用与孤儿行，否则新增外键约束会导致迁移失败。
UPDATE "MailTask" SET "sourceEmailId" = NULL
WHERE "sourceEmailId" IS NOT NULL AND "sourceEmailId" NOT IN (SELECT "id" FROM "Email");
UPDATE "MailEvent" SET "sourceEmailId" = NULL
WHERE "sourceEmailId" IS NOT NULL AND "sourceEmailId" NOT IN (SELECT "id" FROM "Email");
DELETE FROM "MailTask" WHERE "userId" NOT IN (SELECT "id" FROM "User");
DELETE FROM "MailEvent" WHERE "userId" NOT IN (SELECT "id" FROM "User");

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_MailEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startAt" DATETIME NOT NULL,
    "endAt" DATETIME,
    "location" TEXT,
    "meetingUrl" TEXT,
    "attendeesJson" TEXT NOT NULL DEFAULT '[]',
    "sourceEmailId" TEXT,
    "senderEmail" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MailEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MailEvent_sourceEmailId_fkey" FOREIGN KEY ("sourceEmailId") REFERENCES "Email" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_MailEvent" ("attendeesJson", "createdAt", "endAt", "id", "location", "meetingUrl", "notes", "senderEmail", "sourceEmailId", "startAt", "title", "updatedAt", "userId") SELECT "attendeesJson", "createdAt", "endAt", "id", "location", "meetingUrl", "notes", "senderEmail", "sourceEmailId", "startAt", "title", "updatedAt", "userId" FROM "MailEvent";
DROP TABLE "MailEvent";
ALTER TABLE "new_MailEvent" RENAME TO "MailEvent";
CREATE INDEX "MailEvent_userId_startAt_idx" ON "MailEvent"("userId", "startAt" ASC);
CREATE INDEX "MailEvent_userId_sourceEmailId_idx" ON "MailEvent"("userId", "sourceEmailId");
CREATE TABLE "new_MailTask" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "dueAt" DATETIME,
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "sourceEmailId" TEXT,
    "senderEmail" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MailTask_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MailTask_sourceEmailId_fkey" FOREIGN KEY ("sourceEmailId") REFERENCES "Email" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_MailTask" ("createdAt", "dueAt", "id", "notes", "priority", "senderEmail", "sourceEmailId", "status", "title", "updatedAt", "userId") SELECT "createdAt", "dueAt", "id", "notes", "priority", "senderEmail", "sourceEmailId", "status", "title", "updatedAt", "userId" FROM "MailTask";
DROP TABLE "MailTask";
ALTER TABLE "new_MailTask" RENAME TO "MailTask";
CREATE INDEX "MailTask_userId_status_createdAt_idx" ON "MailTask"("userId", "status", "createdAt" DESC);
CREATE INDEX "MailTask_userId_sourceEmailId_idx" ON "MailTask"("userId", "sourceEmailId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;