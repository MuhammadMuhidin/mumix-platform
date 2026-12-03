CREATE TYPE "MusicStatus" AS ENUM ('PENDING', 'REJECTED', 'DRAFT', 'ACTIVE', 'ARCHIVED', 'BLOCKED');

CREATE TABLE "MusicTrack" (
  "id" UUID NOT NULL,
  "title" VARCHAR(120) NOT NULL,
  "license" VARCHAR(500) NOT NULL,
  "uploadHash" CHAR(64) NOT NULL,
  "status" "MusicStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MusicTrack_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Invitation" ADD COLUMN "musicId" UUID;
ALTER TABLE "ThemePresentation" ADD COLUMN "demoMusicId" UUID;

ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_musicId_fkey"
  FOREIGN KEY ("musicId") REFERENCES "MusicTrack"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ThemePresentation" ADD CONSTRAINT "ThemePresentation_demoMusicId_fkey"
  FOREIGN KEY ("demoMusicId") REFERENCES "MusicTrack"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "Invitation_musicId_idx" ON "Invitation"("musicId");
CREATE INDEX "ThemePresentation_demoMusicId_idx" ON "ThemePresentation"("demoMusicId");

UPDATE "ThemePresentation" SET "labels" = "labels" || jsonb_build_object(
  'musicPlay', 'Putar musik', 'musicPause', 'Jeda musik', 'musicUnavailable', 'Musik tidak tersedia'
);
