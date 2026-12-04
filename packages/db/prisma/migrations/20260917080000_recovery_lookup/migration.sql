-- Keyed lookup so /auth/recover can find the user without a handle. No users exist yet.
ALTER TABLE "User" ADD COLUMN "recoveryLookup" TEXT NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "User_recoveryLookup_key" ON "User"("recoveryLookup");
