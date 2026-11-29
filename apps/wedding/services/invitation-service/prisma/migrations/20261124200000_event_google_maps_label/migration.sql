-- Shared location button label for all themes.
UPDATE "ThemePresentation"
SET "labels" = jsonb_set("labels", '{mapsButton}', '"Buka Google Maps"'::jsonb, true);
