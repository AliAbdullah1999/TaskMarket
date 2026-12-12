-- One email address may hold one account per role, so a person can be both a
-- candidate and an employer. The address alone no longer identifies a single row.
DROP INDEX "User_email_key";
CREATE UNIQUE INDEX "User_email_userType_key" ON "User"("email", "userType");

-- Chooses which account opens when one email and password match two accounts.
ALTER TABLE "User" ADD COLUMN "lastSignInAt" TIMESTAMP(3);
