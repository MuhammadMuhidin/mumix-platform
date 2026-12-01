ALTER TABLE "User" ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "temporaryPasswordExpiresAt" TIMESTAMP(3);
ALTER TABLE "User" ADD CONSTRAINT "user_temporary_password_state" CHECK ("mustChangePassword" = ("temporaryPasswordExpiresAt" IS NOT NULL));
