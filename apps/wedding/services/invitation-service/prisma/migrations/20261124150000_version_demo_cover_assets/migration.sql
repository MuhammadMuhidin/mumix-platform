-- Cache-bust the verified HD hijab DEMO covers; leave all customer media unchanged.
-- Keep the cover UUID stable and the URL in the database, aligned with Collections.
UPDATE "ThemePresentation"
SET "demoMedia" = jsonb_set(
  "demoMedia",
  '{606f8c13-26ae-4c23-8f08-48b4878b97cc}',
  to_jsonb('/storefront/demo-id-2026-' || "themeId" || '-cover.webp?v=hd-hijab-101'),
  true
)
WHERE "themeId" IN ('botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura');
