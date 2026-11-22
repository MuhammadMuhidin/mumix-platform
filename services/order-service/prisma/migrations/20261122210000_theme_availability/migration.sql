-- Availability lives with orders so assignments and deactivation share one database transaction.
CREATE TABLE "ThemeAvailability" (
  "themeId" TEXT NOT NULL PRIMARY KEY,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT "ThemeAvailability_version_check" CHECK ("version" >= 1)
);
INSERT INTO "ThemeAvailability" ("themeId") VALUES
  ('botanical'), ('nocturne'), ('velvet-rose'), ('puspa-jawa'), ('ivory-studio'), ('azura');
CREATE INDEX "Order_themeId_status_idx" ON "Order"("themeId", "status");
