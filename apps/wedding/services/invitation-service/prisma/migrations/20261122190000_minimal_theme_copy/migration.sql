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

-- Hapus ordinal pada label navigasi agar navbar hanya memuat nama bagian.
UPDATE "ThemePresentation" SET "labels" = "labels" || '{
  "navWelcome": "Sambutan", "navCouple": "Mempelai",
  "navEvents": "Acara", "navResponses": "Konfirmasi"
}'::jsonb WHERE "themeId" = 'nocturne';

UPDATE "ThemePresentation" SET "labels" = "labels" || '{
  "navWelcome": "Pembuka", "navGallery": "Galeri",
  "navEvents": "Acara", "navResponses": "Konfirmasi"
}'::jsonb WHERE "themeId" = 'ivory-studio';
