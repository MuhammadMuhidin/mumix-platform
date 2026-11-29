-- Accessible label for the photo viewer, shared by demo and live.
UPDATE "ThemePresentation"
SET "labels" = jsonb_set("labels", '{galleryClose}', '"Tutup galeri"'::jsonb, true);
