-- AlterEnum
ALTER TYPE "AuthMethod" ADD VALUE IF NOT EXISTS 'PASSKEY';

-- AlterTable
ALTER TABLE "TelegramLink" ADD COLUMN IF NOT EXISTS "confirmToken" TEXT;
ALTER TABLE "TelegramLink" ADD COLUMN IF NOT EXISTS "confirmedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "TelegramLink_confirmToken_key" ON "TelegramLink"("confirmToken");

-- CreateTable
CREATE TABLE IF NOT EXISTS "PasskeyCredential" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "credentialId" TEXT NOT NULL,
    "publicKey" TEXT NOT NULL,
    "counter" BIGINT NOT NULL DEFAULT 0,
    "deviceLabel" TEXT,
    "transports" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),

    CONSTRAINT "PasskeyCredential_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PasskeyCredential_credentialId_key" ON "PasskeyCredential"("credentialId");
CREATE INDEX IF NOT EXISTS "PasskeyCredential_userId_idx" ON "PasskeyCredential"("userId");

DO $$ BEGIN
  ALTER TABLE "PasskeyCredential" ADD CONSTRAINT "PasskeyCredential_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
