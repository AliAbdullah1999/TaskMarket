-- Screening questions. Additive only: three enums, two new tables and three nullable
-- columns on JobApplication. Existing jobs have no questions and existing applications
-- keep working unchanged.

-- CreateEnum
CREATE TYPE "QuestionType" AS ENUM ('SHORT_TEXT', 'LONG_TEXT', 'YES_NO', 'SINGLE_CHOICE', 'MULTIPLE_CHOICE');

-- CreateEnum
CREATE TYPE "KnockoutAction" AS ENUM ('NONE', 'FLAG', 'REJECT');

-- CreateEnum
CREATE TYPE "ScreeningResult" AS ENUM ('PASSED', 'FLAGGED', 'AUTO_REJECTED');

-- AlterTable
ALTER TABLE "JobApplication" ADD COLUMN     "screeningResult" "ScreeningResult",
ADD COLUMN     "autoRejectedAt" TIMESTAMP(3),
ADD COLUMN     "autoRejectionEmailSentAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "JobQuestion" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "type" "QuestionType" NOT NULL,
    "prompt" TEXT NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "options" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "knockoutAction" "KnockoutAction" NOT NULL DEFAULT 'NONE',
    "acceptedAnswers" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicationAnswer" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "text" TEXT,
    "choices" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "knockoutFailed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ApplicationAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "JobQuestion_jobId_position_idx" ON "JobQuestion"("jobId", "position");

-- CreateIndex
CREATE INDEX "ApplicationAnswer_questionId_idx" ON "ApplicationAnswer"("questionId");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationAnswer_applicationId_questionId_key" ON "ApplicationAnswer"("applicationId", "questionId");

-- AddForeignKey
ALTER TABLE "JobQuestion" ADD CONSTRAINT "JobQuestion_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationAnswer" ADD CONSTRAINT "ApplicationAnswer_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "JobApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationAnswer" ADD CONSTRAINT "ApplicationAnswer_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "JobQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row Level Security: the application role owns the tables; every other role is denied by default.
ALTER TABLE "JobQuestion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ApplicationAnswer" ENABLE ROW LEVEL SECURITY;
