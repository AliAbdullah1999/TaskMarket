-- Phase 1: verification, richer worker profiles and search, saved workers and searches,
-- notifications, portfolio and reports. Additive only: new types, new tables, new columns
-- with defaults. Nothing is dropped or rewritten.

CREATE TYPE "VerificationKind" AS ENUM ('IDENTITY', 'MOBILE', 'SKILL', 'EXPERIENCE', 'EMPLOYER');
CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'EXPIRED');
CREATE TYPE "EmployerKind" AS ENUM ('INDIVIDUAL', 'REGISTERED_BUSINESS');
CREATE TYPE "Availability" AS ENUM ('AVAILABLE_NOW', 'AVAILABLE_TOMORROW', 'AVAILABLE_THIS_WEEK', 'AVAILABLE_FROM_DATE', 'CURRENTLY_WORKING', 'NOT_AVAILABLE');
CREATE TYPE "EducationLevel" AS ENUM ('NONE', 'PRIMARY', 'MIDDLE', 'MATRIC', 'INTERMEDIATE', 'DIPLOMA', 'BACHELORS', 'MASTERS', 'DOCTORATE');
CREATE TYPE "EmploymentStatus" AS ENUM ('UNEMPLOYED', 'EMPLOYED', 'SELF_EMPLOYED', 'STUDENT');
CREATE TYPE "DocumentVisibility" AS ENUM ('PRIVATE', 'UNLOCKED', 'PUBLIC');
CREATE TYPE "DocumentCategory" AS ENUM ('WORK_PHOTO', 'PROJECT_PHOTO', 'CERTIFICATE', 'TRAINING', 'WORK_SAMPLE', 'OTHER');
CREATE TYPE "NotifyFrequency" AS ENUM ('IMMEDIATE', 'DAILY', 'WEEKLY', 'OFF');
CREATE TYPE "ReportCategory" AS ENUM ('HARASSMENT', 'INAPPROPRIATE_CONTACT', 'FAKE_EMPLOYER', 'FRAUDULENT_OPPORTUNITY', 'SUSPICIOUS_BEHAVIOR', 'PRIVACY_VIOLATION', 'FAKE_PROFILE', 'MISLEADING_CREDENTIALS', 'INCORRECT_CONTACT', 'DUPLICATE_ACCOUNT', 'MISLEADING_EXPERIENCE');

-- Reports can now be taken by an administrator before they are closed. The new value is
-- not used anywhere in this migration.
ALTER TYPE "ReportStatus" ADD VALUE IF NOT EXISTS 'IN_REVIEW' AFTER 'OPEN';

-- Accounts
ALTER TABLE "User" ADD COLUMN "lastActiveAt" TIMESTAMP(3);
CREATE INDEX "User_lastActiveAt_idx" ON "User"("lastActiveAt");

ALTER TABLE "EmployerProfile" ADD COLUMN "employerKind" "EmployerKind" NOT NULL DEFAULT 'INDIVIDUAL';

-- Worker profile: availability, preferences, expected pay, education and freshness.
ALTER TABLE "CandidateProfile"
  ADD COLUMN "availability" "Availability",
  ADD COLUMN "availableFrom" TIMESTAMP(3),
  ADD COLUMN "availabilityExpiresAt" TIMESTAMP(3),
  ADD COLUMN "availabilityUpdatedAt" TIMESTAMP(3),
  ADD COLUMN "preferredHours" TEXT,
  ADD COLUMN "preferredShifts" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "preferredCities" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "maxTravelKm" INTEGER,
  ADD COLUMN "willingToRelocate" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "urgentAvailable" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "expectedDailyWage" INTEGER,
  ADD COLUMN "expectedHourlyRate" INTEGER,
  ADD COLUMN "minimumTaskCharge" INTEGER,
  ADD COLUMN "expectedMonthlySalary" INTEGER,
  ADD COLUMN "employmentStatus" "EmploymentStatus",
  ADD COLUMN "noticePeriodDays" INTEGER,
  ADD COLUMN "preferredEmploymentType" "EmploymentType",
  ADD COLUMN "education" "EducationLevel",
  ADD COLUMN "languages" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "certifications" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "completeness" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lastConfirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "reactivatedAt" TIMESTAMP(3),
  ADD COLUMN "skillsUpdatedAt" TIMESTAMP(3),
  ADD COLUMN "reconfirmReminderSentAt" TIMESTAMP(3);

-- An existing profile was last confirmed when it was last saved. Plain SQL leaves
-- "updatedAt" alone, so this backfill does not make every profile look freshly edited.
UPDATE "CandidateProfile" SET "lastConfirmedAt" = "updatedAt";

-- A starting completeness for existing profiles; the application recalculates it on every save.
UPDATE "CandidateProfile" SET "completeness" =
    (CASE WHEN "headline" IS NOT NULL AND "headline" <> '' THEN 15 ELSE 0 END)
  + (CASE WHEN "summary" IS NOT NULL AND "summary" <> '' THEN 15 ELSE 0 END)
  + (CASE WHEN cardinality("skills") >= 3 THEN 15 WHEN cardinality("skills") >= 1 THEN 8 ELSE 0 END)
  + (CASE WHEN "experienceYears" IS NOT NULL THEN 10 ELSE 0 END);

CREATE INDEX "CandidateProfile_isPublic_lastConfirmedAt_idx" ON "CandidateProfile"("isPublic", "lastConfirmedAt");
CREATE INDEX "CandidateProfile_isPublic_availability_idx" ON "CandidateProfile"("isPublic", "availability");

-- Portfolio: the existing documents table gains a description, a category, a visibility and an order.
ALTER TABLE "CandidateDocument"
  ADD COLUMN "description" TEXT,
  ADD COLUMN "category" "DocumentCategory" NOT NULL DEFAULT 'OTHER',
  ADD COLUMN "trade" TEXT,
  ADD COLUMN "mimeType" TEXT NOT NULL DEFAULT 'application/pdf',
  ADD COLUMN "visibility" "DocumentVisibility" NOT NULL DEFAULT 'PRIVATE',
  ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "CandidateDocument_userId_position_idx" ON "CandidateDocument"("userId", "position");

-- Verification
CREATE TABLE "VerificationRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "VerificationKind" NOT NULL,
    "status" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "statement" TEXT,
    "cnicEncrypted" TEXT,
    "cnicHash" TEXT,
    "phone" TEXT,
    "employerKind" "EmployerKind",
    "businessName" TEXT,
    "registrationNumber" TEXT,
    "representativeName" TEXT,
    "representativeRole" TEXT,
    "contactPhone" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "expiresAt" TIMESTAMP(3),
    "documentsPurgedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VerificationRequest_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "VerificationRequest_userId_kind_status_idx" ON "VerificationRequest"("userId", "kind", "status");
CREATE INDEX "VerificationRequest_status_kind_createdAt_idx" ON "VerificationRequest"("status", "kind", "createdAt");
CREATE INDEX "VerificationRequest_cnicHash_idx" ON "VerificationRequest"("cnicHash");
ALTER TABLE "VerificationRequest" ADD CONSTRAINT "VerificationRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VerificationRequest" ADD CONSTRAINT "VerificationRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "VerificationRequest" ENABLE ROW LEVEL SECURITY;

CREATE TABLE "VerificationDocument" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationDocument_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "VerificationDocument_requestId_idx" ON "VerificationDocument"("requestId");
ALTER TABLE "VerificationDocument" ADD CONSTRAINT "VerificationDocument_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "VerificationRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VerificationDocument" ENABLE ROW LEVEL SECURITY;

-- Saved workers, folders and private notes
CREATE TABLE "CandidateFolder" (
    "id" TEXT NOT NULL,
    "employerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CandidateFolder_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CandidateFolder_employerId_name_key" ON "CandidateFolder"("employerId", "name");
ALTER TABLE "CandidateFolder" ADD CONSTRAINT "CandidateFolder_employerId_fkey" FOREIGN KEY ("employerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CandidateFolder" ENABLE ROW LEVEL SECURITY;

CREATE TABLE "SavedCandidate" (
    "id" TEXT NOT NULL,
    "employerId" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "folderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedCandidate_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SavedCandidate_employerId_candidateId_key" ON "SavedCandidate"("employerId", "candidateId");
CREATE INDEX "SavedCandidate_folderId_idx" ON "SavedCandidate"("folderId");
CREATE INDEX "SavedCandidate_candidateId_idx" ON "SavedCandidate"("candidateId");
ALTER TABLE "SavedCandidate" ADD CONSTRAINT "SavedCandidate_employerId_fkey" FOREIGN KEY ("employerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SavedCandidate" ADD CONSTRAINT "SavedCandidate_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SavedCandidate" ADD CONSTRAINT "SavedCandidate_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "CandidateFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SavedCandidate" ENABLE ROW LEVEL SECURITY;

CREATE TABLE "EmployerNote" (
    "id" TEXT NOT NULL,
    "employerId" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmployerNote_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EmployerNote_employerId_candidateId_createdAt_idx" ON "EmployerNote"("employerId", "candidateId", "createdAt");
CREATE INDEX "EmployerNote_candidateId_idx" ON "EmployerNote"("candidateId");
ALTER TABLE "EmployerNote" ADD CONSTRAINT "EmployerNote_employerId_fkey" FOREIGN KEY ("employerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EmployerNote" ADD CONSTRAINT "EmployerNote_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EmployerNote" ENABLE ROW LEVEL SECURITY;

-- Saved searches and notifications
CREATE TABLE "SavedSearch" (
    "id" TEXT NOT NULL,
    "employerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "frequency" "NotifyFrequency" NOT NULL DEFAULT 'DAILY',
    "emailEnabled" BOOLEAN NOT NULL DEFAULT true,
    "lastNotifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedSearch_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SavedSearch_employerId_idx" ON "SavedSearch"("employerId");
CREATE INDEX "SavedSearch_frequency_lastNotifiedAt_idx" ON "SavedSearch"("frequency", "lastNotifiedAt");
ALTER TABLE "SavedSearch" ADD CONSTRAINT "SavedSearch_employerId_fkey" FOREIGN KEY ("employerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SavedSearch" ENABLE ROW LEVEL SECURITY;

CREATE TABLE "SavedSearchMatch" (
    "savedSearchId" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "notifiedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedSearchMatch_pkey" PRIMARY KEY ("savedSearchId", "profileId")
);
CREATE INDEX "SavedSearchMatch_profileId_idx" ON "SavedSearchMatch"("profileId");
ALTER TABLE "SavedSearchMatch" ADD CONSTRAINT "SavedSearchMatch_savedSearchId_fkey" FOREIGN KEY ("savedSearchId") REFERENCES "SavedSearch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SavedSearchMatch" ADD CONSTRAINT "SavedSearchMatch_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SavedSearchMatch" ENABLE ROW LEVEL SECURITY;

CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "href" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Notification_userId_readAt_createdAt_idx" ON "Notification"("userId", "readAt", "createdAt");
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Notification" ENABLE ROW LEVEL SECURITY;

-- Reports
CREATE TABLE "AbuseReport" (
    "id" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "category" "ReportCategory" NOT NULL,
    "details" TEXT NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'OPEN',
    "assignedToId" TEXT,
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolutionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AbuseReport_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AbuseReport_status_createdAt_idx" ON "AbuseReport"("status", "createdAt");
CREATE INDEX "AbuseReport_subjectId_status_idx" ON "AbuseReport"("subjectId", "status");
CREATE INDEX "AbuseReport_reporterId_createdAt_idx" ON "AbuseReport"("reporterId", "createdAt");
ALTER TABLE "AbuseReport" ADD CONSTRAINT "AbuseReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AbuseReport" ADD CONSTRAINT "AbuseReport_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AbuseReport" ADD CONSTRAINT "AbuseReport_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AbuseReport" ADD CONSTRAINT "AbuseReport_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AbuseReport" ENABLE ROW LEVEL SECURITY;

CREATE TABLE "AbuseReportNote" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AbuseReportNote_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AbuseReportNote_reportId_createdAt_idx" ON "AbuseReportNote"("reportId", "createdAt");
ALTER TABLE "AbuseReportNote" ADD CONSTRAINT "AbuseReportNote_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "AbuseReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AbuseReportNote" ADD CONSTRAINT "AbuseReportNote_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AbuseReportNote" ENABLE ROW LEVEL SECURITY;
