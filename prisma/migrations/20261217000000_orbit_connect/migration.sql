-- CreateTable
CREATE TABLE "ConnectInstance" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "instanceId" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "ConnectKey" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "autoCapture" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL,
    "revokedAt" DATETIME,
    "lastUsedAt" DATETIME,
    CONSTRAINT "ConnectKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ConnectChange" (
    "revision" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    CONSTRAINT "ConnectChange_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "ConnectKey_tokenHash_key" ON "ConnectKey"("tokenHash");

-- CreateIndex
CREATE INDEX "ConnectKey_userId_idx" ON "ConnectKey"("userId");

-- CreateIndex
CREATE INDEX "ConnectChange_userId_revision_idx" ON "ConnectChange"("userId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "ConnectChange_userId_taskId_key" ON "ConnectChange"("userId", "taskId");

INSERT INTO "ConnectChange" ("userId","taskId") SELECT "userId","id" FROM "MailTask" ORDER BY "createdAt","id";
