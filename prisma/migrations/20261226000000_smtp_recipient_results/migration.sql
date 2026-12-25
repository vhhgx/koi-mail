ALTER TABLE "SentMessage" ADD COLUMN "pendingRecipientsJson" TEXT;
ALTER TABLE "SentMessageAttempt" ADD COLUMN "recipientResultJson" TEXT;
