-- Only failed uploads without an invitation or DEMO reference may be deleted.
DELETE FROM "MusicTrack" AS track
WHERE track.status = 'REJECTED'
  AND NOT EXISTS (SELECT 1 FROM "Invitation" WHERE "musicId" = track.id)
  AND NOT EXISTS (SELECT 1 FROM "ThemePresentation" WHERE "demoMusicId" = track.id);
