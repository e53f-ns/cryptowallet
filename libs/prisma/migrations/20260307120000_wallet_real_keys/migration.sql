-- Add real crypto key storage and balance tracking to Wallet
ALTER TABLE "Wallet" ADD COLUMN "encryptedPrivateKey" TEXT;
ALTER TABLE "Wallet" ADD COLUMN "balance" DECIMAL(20,8) NOT NULL DEFAULT 0;
ALTER TABLE "Wallet" ADD COLUMN "lastCheckedAt" TIMESTAMP(3);
