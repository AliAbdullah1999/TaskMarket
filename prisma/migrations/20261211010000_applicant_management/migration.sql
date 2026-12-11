-- Applicant management. Additive only: one nullable column and one new table.

-- AlterTable
ALTER TABLE "JobApplication" ADD COLUMN     "employerRating" INTEGER;

-- The rating is 1 to 5 stars. Enforced here as well as in lib/services/applicant-review.ts.
ALTER TABLE "JobApplication" ADD CONSTRAINT "JobApplication_employerRating_check" CHECK ("employerRating" BETWEEN 1 AND 5);

-- CreateTable
CREATE TABLE "ApplicationNote" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApplicationNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ApplicationNote_applicationId_createdAt_idx" ON "ApplicationNote"("applicationId", "createdAt");

-- CreateIndex
CREATE INDEX "ApplicationNote_authorId_idx" ON "ApplicationNote"("authorId");

-- AddForeignKey
ALTER TABLE "ApplicationNote" ADD CONSTRAINT "ApplicationNote_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "JobApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationNote" ADD CONSTRAINT "ApplicationNote_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row Level Security: the application role owns the table; every other role is denied by default.
ALTER TABLE "ApplicationNote" ENABLE ROW LEVEL SECURITY;
