-- AlterTable Contact: AI automation policies
ALTER TABLE "Contact" ADD COLUMN "preferredLanguage" TEXT;
ALTER TABLE "Contact" ADD COLUMN "autoTranslateIncoming" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Contact" ADD COLUMN "autoTranslateReply" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Contact" ADD COLUMN "autoExtractTasks" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Contact" ADD COLUMN "preSendGuard" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable Email: Snooze, Unsubscribe & Security Auth Summary
ALTER TABLE "Email" ADD COLUMN "snoozedUntil" DATETIME;
ALTER TABLE "Email" ADD COLUMN "unsubscribeUrl" TEXT;
ALTER TABLE "Email" ADD COLUMN "unsubscribeMailto" TEXT;
ALTER TABLE "Email" ADD COLUMN "authSummaryJson" TEXT;

-- AlterTable SentMessage: Scheduled Send & Follow-up Tracking
ALTER TABLE "SentMessage" ADD COLUMN "scheduledAt" DATETIME;
ALTER TABLE "SentMessage" ADD COLUMN "followUpAt" DATETIME;
ALTER TABLE "SentMessage" ADD COLUMN "followUpStatus" TEXT;

-- CreateTable MailTask
CREATE TABLE "MailTask" (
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
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable MailEvent
CREATE TABLE "MailEvent" (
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
    "updatedAt" DATETIME NOT NULL
);

CREATE INDEX "MailTask_userId_status_createdAt_idx" ON "MailTask"("userId", "status", "createdAt" DESC);
CREATE INDEX "MailTask_userId_sourceEmailId_idx" ON "MailTask"("userId", "sourceEmailId");
CREATE INDEX "MailEvent_userId_startAt_idx" ON "MailEvent"("userId", "startAt" ASC);
CREATE INDEX "MailEvent_userId_sourceEmailId_idx" ON "MailEvent"("userId", "sourceEmailId");
