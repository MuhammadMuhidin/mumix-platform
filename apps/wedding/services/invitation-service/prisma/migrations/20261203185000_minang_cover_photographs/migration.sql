-- DEMO cover mapping only; existing LIVE media and previous migrations are immutable.
UPDATE "ThemePresentation"
SET "demoMedia" = jsonb_set("demoMedia", ARRAY['606f8c13-26ae-4c23-8f08-48b4878b97cc'], to_jsonb('/storefront/demo-id-2026-singgasana-minang-cover.webp?v=minang-cover-1'::text), true)
WHERE "themeId" = 'singgasana-minang';
UPDATE "ThemePresentation"
SET "demoMedia" = jsonb_set("demoMedia", ARRAY['606f8c13-26ae-4c23-8f08-48b4878b97cc'], to_jsonb('/storefront/demo-id-2026-minangkala-cover.webp?v=minang-cover-1'::text), true)
WHERE "themeId" = 'minangkala';
