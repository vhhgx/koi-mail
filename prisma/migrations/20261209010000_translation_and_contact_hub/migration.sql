-- AlterTable
ALTER TABLE "Contact" ADD COLUMN "alias" TEXT;
ALTER TABLE "Contact" ADD COLUMN "avatar" TEXT;
ALTER TABLE "Contact" ADD COLUMN "aliasesJson" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "Contact" ADD COLUMN "isBlocked" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Email" ADD COLUMN "translatedSubject" TEXT;
ALTER TABLE "Email" ADD COLUMN "translatedText" TEXT;
ALTER TABLE "Email" ADD COLUMN "translatedLang" TEXT;
ALTER TABLE "Email" ADD COLUMN "translatedAt" DATETIME;
