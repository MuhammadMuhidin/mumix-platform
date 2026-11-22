-- Preserve the current status of existing themes while making future registrations inactive by default.
ALTER TABLE "ThemeAvailability" ALTER COLUMN "active" SET DEFAULT false;
