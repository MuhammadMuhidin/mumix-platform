-- Hilangkan nilai copy dekoratif tanpa mengubah migrasi historis.
-- Berlaku pada database baru maupun database yang sudah terpasang migrasi sebelumnya.
UPDATE "ThemePresentation"
SET "labels" = "labels" || '{
  "heroTagline": "", "heroDetail": "",
  "welcomeEyebrow": "", "welcomeFallback": "",
  "prayerEyebrow": "", "prayerFallback": "",
  "eventsEyebrow": "", "galleryEyebrow": "",
  "storyEyebrow": "", "giftEyebrow": "",
  "thanksEyebrow": "", "thanksMessage": "", "thanksCouple": "",
  "presenceEyebrow": "", "galleryItem": "Foto", "galleryHeading": "Galeri"
}'::jsonb;
