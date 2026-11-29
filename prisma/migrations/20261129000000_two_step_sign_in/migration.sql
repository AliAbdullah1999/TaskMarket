-- Two-step sign-in with an authenticator app (TOTP). Additive only: four nullable/defaulted
-- columns on "User". Nobody is enrolled by this migration, so sign-in is unchanged until a
-- member turns the feature on from Account settings.

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "totpSecret" TEXT,
ADD COLUMN     "totpEnabledAt" TIMESTAMP(3),
ADD COLUMN     "totpLastCounter" INTEGER,
ADD COLUMN     "totpRecoveryHashes" TEXT[] DEFAULT ARRAY[]::TEXT[];
