-- Existing credentials must retain their original read-only privileges.
ALTER TABLE "ConnectKey" ADD COLUMN "allowStatus" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ConnectKey" ADD COLUMN "allowEdit" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ConnectKey" ADD COLUMN "allowDelete" BOOLEAN NOT NULL DEFAULT false;
