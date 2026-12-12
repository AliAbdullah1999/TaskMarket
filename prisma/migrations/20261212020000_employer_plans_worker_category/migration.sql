-- Three employer plans. EMPLOYER_GROWTH stays as the middle plan and is shown as "Pro".
ALTER TYPE "SubscriptionPlan" ADD VALUE IF NOT EXISTS 'EMPLOYER_BASIC';
ALTER TYPE "SubscriptionPlan" ADD VALUE IF NOT EXISTS 'EMPLOYER_BUSINESS';

-- The kind of work a worker is available for. It decides which plans can find the
-- worker and the service fee an employer pays to unlock their contact details.
ALTER TABLE "CandidateProfile" ADD COLUMN "workType" "HireType" NOT NULL DEFAULT 'DAILY_WAGE';
CREATE INDEX "CandidateProfile_workType_isPublic_updatedAt_idx" ON "CandidateProfile"("workType", "isPublic", "updatedAt");

-- A paid salaried hiring allows two free replacements. A replacement is an unlock with
-- no charge that points at the paid unlock it replaces, with the employer's reason.
ALTER TABLE "ContactUnlock" ADD COLUMN "replacesId" TEXT;
ALTER TABLE "ContactUnlock" ADD COLUMN "replacementReason" TEXT;
ALTER TABLE "ContactUnlock" ADD CONSTRAINT "ContactUnlock_replacesId_fkey" FOREIGN KEY ("replacesId") REFERENCES "ContactUnlock"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "ContactUnlock_replacesId_idx" ON "ContactUnlock"("replacesId");
