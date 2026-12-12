-- Employers pay a service fee to see a worker's contact details.
CREATE TYPE "HireType" AS ENUM ('DAILY_WAGE', 'SALARIED');
CREATE TYPE "UnlockStatus" AS ENUM ('PENDING', 'UNLOCKED', 'REJECTED');

CREATE TABLE "ContactUnlock" (
    "id" TEXT NOT NULL,
    "employerId" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "hireType" "HireType" NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "UnlockStatus" NOT NULL DEFAULT 'PENDING',
    "viaTransfer" BOOLEAN NOT NULL DEFAULT false,
    "requestedReference" TEXT,
    "paymentReference" TEXT,
    "reviewedById" TEXT,
    "reviewNote" TEXT,
    "unlockedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactUnlock_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ContactUnlock_employerId_candidateId_key" ON "ContactUnlock"("employerId", "candidateId");
CREATE INDEX "ContactUnlock_status_createdAt_idx" ON "ContactUnlock"("status", "createdAt");
CREATE INDEX "ContactUnlock_candidateId_idx" ON "ContactUnlock"("candidateId");

ALTER TABLE "ContactUnlock" ADD CONSTRAINT "ContactUnlock_employerId_fkey" FOREIGN KEY ("employerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContactUnlock" ADD CONSTRAINT "ContactUnlock_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ContactUnlock" ENABLE ROW LEVEL SECURITY;

-- A card payment now pays for either a membership plan or one contact unlock.
ALTER TABLE "Payment" ALTER COLUMN "plan" DROP NOT NULL;
ALTER TABLE "Payment" ADD COLUMN "unlockId" TEXT;
CREATE INDEX "Payment_unlockId_idx" ON "Payment"("unlockId");
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_unlockId_fkey" FOREIGN KEY ("unlockId") REFERENCES "ContactUnlock"("id") ON DELETE SET NULL ON UPDATE CASCADE;
